#!/usr/bin/env node
/**
 * Game Harness — standalone CLI + MCP stdio server.
 * Shares the exact tool catalog used by the DeepSeek Harness plugin.
 */
import fs from 'node:fs'
import { callTool, tools } from '../lib/tools.mjs'
import { startMcpStdio } from '../lib/mcp.mjs'
import { formatScultaRecipes } from '../lib/sculta.mjs'
import { createSnapshot, listSnapshots, restoreSnapshot, formatSnapshotList, formatSnapshotRecord } from '../lib/snapshots.mjs'
import { recordPlaytest, listPlaytests, addVersion, listVersions, diffVersions, formatPlaytest, formatVersion } from '../lib/playtests.mjs'
import { startStudio } from '../lib/studio.mjs'
import { doctorFix } from '../lib/doctor.mjs'
import { runIntent, listIntentVerbsText, INTENT_VERB_NAMES, TOWER_INTENT_VERB_NAMES } from '../lib/intents.mjs'
const ALL_INTENT_VERB_NAMES = Array.from(new Set([...INTENT_VERB_NAMES, ...TOWER_INTENT_VERB_NAMES]))
import { formatSurvivorKnobs } from '../lib/survivor-content.mjs'
import { runModule } from '../lib/modules.mjs'
import { runSimulation } from '../lib/sim.mjs'
import { runTowerSimulation } from '../lib/tower-sim.mjs'
import { buildRoundBrief, formatRoundBrief } from '../lib/round.mjs'
import { markInboxDone } from '../lib/inbox.mjs'
import { readProject } from '../lib/harness.mjs'
import { buildPresetCommand } from '../lib/engines.mjs'
import { startJob, waitForJob } from '../lib/jobs.mjs'

const PACKAGE_VERSION = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version

function parseArgv(argv) {
  const positionals = []
  const flags = {}
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]
    if (token.startsWith('--')) {
      const key = token.slice(2)
      const next = argv[i + 1]
      let value
      if (next === undefined || next.startsWith('--')) {
        value = true
      } else {
        value = next
        i += 1
      }
      // 同一个 flag 可以重复传（例如 --summary 一次 --summary 二次），重复时收成数组。
      if (Object.prototype.hasOwnProperty.call(flags, key)) {
        flags[key] = Array.isArray(flags[key]) ? [...flags[key], value] : [flags[key], value]
      } else {
        flags[key] = value
      }
    } else {
      positionals.push(token)
    }
  }
  return { positionals, flags }
}

async function readStdin() {
  if (process.stdin.isTTY) return ''
  const chunks = []
  for await (const chunk of process.stdin) chunks.push(chunk)
  return Buffer.concat(chunks).toString('utf8')
}

function fail(error) {
  const code = error?.code || 'GAME_HARNESS_ERROR'
  console.error(`Game Harness error [${code}]: ${error?.message || String(error)}`)
  process.exitCode = 1
}

const HELP = `Game Harness CLI（也是 MCP 服务器）

用法：
  game-harness doctor [--fix] [--workspace <dir>]         检查 Unity 与项目环境；--fix 自动修能修的（缺的桥/打包脚本/目录/底板）
  game-harness init --name <游戏名> [--genre <类型>] [--core-loop <循环>] [--slice-minutes <5-30>] [--mode guided|free]
  game-harness mode <guided|free> [--workspace <dir>]     仅用户：切换项目运行模式（代理无权切换）
  game-harness status [--workspace <dir>]                 查看项目状态
  game-harness scaffold [--template survivor|tower|grid|rollball] [--editor-path <Unity.exe>]  套用 Unity 模板（默认 survivor 新旗舰；tower 为第二底板塔防）
  game-harness inspect [--workspace <dir>]               只读检查 Unity 工程结构并做静态诊断
  game-harness editor <action> [--workspace <dir>] [--json '<参数JSON>']  调用 Unity Editor 桥动作
  game-harness diagnose [jobId] [--workspace <dir>]      结构化诊断最近的 Unity 后台任务
  game-harness art-inspect [--incoming-dir <dir>] [--workspace <dir>]  检查 3D/贴图/音频资产与导入队列
  game-harness sculta status [--workspace <dir>] [--check-version]  检查可选 Sculta 外部建模工具是否可用
  game-harness sculta recipes [--workspace <dir>]       列出内置 Sculta 硬表面道具配方
  game-harness sculta <name> --script-file <file> [--workspace <dir>] [--glb] [--no-import] [--overwrite]  用可选 Sculta 生成硬表面低模
  game-harness sculta [name] --recipe <recipe> [--workspace <dir>] [--glb] [--no-import]  用内置道具配方或脚本生成硬表面低模
  game-harness content-validate [--file <path>] [--workspace <dir>]  校验内容文件（survivor-content.json / tower-content.json / grid-content.json，自动识别）
  game-harness context-export [--max-items 20] [--stdout] [--workspace <dir>]  导出可选项目上下文包
  game-harness reference-study <参考对象> --authorized [--output-dir <dir>]  用 REA/静态扫描拆解 Unity 工程、Unity Mono 构建、JS 应用或 APK（APK 仅只读清点）
  game-harness rea-analyze <参考目录> --authorized [--output-dir <dir>]  用 REA 生成参考 JS 应用的证据摘要
  game-harness tool <工具名> [--json '<参数JSON>']        调用任意工具（也可从 stdin 读 JSON）
  game-harness preset <预设名>                            启动 unity_compile / unity_editmode_tests / unity_playmode_tests / unity_build_windows / unity_open
  game-harness wait <jobId> [--timeout-ms 120000]         等待后台任务结束并输出日志尾部
  game-harness cancel <jobId>                             取消运行中的后台任务并释放启动锁
  game-harness jobs [--limit 20]                          列出最近后台任务
  game-harness snapshot create [--reason <原因>] [--summary <说明>] [--workspace <dir>]  给当前项目存一份快照（存档）
  game-harness snapshot list [--workspace <dir>]          列出所有快照
  game-harness snapshot latest [--workspace <dir>]        查看最新快照
  game-harness snapshot restore <seq> [--rebuild] [--workspace <dir>] 回退到第 seq 版快照（回退前自动保存当前状态；--rebuild 一步重新打包）
  game-harness playtest add --fun <1-5> [--minutes <分钟>] [--build-label <标签>] [--stuck <...>] [--bored <...>] [--wish <...>] [--note <...>]  记一条结构化试玩（4 问）
  game-harness playtest list [--workspace <dir>]          列出所有试玩记录
  game-harness version add --title <标题> --summary <人话1> [--summary <人话2>] [--summary <人话3>]  写一条版本摘要（1–3 条，自动存快照）
  game-harness version list [--workspace <dir>]           列出所有版本摘要
  game-harness version show [seq] [--workspace <dir>]     查看某版（默认最新）与上一版的 diff
  game-harness studio [--port <端口>] [--no-open] [--timeout-ms <毫秒>] [--workspace <dir>]  打开本地网页面板（我的游戏 · 第 N 版 / 截图 / 试玩 / 一键回退 / 按我说的改一轮）
  game-harness intent list                                 列出意图动词（割草：改一波怪 / 加新敌人 / 加新升级；塔防：改一波敌人 / 加新塔）
  game-harness intent <tune_wave|add_enemy|add_upgrade|add_tower> --json '<参数JSON>' [--no-unity] [--no-shot]  按底板自动分派：改内容，自动快照→校验→测试→打包→截图，失败自动回滚
  game-harness knobs [--json]                              打印割草幸存者「人话旋钮表」（中文名→数据字段→范围→默认值）
  game-harness round brief [--json] [--workspace <dir>]    读这一轮开工输入包（未处理 inbox/版本摘要/最新试玩四问/机器人试跑/过期状态）
  game-harness round done <id...> [--workspace <dir>]      把已处理 inbox 条目标为 done（只追加标记，不删原始记录）
  game-harness survivor-sim [--workspace <dir>] [--timeout-ms <毫秒>]  3 个机器人 × 10 个种子 × 300 秒试跑割草幸存者并判门槛（达标退出 0，不达标退出 1）
  game-harness tower-sim [--workspace <dir>] [--timeout-ms <毫秒>]  3 个机器人 × 10 个种子 × 最长 300 秒试跑塔防并判门槛（达标退出 0，不达标退出 1）
  game-harness module list [--json]                        列出可用模组（底板 = 游戏版本，模组 = 可装卸的玩法/外观扩展）
  game-harness module info <id> [--json]                   看一个模组的说明、可调参数与是否已装
  game-harness module add <id> [--json '<参数JSON>'] [--no-unity] [--no-shot]  装模组：备份存档→检查→装进游戏→模组自带检查→全套检查和打包→写版本摘要，失败自动存档回滚
  game-harness module remove <id> [--no-unity]             卸模组：备份存档→还回它加的内容→全套检查和打包→写版本摘要，失败自动存档回滚
  game-harness module configure <id> --json '<参数JSON>' [--no-unity]  改模组参数后重新装上并跑检查
  game-harness module enable|disable <id> [--no-unity]     单独打开/关掉一个已装模组（参数和内容会保留/撤回）
  game-harness mcp [--workspace <dir>]                    启动 MCP stdio 服务器（给任意 MCP 客户端）
  game-harness tools                                      列出全部工具名
  game-harness --version
`

export async function runCli(argv = process.argv.slice(2)) {
  const { positionals, flags } = parseArgv(argv)
  const command = positionals[0] || 'help'
  const workspace = typeof flags.workspace === 'string' ? flags.workspace : process.cwd()
  const ctx = { defaultWorkspace: workspace }

  if (flags.version || (command === 'version' && !positionals[1])) {
    console.log(`game-harness ${PACKAGE_VERSION}`)
    return
  }
  if (command === 'help' || flags.help) {
    console.log(HELP)
    return
  }
  if (command === 'mcp') {
    startMcpStdio({ defaultWorkspace: workspace })
    return
  }
  if (command === 'tools') {
    for (const tool of tools) console.log(`${tool.name} — ${tool.description}`)
    return
  }

  try {
    if (command === 'doctor') {
      if (flags.fix) {
        const report = doctorFix(workspace)
        console.log(report.text)
        if (!report.ok) process.exitCode = 1
        return
      }
      console.log(await callTool('game_engine_status', { workspace }, ctx))
      return
    }
    if (command === 'init') {
      const payload = {
        workspace,
        name: flags.name,
        genre: typeof flags.genre === 'string' ? flags.genre : undefined,
        core_loop: typeof flags['core-loop'] === 'string' ? flags['core-loop'] : undefined,
        engine: typeof flags.engine === 'string' ? flags.engine : undefined,
        mode: typeof flags.mode === 'string' ? flags.mode : undefined,
        target_slice_minutes: typeof flags['slice-minutes'] === 'string' ? Number(flags['slice-minutes']) : undefined,
      }
      console.log(await callTool('game_project_init', payload, { ...ctx, actor: 'user' }))
      return
    }
    if (command === 'mode') {
      const mode = positionals[1]
      if (mode !== 'guided' && mode !== 'free') {
        throw Object.assign(new Error('用法：game-harness mode <guided|free> [--workspace <dir>]（仅用户在终端手动执行）'), { code: 'INVALID_INPUT' })
      }
      console.log(await callTool('game_project_update', { workspace, mode }, { ...ctx, actor: 'user' }))
      return
    }
    if (command === 'status') {
      console.log(await callTool('game_project_get', { workspace }, ctx))
      return
    }
    if (command === 'scaffold') {
      const payload = { workspace }
      if (typeof flags['editor-path'] === 'string') payload.editor_path = flags['editor-path']
      if (typeof flags.template === 'string') payload.template = flags.template
      console.log(await callTool('game_unity_scaffold', payload, ctx))
      return
    }
    if (command === 'inspect') {
      console.log(await callTool('game_unity_inspect', { workspace }, ctx))
      return
    }
    if (command === 'editor') {
      const action = positionals[1]
      if (!action) throw Object.assign(new Error('用法：game-harness editor <action> [--json <参数JSON>]'), { code: 'INVALID_INPUT' })
      let extra = {}
      if (typeof flags.json === 'string') {
        try { extra = JSON.parse(flags.json) } catch (error) {
          throw Object.assign(new Error(`--json 不是有效 JSON：${error.message}`), { code: 'INVALID_INPUT' })
        }
      } else if (typeof flags.json === 'object' && flags.json) {
        extra = flags.json
      }
      console.log(await callTool('game_unity_editor', { ...extra, action, workspace }, ctx))
      return
    }
    if (command === 'diagnose') {
      console.log(await callTool('game_unity_diagnose', { workspace, job_id: positionals[1] }, ctx))
      return
    }
    if (command === 'art-inspect') {
      const payload = { workspace }
      if (typeof flags['incoming-dir'] === 'string') payload.incoming_dir = flags['incoming-dir']
      console.log(await callTool('game_art_inspect', payload, ctx))
      return
    }
    if (command === 'sculta') {
      const action = positionals[1]
      if (action === 'recipes') {
        console.log(formatScultaRecipes())
        return
      }
      if (action === 'status' || (!action && typeof flags.recipe !== 'string')) {
        const payload = { workspace }
        if (flags['check-version'] === true) payload.check_version = true
        if (typeof flags['sculta-bin'] === 'string') payload.sculta_bin = flags['sculta-bin']
        console.log(await callTool('game_sculta_status', payload, ctx))
        return
      }
      const payload = { workspace }
      if (action) payload.name = action
      if (typeof flags['script-file'] === 'string') payload.script_path = flags['script-file']
      else if (typeof flags.script === 'string') payload.script = flags.script
      if (typeof flags.recipe === 'string') payload.recipe = flags.recipe
      if (!payload.recipe && !payload.script_path && !payload.script) {
        throw Object.assign(new Error('用法：game-harness sculta recipes | game-harness sculta [name] --recipe <recipe> [--workspace <dir>] | game-harness sculta <name> --script-file <file> [--workspace <dir>]'), { code: 'INVALID_INPUT' })
      }
      if (flags['no-import'] === true) payload.import_to_unity = false
      if (flags.glb === true) payload.include_glb = true
      if (flags['no-preview'] === true) payload.preview = false
      if (flags['no-strict'] === true) payload.strict = false
      if (flags.overwrite === true) payload.overwrite = true
      if (typeof flags['source-dir'] === 'string') payload.source_dir = flags['source-dir']
      if (typeof flags['sculta-bin'] === 'string') payload.sculta_bin = flags['sculta-bin']
      if (typeof flags['timeout-ms'] === 'string') payload.timeout_ms = Number(flags['timeout-ms'])
      console.log(await callTool('game_sculta_generate', payload, ctx))
      return
    }
    if (command === 'content-validate') {
      const payload = { workspace }
      if (typeof flags.file === 'string') payload.path = flags.file
      const report = await callTool('game_content_validate', payload, ctx)
      console.log(report)
      if (report.startsWith('内容校验：未通过')) process.exitCode = 1
      return
    }
    if (command === 'context-export') {
      const payload = { workspace }
      if (flags.stdout === true || flags['no-write'] === true) payload.write = false
      if (typeof flags['max-items'] === 'string') payload.max_items = Number(flags['max-items'])
      console.log(await callTool('game_context_export', payload, ctx))
      return
    }
    if (command === 'reference-study') {
      const reference = positionals[1]
      if (!reference) throw Object.assign(new Error('用法：game-harness reference-study <参考对象> --authorized [--output-dir <dir>]'), { code: 'INVALID_INPUT' })
      const payload = { workspace, reference, authorized: flags.authorized === true || flags.authorized === 'true' }
      if (typeof flags['output-dir'] === 'string') payload.output_dir = flags['output-dir']
      if (typeof flags['timeout-ms'] === 'string') payload.timeout_ms = Number(flags['timeout-ms'])
      console.log(await callTool('game_reference_study', payload, ctx))
      return
    }
    if (command === 'rea-analyze') {
      const reference = positionals[1]
      if (!reference) throw Object.assign(new Error('用法：game-harness rea-analyze <参考目录> --authorized [--output-dir <dir>]'), { code: 'INVALID_INPUT' })
      const payload = { workspace, reference, authorized: flags.authorized === true || flags.authorized === 'true' }
      if (typeof flags['output-dir'] === 'string') payload.output_dir = flags['output-dir']
      if (typeof flags['timeout-ms'] === 'string') payload.timeout_ms = Number(flags['timeout-ms'])
      console.log(await callTool('game_rea_analyze_reference', payload, ctx))
      return
    }
    if (command === 'tool') {
      const toolName = positionals[1]
      if (!toolName) throw Object.assign(new Error('用法：game-harness tool <工具名> [--json <JSON>]'), { code: 'INVALID_INPUT' })
      let args = {}
      if (typeof flags.json === 'string') {
        try { args = JSON.parse(flags.json) } catch (error) {
          throw Object.assign(new Error(`--json 不是有效 JSON：${error.message}`), { code: 'INVALID_INPUT' })
        }
      } else if (!process.stdin.isTTY) {
        const raw = (await readStdin()).trim()
        if (raw) {
          try { args = JSON.parse(raw) } catch (error) {
            throw Object.assign(new Error(`stdin JSON 无效：${error.message}`), { code: 'INVALID_INPUT' })
          }
        }
      }
      if (!args.workspace) args.workspace = workspace
      console.log(await callTool(toolName, args, ctx))
      return
    }
    if (command === 'preset') {
      const preset = positionals[1]
      if (!preset) throw Object.assign(new Error('用法：game-harness preset <预设名> [--timeout-ms <毫秒>]'), { code: 'INVALID_INPUT' })
      const payload = { workspace, preset }
      if (typeof flags['timeout-ms'] === 'string') payload.timeout_ms = Number(flags['timeout-ms'])
      console.log(await callTool('game_preset_run', payload, ctx))
      return
    }
    if (command === 'wait') {
      const id = positionals[1]
      if (!id) throw Object.assign(new Error('用法：game-harness wait <jobId> [--timeout-ms 120000]'), { code: 'INVALID_INPUT' })
      const timeout_ms = typeof flags['timeout-ms'] === 'string' ? Number(flags['timeout-ms']) : 120000
      console.log(await callTool('game_job_wait', { workspace, id, timeout_ms }, ctx))
      return
    }
    if (command === 'cancel') {
      const id = positionals[1]
      if (!id) throw Object.assign(new Error('用法：game-harness cancel <jobId>'), { code: 'INVALID_INPUT' })
      console.log(await callTool('game_job_cancel', { workspace, id }, ctx))
      return
    }
    if (command === 'snapshot') {
      const action = positionals[1]
      if (action === 'create') {
        const record = createSnapshot(workspace, {
          reason: typeof flags.reason === 'string' ? flags.reason : 'cli',
          summary: typeof flags.summary === 'string' ? flags.summary : '',
        })
        console.log(formatSnapshotRecord(record))
        return
      }
      if (action === 'list') {
        console.log(formatSnapshotList(listSnapshots(workspace)))
        return
      }
      if (action === 'latest') {
        const list = listSnapshots(workspace)
        console.log(list.length ? formatSnapshotRecord(list[list.length - 1]) : '还没有快照。')
        return
      }
      if (action === 'restore') {
        const seq = Number(positionals[2])
        if (!Number.isInteger(seq) || seq < 1) {
          throw Object.assign(new Error('用法：game-harness snapshot restore <seq> [--workspace <dir>]'), { code: 'INVALID_INPUT' })
        }
        const result = restoreSnapshot(workspace, seq)
        console.log(`已回退到第 ${result.restored.seq} 版快照（${result.restored.file_count} 个文件，摘要 ${result.digest.slice(0, 12)}… 校验一致）。\n回退前的状态已自动存为第 ${result.before.seq} 版。`)
        console.log('注意：源码已回退，exe 还是旧包；运行 preset build 重新打包后才是这一版的游戏（或加 --rebuild 一步完成）。')
        if (flags.rebuild === true) {
          const project = readProject(workspace)
          const spec = buildPresetCommand(project, workspace, 'unity_build_windows')
          const job = startJob(workspace, spec)
          console.log(`正在重新打包：${job.id} …`)
          const finished = await waitForJob(workspace, job.id, { timeoutMs: 15 * 60 * 1000, intervalMs: 500 })
          const exeOk = finished.status === 'passed'
          console.log(`${exeOk ? '已重新打包完成' : '重新打包没成功'}：${finished.id} ${finished.status}${finished.tests ? '' : ''}`)
          if (!exeOk) process.exitCode = 1
        }
        return
      }
      throw Object.assign(new Error('用法：game-harness snapshot create|list|latest|restore <seq> [--workspace <dir>]'), { code: 'INVALID_INPUT' })
    }
    if (command === 'playtest') {
      const action = positionals[1]
      if (action === 'add') {
        const payload = { workspace }
        if (flags.fun !== undefined) payload.fun = Number(flags.fun)
        if (flags.minutes !== undefined && flags.minutes !== true) payload.minutes = Number(flags.minutes)
        if (typeof flags['build-label'] === 'string') payload.build_label = flags['build-label']
        if (typeof flags.stuck === 'string') payload.stuck = flags.stuck
        if (typeof flags.bored === 'string') payload.bored = flags.bored
        if (typeof flags.wish === 'string') payload.wish = flags.wish
        if (typeof flags.note === 'string') payload.note = flags.note
        if (typeof flags.seq === 'string') payload.seq = Number(flags.seq)
        const record = recordPlaytest(workspace, payload)
        console.log(`已记录试玩 ${record.id}（第 ${record.seq} 版 · 好玩 ${record.fun}/5）\n${formatPlaytest(record)}`)
        return
      }
      if (action === 'list') {
        const list = listPlaytests(workspace)
        console.log(list.length ? list.map(formatPlaytest).join('\n') : '还没有试玩记录。')
        return
      }
      throw Object.assign(new Error('用法：game-harness playtest add --fun <1-5> ... | game-harness playtest list'), { code: 'INVALID_INPUT' })
    }
    if (command === 'version') {
      const action = positionals[1]
      if (action === 'add') {
        const rawSummary = flags.summary === undefined ? [] : (Array.isArray(flags.summary) ? flags.summary : [flags.summary])
        const version = await addVersion(workspace, {
          title: typeof flags.title === 'string' ? flags.title : '',
          summary: rawSummary,
          playtest_id: typeof flags.playtest === 'string' ? flags.playtest : undefined,
          snapshot_id: typeof flags.snapshot === 'string' ? Number(flags.snapshot) : undefined,
        })
        const diff = diffVersions(workspace, version.seq)
        console.log(`已记录第 ${version.seq} 版「${version.title}」· ${version.auto_snapshot ? `已自动存为第 ${version.snapshot_id} 版快照` : `关联快照 ${version.snapshot_id}`}`)
        for (const line of version.summary) console.log(`  · ${line}`)
        if (diff) console.log(`\n与上一版对比：\n${diff.text}`)
        return
      }
      if (action === 'list') {
        const versions = listVersions(workspace)
        console.log(versions.length ? versions.map(formatVersion).join('\n') : '还没有版本记录。')
        return
      }
      if (action === 'show') {
        const seq = positionals[2] === undefined ? null : Number(positionals[2])
        if (seq !== null && (!Number.isInteger(seq) || seq < 1)) throw Object.assign(new Error('用法：game-harness version show [seq]'), { code: 'INVALID_INPUT' })
        const diff = diffVersions(workspace, seq)
        console.log(diff ? diff.text : '还没有版本记录。')
        return
      }
      throw Object.assign(new Error('用法：game-harness version add --title <标题> --summary <人话>... | version list | version show [seq]'), { code: 'INVALID_INPUT' })
    }
    if (command === 'studio') {
      const port = typeof flags.port === 'string' ? Number(flags.port) : undefined
      const timeoutMs = typeof flags['timeout-ms'] === 'string' ? Number(flags['timeout-ms']) : undefined
      const studio = await startStudio(workspace, { port, timeoutMs, open: !flags['no-open'] })
      console.log(`studio 已启动：${studio.url}`)
      console.log('在浏览器里打开上面这个地址；按 Ctrl+C 结束。')
      const stop = () => { studio.close().finally(() => process.exit(0)) }
      process.once('SIGINT', stop)
      process.once('SIGTERM', stop)
      await new Promise(() => {})
      return
    }
    if (command === 'module' || command === 'modules') {
      const action = positionals[1] || 'list'
      const moduleId = positionals[2] || ''
      if (flags.json === true && (action === 'list' || action === 'info')) {
        const listed = await runModule(workspace, action, { id: moduleId }, {})
        console.log(JSON.stringify(action === 'list' ? listed.modules : listed.module, null, 2))
        return
      }
      let params
      if (typeof flags.json === 'string') {
        try { params = JSON.parse(flags.json) } catch (error) {
          throw Object.assign(new Error(`--json 不是有效 JSON：${error.message}`), { code: 'INVALID_INPUT' })
        }
        if (params === null || typeof params !== 'object' || Array.isArray(params)) {
          throw Object.assign(new Error('参数 JSON 必须是一个对象，例如 {"damage": 12}'), { code: 'INVALID_INPUT' })
        }
      } else if (flags.json === true) {
        throw Object.assign(new Error("用法：game-harness module configure <id> --json '<参数JSON>'"), { code: 'INVALID_INPUT' })
      }
      const options = { skipUnity: flags['no-unity'] === true }
      if (typeof flags['test-timeout-ms'] === 'string') options.test_timeout_ms = Number(flags['test-timeout-ms'])
      if (typeof flags['build-timeout-ms'] === 'string') options.build_timeout_ms = Number(flags['build-timeout-ms'])
      const report = await runModule(workspace, action, { id: moduleId, params }, options)
      console.log(report.text)
      if (!report.ok) process.exitCode = 1
      return
    }
    if (command === 'intent') {
      const action = positionals[1]
      if (!action || action === 'list') {
        console.log(listIntentVerbsText())
        return
      }
      if (!ALL_INTENT_VERB_NAMES.includes(action)) {
        throw Object.assign(new Error(`未知意图动词：${action}。可选：${ALL_INTENT_VERB_NAMES.join(' / ')}（运行 game-harness intent list 看说明）`), { code: 'INVALID_INPUT' })
      }
      let intentArgs = {}
      if (typeof flags.json === 'string') {
        try { intentArgs = JSON.parse(flags.json) } catch (error) {
          throw Object.assign(new Error(`--json 不是有效 JSON：${error.message}`), { code: 'INVALID_INPUT' })
        }
      } else if (flags.json === undefined && !process.stdin.isTTY) {
        const raw = (await readStdin()).trim()
        if (raw) {
          try { intentArgs = JSON.parse(raw) } catch (error) {
            throw Object.assign(new Error(`stdin JSON 无效：${error.message}`), { code: 'INVALID_INPUT' })
          }
        }
      } else if (flags.json !== undefined && flags.json !== true) {
        throw Object.assign(new Error('用法：game-harness intent <动词> --json \'<参数JSON>\''), { code: 'INVALID_INPUT' })
      }
      if (intentArgs === null || typeof intentArgs !== 'object' || Array.isArray(intentArgs)) {
        throw Object.assign(new Error('参数 JSON 必须是一个对象，例如 {"enemy":"slime","at_second":10,"count":2}'), { code: 'INVALID_INPUT' })
      }
      const options = { skipUnity: flags['no-unity'] === true, skipScreenshot: flags['no-shot'] === true }
      if (typeof flags['test-timeout-ms'] === 'string') options.test_timeout_ms = Number(flags['test-timeout-ms'])
      if (typeof flags['build-timeout-ms'] === 'string') options.build_timeout_ms = Number(flags['build-timeout-ms'])
      const report = await runIntent(workspace, action, intentArgs, options)
      console.log(report.text)
      if (!report.ok) process.exitCode = 1
      return
    }
    if (command === 'knobs') {
      console.log(formatSurvivorKnobs({ json: flags.json === true }))
      return
    }
    if (command === 'round') {
      const action = positionals[1]
      if (action === 'brief') {
        const brief = buildRoundBrief(workspace)
        console.log(flags.json === true ? JSON.stringify(brief, null, 2) : formatRoundBrief(brief))
        return
      }
      if (action === 'done') {
        const ids = positionals.slice(2)
        if (!ids.length) throw Object.assign(new Error('用法：game-harness round done <id...> [--workspace <dir>]（例如 round done ib-1）'), { code: 'INVALID_INPUT' })
        const result = markInboxDone(workspace, ids)
        const marked = result.marked.length ? result.marked.join(', ') : '无新标记'
        const already = result.already_done.length ? `（之前已标过：${result.already_done.join(', ')}）` : ''
        console.log(`已标为 done：${marked}${already} · 还剩 ${result.pending_count} 条未处理；原始记录没有删除。`)
        return
      }
      throw Object.assign(new Error('用法：game-harness round brief [--json] | round done <id...> [--workspace <dir>]'), { code: 'INVALID_INPUT' })
    }
    if (command === 'survivor-sim') {
      const timeoutMs = typeof flags['timeout-ms'] === 'string' ? Number(flags['timeout-ms']) : undefined
      const result = await runSimulation(workspace, { timeout_ms: timeoutMs })
      console.log(result.text)
      if (!result.ok || result.pass === false) process.exitCode = 1
      return
    }
    if (command === 'tower-sim') {
      const timeoutMs = typeof flags['timeout-ms'] === 'string' ? Number(flags['timeout-ms']) : undefined
      const result = await runTowerSimulation(workspace, { timeout_ms: timeoutMs })
      console.log(result.text)
      if (!result.ok || result.pass === false) process.exitCode = 1
      return
    }
    if (command === 'jobs') {
      const limit = typeof flags.limit === 'string' ? Number(flags.limit) : 20
      console.log(await callTool('game_jobs_list', { workspace, limit }, ctx))
      return
    }
    throw Object.assign(new Error(`未知命令：${command}。运行 game-harness help 查看用法。`), { code: 'UNKNOWN_COMMAND' })
  } catch (error) {
    fail(error)
  }
}

const isMain = process.argv[1] && import.meta.url === new URL(`file:///${process.argv[1].replace(/\\/g, '/')}`).href
if (isMain) {
  runCli().catch(fail)
}
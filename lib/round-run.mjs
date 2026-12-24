/**
 * Studio 后台 AI 任务：
 *   - 每次点击生成 .game-harness/studio/rounds/<id>/prompt.md 与 run.log；
 *   - 调用本机 AI CLI（优先级：GH_AI_CMD > .game-harness/studio/ai.json 的 command > 默认 claude）；
 *   - prompt 通过 stdin 传入，stdout/stderr/耗时流式写入 run.log；
 *   - 同一时间只允许一个任务；结束后检查版本号是否 +1、未处理 inbox 是否清零，未达成写进 missing_steps。
 */
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { resolveWorkspace, readProject, harnessDir } from './harness.mjs'
import { unityProjectPath } from './engines.mjs'
import { listPendingInbox } from './inbox.mjs'
import { latestVersion } from './playtests.mjs'

export const DEFAULT_AI_COMMAND = 'claude -p --output-format text --dangerously-skip-permissions'
export const DEFAULT_ROUND_TIMEOUT_MS = 15 * 60 * 1000
export const AI_UNAVAILABLE_MESSAGE = '先装好并登录 Claude Code，或按 docs/studio.md 配置自己的 AI 命令'

const REPO_BIN = fileURLToPath(new URL('../bin/game-harness.mjs', import.meta.url))

function errText(error) {
  return error && error.message ? error.message : String(error)
}

function roundsDir(ws) {
  return path.join(harnessDir(ws), 'studio', 'rounds')
}

function aiConfigFile(ws) {
  return path.join(harnessDir(ws), 'studio', 'ai.json')
}

function lastFile(ws) {
  return path.join(roundsDir(ws), 'last.json')
}

function quoteArg(value) {
  const text = String(value)
  if (/^[A-Za-z0-9_./:\\-]+$/.test(text) && !/\s/.test(text)) return text
  return `"${text.replace(/"/g, '\\"')}"`
}

/** 解析命令行字符串为 argv（支持单双引号；配置也允许直接写 JSON 数组）。 */
export function splitCommandLine(command) {
  if (Array.isArray(command)) return command.map(item => String(item)).filter(Boolean)
  const text = String(command === undefined || command === null ? '' : command).trim()
  if (!text) return []
  const tokens = []
  let current = ''
  let quote = null
  let hasToken = false
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    if (quote) {
      if (ch === quote) { quote = null; continue }
      if (ch === '\\' && quote === '"' && (text[i + 1] === '"' || text[i + 1] === '\\')) { current += text[i + 1]; i += 1; continue }
      current += ch
      continue
    }
    if (ch === '"' || ch === "'") { quote = ch; hasToken = true; continue }
    if (/\s/.test(ch)) {
      if (hasToken || current) { tokens.push(current); current = ''; hasToken = false }
      continue
    }
    current += ch
    hasToken = true
  }
  if (hasToken || current) tokens.push(current)
  return tokens
}

function pathextList(env) {
  const raw = env.PATHEXT || '.COM;.EXE;.BAT;.CMD'
  return raw.split(';').map(item => item.trim()).filter(Boolean)
}

/** 在 PATH 里找一个可执行文件；Windows 同时按 PATHEXT 补扩展名。 */
export function findExecutable(token, env = process.env) {
  const value = String(token || '').trim()
  if (!value) return null
  const fsCheck = candidate => {
    try {
      const stat = fs.statSync(candidate)
      if (!stat.isFile()) return false
      if (process.platform !== 'win32') fs.accessSync(candidate, fs.constants.X_OK)
      return true
    } catch { return false }
  }
  const withExtensions = base => {
    if (process.platform !== 'win32') return [base]
    if (path.extname(base) && fsCheck(base)) return [base]
    const list = [base]
    for (const ext of pathextList(env)) list.push(base + ext)
    return list
  }
  const hasSep = value.includes('/') || value.includes('\\')
  if (hasSep || path.isAbsolute(value)) {
    const abs = path.resolve(value)
    for (const candidate of withExtensions(abs)) if (fsCheck(candidate)) return candidate
    return null
  }
  const pathValue = env.PATH || env.Path || env.path || ''
  const dirs = pathValue.split(path.delimiter).map(item => item.trim()).filter(Boolean)
  for (const dir of dirs) {
    const base = path.join(dir, value)
    for (const candidate of withExtensions(base)) {
      if (fsCheck(candidate)) return candidate
    }
  }
  return null
}

/** 决定这一轮用哪条 AI 命令：GH_AI_CMD > .game-harness/studio/ai.json 的 command > 默认 claude。 */
export function resolveAiCommand(workspace, options = {}) {
  const ws = resolveWorkspace(workspace)
  const env = options.env || process.env
  let raw = ''
  let source = 'default'
  const fromEnv = typeof env.GH_AI_CMD === 'string' ? env.GH_AI_CMD.trim() : ''
  if (fromEnv) {
    raw = fromEnv
    source = 'GH_AI_CMD'
  } else {
    const file = aiConfigFile(ws)
    if (fs.existsSync(file)) {
      try {
        const config = JSON.parse(fs.readFileSync(file, 'utf8'))
        const command = config && config.command
        if (typeof command === 'string' && command.trim()) { raw = command.trim(); source = 'ai.json' }
        else if (Array.isArray(command) && command.length && command.every(item => typeof item === 'string' && item.trim())) { raw = command.slice(); source = 'ai.json' }
        else if (config && Object.prototype.hasOwnProperty.call(config, 'command')) {
          return { ok: false, source: 'ai.json', command: '', raw: '', message: `ai.json 里的 command 是空的或格式不对；${AI_UNAVAILABLE_MESSAGE}` }
        }
      } catch (error) {
        return { ok: false, source: 'ai.json', command: '', raw: '', message: `读取 .game-harness/studio/ai.json 失败（${errText(error)}）；${AI_UNAVAILABLE_MESSAGE}` }
      }
    }
  }
  if (!raw || (Array.isArray(raw) && !raw.length)) {
    raw = DEFAULT_AI_COMMAND
    source = 'default'
  }
  const argv = splitCommandLine(raw)
  if (!argv.length) {
    return { ok: false, source, command: raw, raw: '', message: AI_UNAVAILABLE_MESSAGE }
  }
  const executable = findExecutable(argv[0], env)
  const commandLine = Array.isArray(raw) ? raw.map(quoteArg).join(' ') : String(raw)
  if (!executable) {
    const message = source === 'default'
      ? AI_UNAVAILABLE_MESSAGE
      : `找不到 AI 命令“${argv[0]}”。${AI_UNAVAILABLE_MESSAGE}`
    return { ok: false, source, command: raw, raw: commandLine, argv, executable: null, message }
  }
  return { ok: true, source, command: raw, raw: commandLine, argv, executable, message: null }
}

/** 生成一次 AI 开发任务的 prompt.md 内容（按工作区模板选择内容操作入口）。 */
export function buildRoundPrompt(workspace, info = {}) {
  const ws = resolveWorkspace(workspace)
  const repoBin = info.repoBin || REPO_BIN
  const pending = Array.isArray(info.pendingIds) ? info.pendingIds : []
  const pendingLine = pending.length
    ? `当前未处理的收件箱条目：${pending.join('、')}。`
    : '当前没有未处理的收件箱条目。'
  let isTower = false
  try {
    const project = readProject(ws)
    const unityProject = unityProjectPath(project, ws)
    isTower = fs.existsSync(path.join(unityProject, 'Assets', 'Game', 'Resources', 'tower-content.json'))
  } catch { /* 非项目目录按 survivor 默认文案 */ }
  return buildProjectRoundPrompt(ws, repoBin, pendingLine, isTower)
}

function buildProjectRoundPrompt(ws, repoBin, pendingLine, isTower) {
  const templateName = isTower ? '2D 塔防起手模板（tower）' : '2D 割草幸存者起手模板（survivor）'
  const contentTitle = isTower ? '塔防' : '割草幸存者'
  const contentTools = isTower
    ? 'game_tune_wave / game_add_tower'
    : 'game_tune_wave / game_add_enemy / game_add_upgrade'
  const contentCli = isTower
    ? `intent add_tower --json '<参数JSON>' --workspace "${ws}"（tune_wave 同理）`
    : `intent tune_wave --json '<参数JSON>' --workspace "${ws}"（add_enemy / add_upgrade 同理）`
  const contentFile = isTower ? 'tower-content.json' : 'survivor-content.json'
  return [
    '# 游戏开发任务（按 round brief 执行）',
    '',
    `工作区（绝对路径）：${ws}`,
    `模板：${templateName}`,
    '',
    '只允许修改本工作区内的文件；禁止修改工作区之外的任何文件（包括 Game Harness 工具仓库的 docs、lib、templates 等）。',
    '',
    '你是这个游戏的开发 AI。请按 Studio 收件箱与试玩反馈完成本次修改，不要反问用户，直接执行。',
    '',
    '## 第一步：读取 round brief',
    '如果有 game-harness MCP 工具（服务名 game-harness），请直接调用 `game_round_brief` 读取；',
    '如果没有 MCP 工具，执行下面的命令（如果当前目录不是 Game Harness 仓库根，使用第二条绝对路径命令）：',
    '',
    '    node bin/game-harness.mjs round brief --workspace "' + ws + '"',
    '    node ' + quoteArg(repoBin) + ' round brief --workspace "' + ws + '"',
    '',
    '读清楚：未处理的收件箱条目、当前版本号与摘要、最新试玩反馈文字、stale 状态。',
    '',
    '## 第二步：按 brief 完成修改',
    `- ${pendingLine} 只做当前最值得改的一件事。`,
    '- 优先使用内容操作入口（会自动校验、保存快照并记录变更）：',
    `    MCP 工具 ${contentTools}；没有 MCP 时用：`,
    `    node ${quoteArg(repoBin)} ${contentCli}`,
    `    也可先运行 node ${quoteArg(repoBin)} knobs --workspace "${ws}" 查看 ${contentFile} 的字段、取值范围与默认值。`,
    '- 也允许直接编辑工作区文件；改完后按需运行校验、测试、构建和截图。',
    '- 不要修改测试断言或绕过校验；如果某项无法完成，请在收尾说明中如实写明。',
    '',
    '## 第三步：收尾（必须完成）',
    '1. 写版本摘要（版本号必须 +1）：',
    '    MCP 工具 `game_version_add { workspace, title, summary }`；没有 MCP 时用：',
    `    node ${quoteArg(repoBin)} version add --workspace "${ws}" --title "<版本标题>" --summary "<面向玩家的 1–3 条变更摘要>"`,
    '2. 把本次处理过的收件箱条目标为 done（只追加 done 标记，不删除原始记录）：',
    '    MCP 工具 `game_inbox_done { workspace, ids: [<处理过的收件箱 id...>] }`；没有 MCP 时用：',
    `    node ${quoteArg(repoBin)} round done --workspace "${ws}" <处理过的收件箱 id...>`,
    '    如果 brief 显示没有未处理条目，跳过此步；不要编造 id。',
    '3. 最后用一句话总结本次改了什么，并注明调用了哪些工具。',
    '',
    `不要在工作区留下临时文件；不要修改 ${contentFile} 之外与本次任务无关的配置。`,
    '',
  ].join('\n')
}

function makeRoundId() {
  const stamp = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)
  return `round-${stamp}-${Math.random().toString(16).slice(2, 6)}`
}

function readLastRecord(ws) {
  try {
    const data = JSON.parse(fs.readFileSync(lastFile(ws), 'utf8'))
    return data && typeof data === 'object' && data.last && typeof data.last === 'object' ? data : null
  } catch { return null }
}

function writeLastRecord(ws, record) {
  fs.mkdirSync(roundsDir(ws), { recursive: true })
  fs.writeFileSync(lastFile(ws), `${JSON.stringify(record, null, 2)}\n`, 'utf8')
}

function killTree(child) {
  if (!child || !child.pid) return
  try {
    if (process.platform === 'win32') {
      const killer = spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
      killer.on('error', () => { try { child.kill('SIGKILL') } catch { /* ignore */ } })
    } else {
      try { process.kill(-child.pid, 'SIGKILL') } catch { try { child.kill('SIGKILL') } catch { /* ignore */ } }
    }
  } catch { try { child.kill('SIGKILL') } catch { /* ignore */ } }
}

function normalizeTimeout(value) {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : DEFAULT_ROUND_TIMEOUT_MS
}

/**
 * 创建一轮 AI 回合的管理器。
 * options: { timeoutMs?, roundTimeoutMs?, env? }
 */
export function createRoundManager(workspace, options = {}) {
  const ws = resolveWorkspace(workspace)
  const env = options.env || process.env
  const timeoutMs = normalizeTimeout(options.timeoutMs !== undefined ? options.timeoutMs : options.roundTimeoutMs)
  const persisted = readLastRecord(ws)
  let last = persisted && persisted.last ? persisted.last : null
  let current = null
  let lastError = persisted && typeof persisted.error === 'string' ? persisted.error : null
  let activeStop = null

  function view() {
    const resolved = resolveAiCommand(ws, { env })
    const running = !!current
    const base = running
      ? { id: current.id, started_ms: current.started_ms, elapsed_ms: Math.max(0, Date.now() - current.started_ms) }
      : { id: last && last.id ? last.id : null, started_ms: last && last.started_ms ? last.started_ms : null, elapsed_ms: last && Number.isFinite(last.elapsed_ms) ? last.elapsed_ms : 0 }
    return {
      running,
      id: base.id,
      started_ms: base.started_ms,
      elapsed_ms: base.elapsed_ms,
      last: last ? { ...last } : null,
      error: running ? null : lastError,
      available: resolved.ok === true,
      unavailable_message: resolved.ok === true ? null : (resolved.message || AI_UNAVAILABLE_MESSAGE),
    }
  }

  function start() {
    if (current) {
      return { ok: false, conflict: true, status: 409, message: '已有 AI 任务正在运行，请等待完成后重试。', round: view() }
    }
    const resolved = resolveAiCommand(ws, { env })
    if (!resolved.ok) {
      return { ok: false, unavailable: true, status: 409, message: resolved.message || AI_UNAVAILABLE_MESSAGE, round: view() }
    }
    const id = makeRoundId()
    const dir = path.join(roundsDir(ws), id)
    const promptFile = path.join(dir, 'prompt.md')
    const logFile = path.join(dir, 'run.log')
    const beforeVersion = latestVersion(ws)
    const beforeSeq = beforeVersion ? beforeVersion.seq : 0
    const pendingBefore = listPendingInbox(ws)
    const pendingIds = pendingBefore.map(entry => entry.id)
    const prompt = buildRoundPrompt(ws, { pendingIds })
    const startedMs = Date.now()
    const startedAt = new Date(startedMs).toISOString()
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(promptFile, prompt, 'utf8')
    const fd = fs.openSync(logFile, 'a')
    const logWrite = text => { try { fs.writeSync(fd, text) } catch { /* ignore */ } }
    logWrite([
      `=== Game Harness AI task ${id} ===`,
      `workspace: ${ws}`,
      `command_source: ${resolved.source}`,
      `command: ${resolved.raw}`,
      `timeout_ms: ${timeoutMs}`,
      `started_at: ${startedAt}`,
      `before_version: ${beforeSeq}`,
      `before_pending_inbox: ${pendingIds.length ? pendingIds.join(', ') : '(none)'}`,
      '--- output ---',
      '',
    ].join('\n'))

    const relLog = path.relative(ws, logFile).replace(/\\/g, '/')
    const relPrompt = path.relative(ws, promptFile).replace(/\\/g, '/')
    let child = null
    let settled = false
    let timedOut = false
    let timeoutTimer = null
    let forceTimer = null

    const finalize = (code, signal, spawnError) => {
      if (settled) return
      settled = true
      if (timeoutTimer) { clearTimeout(timeoutTimer); timeoutTimer = null }
      if (forceTimer) { clearTimeout(forceTimer); forceTimer = null }
      const finishedMs = Date.now()
      const elapsedMs = Math.max(0, finishedMs - startedMs)
      const exitCode = typeof code === 'number' ? code : null
      const afterVersion = latestVersion(ws)
      const afterSeq = afterVersion ? afterVersion.seq : 0
      const pendingAfter = listPendingInbox(ws)
      const versionOk = afterSeq === beforeSeq + 1
      const inboxOk = pendingAfter.length === 0
      const okSteps = []
      const missingSteps = []
      if (versionOk) okSteps.push(`版本号 +1（第 ${beforeSeq} 版 → 第 ${afterSeq} 版）`)
      else missingSteps.push(`版本号没有 +1（开始是第 ${beforeSeq} 版，结束是第 ${afterSeq} 版）`)
      if (inboxOk) okSteps.push(pendingBefore.length ? `收件箱已清零（${pendingBefore.length} 条 → 0 条）` : '没有未处理的收件箱')
      else missingSteps.push(`还有 ${pendingAfter.length} 条收件箱没标为已完成（${pendingAfter.map(entry => entry.id).join(', ')}）`)
      if (timedOut) missingSteps.push(`AI 命令超过 ${timeoutMs} 毫秒还没结束，已停止`)
      else if (spawnError) missingSteps.push(`AI 命令没能启动：${errText(spawnError)}`)
      else if (exitCode !== 0) missingSteps.push(`AI 命令退出码不是 0（${exitCode === null ? `signal=${signal || 'unknown'}` : exitCode}）`)
      const ok = missingSteps.length === 0
      const error = ok ? null : 'AI 任务未完成，可能未执行完或中途出错。'
      logWrite([
        '',
        '--- result ---',
        `finished_at: ${new Date(finishedMs).toISOString()}`,
        `elapsed_ms: ${elapsedMs}`,
        `exit_code: ${exitCode === null ? '(null)' : exitCode}`,
        `signal: ${signal || '(none)'}`,
        `timed_out: ${timedOut}`,
        `after_version: ${afterSeq}`,
        `after_pending_inbox: ${pendingAfter.length}`,
        `version_plus_one: ${versionOk}`,
        `inbox_cleared: ${inboxOk}`,
        `ok: ${ok}`,
        `ok_steps: ${okSteps.join(' | ') || '(none)'}`,
        `missing_steps: ${missingSteps.join(' | ') || '(none)'}`,
        '',
      ].join('\n'))
      try { fs.closeSync(fd) } catch { /* ignore */ }
      last = {
        ok,
        ok_steps: okSteps,
        missing_steps: missingSteps,
        finished_at: new Date(finishedMs).toISOString(),
        log_path: relLog,
        id,
        prompt_path: relPrompt,
        started_ms: startedMs,
        elapsed_ms: elapsedMs,
        exit_code: exitCode,
        timed_out: timedOut,
      }
      lastError = error
      current = null
      activeStop = null
      try { writeLastRecord(ws, { last, error }) } catch { /* ignore */ }
    }

    const finish = (code, signal, spawnError) => finalize(code, signal, spawnError)
    try {
      child = spawn(resolved.raw, [], {
        cwd: ws,
        env: { ...env, GAME_HARNESS_WORKSPACE: ws },
        shell: true,
        windowsHide: true,
        detached: process.platform !== 'win32',
        stdio: ['pipe', 'pipe', 'pipe'],
      })
    } catch (error) {
      // spawn 同步抛错也要给 state 一个落点，然后直接按 409 返回。
      lastError = `AI 命令没能启动：${errText(error)}`
      return { ok: false, status: 409, message: AI_UNAVAILABLE_MESSAGE, round: view() }
    }

    current = { id, started_ms: startedMs, dir, promptFile, logFile, relLog, relPrompt }

    child.on('error', error => {
      finish(null, 'spawn-error', error)
    })
    if (child.stdout) child.stdout.on('data', chunk => logWrite(`[stdout] ${chunk.toString('utf8')}`))
    if (child.stderr) child.stderr.on('data', chunk => logWrite(`[stderr] ${chunk.toString('utf8')}`))
    child.on('close', (code, signal) => finish(code, signal, null))
    try {
      child.stdin.on('error', () => { /* 命令不读 stdin 提前退出时忽略 EPIPE */ })
      child.stdin.end(prompt, 'utf8')
    } catch { /* ignore */ }

    timeoutTimer = setTimeout(() => {
      timedOut = true
      logWrite(`\n[timeout] 超过 ${timeoutMs} 毫秒，正在停止 AI 命令…\n`)
      killTree(child)
      forceTimer = setTimeout(() => finish(null, 'timeout', null), 2500)
    }, timeoutMs)
    activeStop = () => {
      if (settled) return
      settled = true
      timedOut = true
      if (timeoutTimer) { clearTimeout(timeoutTimer); timeoutTimer = null }
      if (forceTimer) { clearTimeout(forceTimer); forceTimer = null }
      killTree(child)
      try { fs.closeSync(fd) } catch { /* ignore */ }
      current = null
      activeStop = null
    }

    return { ok: true, status: 200, job_id: id, prompt_path: relPrompt, log_path: relLog, round: view() }
  }

  return {
    view,
    start,
    timeoutMs,
    close() {
      if (activeStop) activeStop()
    },
  }
}

/** 给 buildStudioState 在没传 manager 时用的只读视图：从磁盘读上次结果 + 当前 CLI 是否可用。 */
export function readRoundState(workspace, options = {}) {
  const ws = resolveWorkspace(workspace)
  const persisted = readLastRecord(ws)
  const last = persisted && persisted.last ? persisted.last : null
  const resolved = resolveAiCommand(ws, options)
  return {
    running: false,
    id: last && last.id ? last.id : null,
    started_ms: last && last.started_ms ? last.started_ms : null,
    elapsed_ms: last && Number.isFinite(last.elapsed_ms) ? last.elapsed_ms : 0,
    last: last ? { ...last } : null,
    error: persisted && typeof persisted.error === 'string' ? persisted.error : null,
    available: resolved.ok === true,
    unavailable_message: resolved.ok === true ? null : (resolved.message || AI_UNAVAILABLE_MESSAGE),
  }
}
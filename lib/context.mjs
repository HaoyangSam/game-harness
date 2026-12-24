/**
 * Optional compact project-context export ("AI context pack").
 * Read-only over project files; writes only under .game-harness/context/ when requested.
 * This is a convenience snapshot, not a gate or a limit on what a strong agent can inspect or edit.
 */
import fs from 'node:fs'
import path from 'node:path'
import { resolveWorkspace, readProject, listTasks } from './harness.mjs'
import { listJobs } from './jobs.mjs'
import { inspectUnityProject } from './unity.mjs'
import { resolveContentPath, validateGridContentFile } from './content.mjs'

export const CONTEXT_SCHEMA_VERSION = 1
export const CONTEXT_DIR_REL = path.join('.game-harness', 'context')
export const CONTEXT_JSON_FILE = 'project-context.json'
export const CONTEXT_MD_FILE = 'project-context.md'

function clampItems(value, fallback = 20) {
  const n = Number.isFinite(Number(value)) ? Math.round(Number(value)) : fallback
  return Math.max(1, Math.min(100, n))
}

function relPath(ws, file) {
  const rel = path.relative(ws, file)
  return rel && !rel.startsWith('..') ? rel.split(path.sep).join('/') : file
}

function listDocFiles(ws, limit = 30) {
  const docsRoot = path.join(ws, 'docs')
  if (!fs.existsSync(docsRoot)) return []
  const out = []
  const visit = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (out.length >= limit) return
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) visit(full)
      else if (entry.isFile()) out.push(relPath(ws, full))
    }
  }
  visit(docsRoot)
  return out
}

function summarizeUnity(ws, project, maxItems) {
  let info
  try {
    info = inspectUnityProject(project, ws)
  } catch (error) {
    return { available: false, error: error.message, code: error.code || '' }
  }
  const d = info.diagnostics || {}
  const summary = d.summary || {}
  const buildConfig = d.build_config || {}
  return {
    available: true,
    project_root: relPath(ws, info.projectRoot),
    unity_version: info.unityVersion || '',
    package_count: info.packageCount,
    test_framework_version: info.testFrameworkVersion || '',
    test_framework_source: info.testFrameworkSource || '',
    bridge_installed: info.bridgeInstalled,
    build_script_installed: info.buildScriptInstalled,
    counts: info.counts,
    assemblies: info.assemblies.map(a => ({
      name: a.name,
      path: a.path,
      root_namespace: a.rootNamespace,
      references: a.references,
      include_platforms: a.includePlatforms,
    })),
    build_scenes: info.buildScenes.map(s => ({ path: s.path, enabled: s.enabled })),
    scenes: info.scenes.slice(0, maxItems),
    scenes_total: info.scenes.length,
    prefabs: info.prefabs.slice(0, maxItems),
    prefabs_total: info.prefabs.length,
    scripts: info.scripts.slice(0, maxItems),
    scripts_total: info.scripts.length,
    warnings: info.warnings,
    diagnostics: {
      summary,
      issues_count: d.issues_count ?? (d.issues || []).length,
      issues: (d.issues || []).slice(0, 10),
      build_config: {
        settings_present: buildConfig.settings_present === true,
        settings_format: buildConfig.settings_format || (buildConfig.settings_present ? 'yaml' : 'missing'),
        settings_binary: buildConfig.settings_binary === true,
        total_scenes: buildConfig.total_scenes ?? 0,
        enabled_scenes: buildConfig.enabled_scenes ?? 0,
        missing_scene_files: buildConfig.missing_scene_files || [],
        duplicate_scenes: buildConfig.duplicate_scenes || [],
        build_script_installed: buildConfig.build_script_installed === true,
        build_script_has_build_windows: buildConfig.build_script_has_build_windows === true,
      },
    },
  }
}

function summarizeContent(ws) {
  const file = resolveContentPath(ws)
  if (!fs.existsSync(file)) {
    return { exists: false, path: relPath(ws, file) }
  }
  try {
    const result = validateGridContentFile(file)
    return {
      exists: true,
      path: relPath(ws, file),
      valid: result.valid,
      errors: result.errors.slice(0, 10),
      errors_count: result.errors.length,
      summary: result.summary,
    }
  } catch (error) {
    return { exists: true, path: relPath(ws, file), valid: false, error: error.message, errors_count: 1, errors: [] }
  }
}

function buildSuggestions(context) {
  const suggestions = []
  const unity = context.unity
  if (unity?.available && unity.diagnostics?.summary?.errors > 0) {
    suggestions.push(`先处理 Unity 静态诊断中的 ${unity.diagnostics.summary.errors} 个错误（可用 game_unity_inspect 复看）`)
  }
  const content = context.content
  if (content?.exists && content.valid === false) {
    suggestions.push('grid-content.json 校验未通过，先运行 game_content_validate 修正字段/引用')
  }
  const blocked = context.tasks.open.filter(t => t.status === 'blocked')
  if (blocked.length) suggestions.push(`有 ${blocked.length} 个 blocked 任务需要人类或外部条件：${blocked.slice(0, 3).map(t => t.id).join(', ')}`)
  if (!context.tasks.open.some(t => t.status === 'doing')) {
    const next = context.tasks.open.find(t => t.priority === 'P0') || context.tasks.open[0]
    if (next) suggestions.push(`当前没有 doing 任务，可优先推进 ${next.id} [${next.priority}/${next.status}] ${next.title}`)
  }
  if (context.project.gates.find(g => g.id === 'G0')?.status !== 'passed') {
    suggestions.push('G0 环境门未通过：先调用 game_engine_status / 跑一次最小编译测试')
  }
  if (!suggestions.length) suggestions.push('当前状态无阻塞项；按任务板继续推进并回写可核对证据')
  return suggestions
}

export function buildProjectContext(workspace, options = {}) {
  const ws = resolveWorkspace(workspace)
  const maxItems = clampItems(options.max_items, 20)
  const project = readProject(ws)
  const allTasks = listTasks(ws)
  const counts = { todo: 0, doing: 0, blocked: 0, done: 0 }
  for (const task of allTasks) counts[task.status] = (counts[task.status] || 0) + 1
  const openTasks = allTasks
    .filter(task => task.status !== 'done')
    .sort((a, b) => {
      const rank = { doing: 0, blocked: 1, todo: 2 }
      return (rank[a.status] ?? 9) - (rank[b.status] ?? 9)
    })
    .slice(0, maxItems)
    .map(task => ({
      id: task.id,
      title: task.title,
      status: task.status,
      priority: task.priority,
      area: task.area,
      acceptance: task.acceptance || '',
      evidence_count: Array.isArray(task.evidence) ? task.evidence.length : 0,
    }))

  const jobs = listJobs(ws, 8).map(job => ({
    id: job.id,
    preset: job.preset || '',
    label: job.label || '',
    status: job.status || '',
    exit_code: job.exit_code ?? null,
    started_at: job.started_at || '',
    finished_at: job.finished_at || '',
  }))

  const context = {
    schemaVersion: CONTEXT_SCHEMA_VERSION,
    generated_at: new Date().toISOString(),
    workspace: ws,
    project: {
      name: project.name,
      engine: project.engine,
      mode: project.mode || 'guided',
      genre: project.genre || '',
      core_loop: project.core_loop || '',
      art_tier: project.art_tier || '',
      target_slice_minutes: project.target_slice_minutes,
      unity_project: project.unity_project || '',
      editor_path: project.editor_path || '',
      gates: (project.gates || []).map(g => ({
        id: g.id,
        name: g.name,
        status: g.status,
        evidence_count: Array.isArray(g.evidence) ? g.evidence.length : 0,
      })),
    },
    tasks: { counts, open: openTasks, open_total: allTasks.filter(t => t.status !== 'done').length },
    unity: project.engine === 'unity' ? summarizeUnity(ws, project, maxItems) : { available: false, error: `engine=${project.engine} 暂不支持 Unity 检查` },
    content: summarizeContent(ws),
    jobs,
    docs: listDocFiles(ws, Math.min(maxItems * 2, 60)),
  }
  context.suggestions = buildSuggestions(context)
  return context
}

export function renderContextMarkdown(context) {
  const lines = []
  const p = context.project
  lines.push('# Game Harness 项目上下文')
  lines.push('')
  lines.push(`生成时间：${context.generated_at} · schemaVersion ${context.schemaVersion}`)
  lines.push('')
  lines.push('## 项目')
  lines.push(`- 名称：${p.name} · 引擎：${p.engine} · 模式：${p.mode}`)
  lines.push(`- 类型：${p.genre || '未指定'}`)
  lines.push(`- 核心循环：${p.core_loop || '未指定'}`)
  lines.push(`- 切片目标：${p.target_slice_minutes} 分钟 · 美术：${p.art_tier || '未指定'}`)
  lines.push(`- Unity 工程：${p.unity_project || '未设置'} · 编辑器覆盖：${p.editor_path || '未设置'}`)
  lines.push(`- 项目检查点：${p.gates.map(g => `${g.id}=${g.status}`).join(' · ')}`)
  lines.push('')
  lines.push('## 任务')
  const c = context.tasks.counts
  lines.push(`- 计数：todo=${c.todo} doing=${c.doing} blocked=${c.blocked} done=${c.done}`)
  if (context.tasks.open.length) {
    lines.push(`- 未完成（展示 ${context.tasks.open.length}/${context.tasks.open_total}）：`)
    for (const t of context.tasks.open) {
      lines.push(`  - ${t.id} [${t.priority}/${t.status}] (${t.area}) ${t.title}${t.acceptance ? ` · 验收：${t.acceptance}` : ''}`)
    }
  } else {
    lines.push('- 没有未完成任务')
  }
  lines.push('')
  lines.push('## Unity 工程')
  const u = context.unity
  if (!u || !u.available) {
    lines.push(`- 不可用：${u?.error || '未检查'}`)
  } else {
    lines.push(`- 路径：${u.project_root} · 版本：${u.unity_version || '未知'} · 包：${u.package_count} · Test Framework：${u.test_framework_version || '未配置'}`)
    lines.push(`- 资源：场景 ${u.counts.scenes} · 预制体 ${u.counts.prefabs} · 材质 ${u.counts.materials} · 脚本 ${u.counts.scripts} · asmdef ${u.counts.assemblies}`)
    if (u.assemblies.length) lines.push(`- 程序集：${u.assemblies.map(a => `${a.name}${a.include_platforms.length ? `[${a.include_platforms.join(',')}]` : ''}`).join(' · ')}`)
    if (u.scenes.length) lines.push(`- 场景：${u.scenes.join(' | ')}${u.scenes_total > u.scenes.length ? `（还有 ${u.scenes_total - u.scenes.length} 个）` : ''}`)
    if (u.prefabs.length) lines.push(`- 预制体（前 ${u.prefabs.length}/${u.prefabs_total}）：${u.prefabs.join(' | ')}`)
    if (u.build_scenes.length) lines.push(`- 构建场景：${u.build_scenes.map(s => `${s.path}${s.enabled ? '' : '(disabled)'}`).join(' | ')}`)
    const ds = u.diagnostics.summary
    lines.push(`- 诊断：错误 ${ds.errors ?? 0} · 提醒 ${ds.warnings ?? 0} · 缺失脚本 ${ds.missing_scripts ?? 0} · 未解析脚本 GUID ${ds.unresolved_scripts ?? 0} · 未解析资源引用 ${ds.unresolved_references ?? 0}`)
    const bc = u.diagnostics.build_config
    if (bc.settings_binary) {
      lines.push(`- 构建脚本：${bc.build_script_installed ? (bc.build_script_has_build_windows ? '已安装（含 BuildWindows）' : '已安装（缺少 BuildWindows）') : '未安装'} · 构建场景未静态解析（二进制 Build Settings）`)
    } else {
      lines.push(`- 构建脚本：${bc.build_script_installed ? (bc.build_script_has_build_windows ? '已安装（含 BuildWindows）' : '已安装（缺少 BuildWindows）') : '未安装'} · 启用场景 ${bc.enabled_scenes}/${bc.total_scenes}`)
    }
    if (u.warnings.length) lines.push(`- 提醒：${u.warnings.join(' | ')}`)
    if (u.diagnostics.issues.length) {
      lines.push(`- 诊断问题（前 ${u.diagnostics.issues.length}/${u.diagnostics.issues_count}）：`)
      for (const issue of u.diagnostics.issues) {
        lines.push(`  - [${issue.severity || 'info'}] ${issue.code || ''} ${issue.message || ''}`)
      }
    }
  }
  lines.push('')
  lines.push('## 内容（grid-content.json）')
  const content = context.content
  if (!content || !content.exists) {
    lines.push(`- 未找到：${content?.path || 'Assets/Game/Resources/grid-content.json'}`)
  } else {
    lines.push(`- 文件：${content.path} · 校验：${content.valid ? '通过' : '未通过'}${content.errors_count ? `（${content.errors_count} 个错误）` : ''}`)
    if (content.summary) {
      const s = content.summary
      const board = s.board ? `${s.board.width}x${s.board.height}` : '未知'
      lines.push(`- 摘要：id=${s.id} · 棋盘 ${board} · ${s.floorCount} 层 · ${s.enemyCount} 种敌人 · ${s.upgradeCount} 个升级 · 每层最多 ${s.maxSpawnsPerFloor} 个敌人`)
      if (s.floorSpawns.length) lines.push(`- 每层敌人数：${s.floorSpawns.map(item => `${item.floor}:${item.total}`).join(' ')}`)
    }
    for (const error of content.errors || []) lines.push(`  - ${error.path}: ${error.message}`)
  }
  lines.push('')
  lines.push('## 最近任务（jobs）')
  if (!context.jobs.length) {
    lines.push('- 暂无 job 记录')
  } else {
    for (const job of context.jobs) {
      lines.push(`- ${job.id} · ${job.preset} · ${job.status}${job.exit_code === null ? '' : ` exit=${job.exit_code}`} · ${job.started_at}`)
    }
  }
  lines.push('')
  lines.push('## 文档')
  if (context.docs.length) lines.push(context.docs.map(d => `- ${d}`).join('\n'))
  else lines.push('- 未找到 docs 目录下的文件')
  lines.push('')
  lines.push('## 下一步建议')
  for (const suggestion of context.suggestions) lines.push(`- ${suggestion}`)
  lines.push('')
  return lines.join('\n')
}

export function exportProjectContext(workspace, options = {}) {
  const ws = resolveWorkspace(workspace)
  const context = buildProjectContext(ws, options)
  const markdown = renderContextMarkdown(context)
  const outputDir = path.join(ws, CONTEXT_DIR_REL)
  const jsonPath = path.join(outputDir, CONTEXT_JSON_FILE)
  const mdPath = path.join(outputDir, CONTEXT_MD_FILE)
  const write = options.write !== false

  if (write) {
    fs.mkdirSync(outputDir, { recursive: true })
    fs.writeFileSync(jsonPath, `${JSON.stringify(context, null, 2)}\n`, 'utf8')
    fs.writeFileSync(mdPath, markdown, 'utf8')
  }

  return {
    written: write,
    paths: write ? { json: jsonPath, markdown: mdPath } : null,
    relative_paths: write ? { json: relPath(ws, jsonPath), markdown: relPath(ws, mdPath) } : null,
    context,
    markdown,
  }
}

export function formatContextExport(result) {
  const c = result.context
  const lines = [result.written ? '已导出项目上下文（可选辅助，不限制强 AI 直接读写工程）。' : '项目上下文（未写文件）：']
  if (result.written) {
    lines.push(`- Markdown：${result.paths.markdown}`)
    lines.push(`- JSON：${result.paths.json}`)
  }
  lines.push(`项目：${c.project.name}（${c.project.engine}/${c.project.mode}）· 任务 todo=${c.tasks.counts.todo} doing=${c.tasks.counts.doing} blocked=${c.tasks.counts.blocked} done=${c.tasks.counts.done}`)
  if (c.unity?.available) {
    lines.push(`Unity：${c.unity.unity_version || '未知版本'} · 场景 ${c.unity.counts.scenes} · 脚本 ${c.unity.counts.scripts} · 预制体 ${c.unity.counts.prefabs} · 诊断错误 ${c.unity.diagnostics.summary.errors ?? 0}/提醒 ${c.unity.diagnostics.summary.warnings ?? 0}`)
  } else {
    lines.push(`Unity：不可用（${c.unity?.error || '未检查'}）`)
  }
  if (c.content?.exists) {
    lines.push(`内容：${c.content.path} · ${c.content.valid ? '校验通过' : `校验未通过（${c.content.errors_count} 个错误）`}`)
  } else {
    lines.push('内容：未找到 grid-content.json')
  }
  if (result.written) lines.push('建议：强 AI 可只读本快照做导航，需要细节时再直接读文件或调用工具；不要把它当成限制上限。')
  return lines.join('\n')
}
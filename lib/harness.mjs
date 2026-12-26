/**
 * Local state store and workspace scaffolding for Game Harness.
 * Zero third-party dependencies; Node.js 22+.
 */
import fs from 'node:fs'
import path from 'node:path'
import { verifyEvidence } from './evidence.mjs'
import { appendPlaytestRecord } from './playtests.mjs'

export const GATES = [
  { id: 'G0', name: '环境就绪', hint: 'Unity/引擎可用，批处理命令能跑通' },
  { id: 'G1', name: '首个可玩范围定义', hint: '只保留 1 个核心循环 + 最多 3 个机制' },
  { id: 'G2', name: '核心循环可玩', hint: '占位美术下，核心循环可运行并通过自动测试' },
  { id: 'G3', name: '10 分钟切片', hint: '10–15 分钟有完整决策循环；5 次试玩记录' },
  { id: 'G4', name: '内容管线', hint: '数据驱动内容可批量扩展，自动测试仍通过' },
  { id: 'G5', name: '发布候选', hint: '构建、设置、存档、许可与素材记录完成' },
]

export const TASK_STATUSES = ['todo', 'doing', 'blocked', 'done']
export const TASK_AREAS = ['design', 'code', 'content', 'qa', 'art', 'build']
export const PRIORITIES = ['P0', 'P1', 'P2']
export const GATE_STATUSES = ['pending', 'in_progress', 'passed']
export const PROJECT_MODES = ['guided', 'free']

const AGENTS_START = '<!-- GAME-HARNESS:START -->'
const AGENTS_END = '<!-- GAME-HARNESS:END -->'

export class GameHarnessError extends Error {
  constructor(message, code = 'GAME_HARNESS_ERROR') {
    super(message)
    this.name = 'GameHarnessError'
    this.code = code
  }
}

function nowIso() {
  return new Date().toISOString()
}

function text(value, field, { required = false, max = 8000 } = {}) {
  if (value === undefined || value === null) {
    if (required) throw new GameHarnessError(`${field} 不能为空`, 'INVALID_INPUT')
    return ''
  }
  if (typeof value !== 'string') throw new GameHarnessError(`${field} 必须是字符串`, 'INVALID_INPUT')
  const out = value.trim()
  if (required && !out) throw new GameHarnessError(`${field} 不能为空`, 'INVALID_INPUT')
  if (out.length > max) throw new GameHarnessError(`${field} 过长（上限 ${max} 字符）`, 'INVALID_INPUT')
  return out
}

function oneOf(value, field, allowed) {
  if (!allowed.includes(value)) {
    throw new GameHarnessError(`${field} 必须是 ${allowed.join(' / ')} 之一`, 'INVALID_INPUT')
  }
  return value
}

export function resolveWorkspace(workspace) {
  const raw = typeof workspace === 'string' && workspace.trim() ? workspace.trim() : process.cwd()
  return path.resolve(raw)
}

export function harnessDir(workspace) {
  return path.join(resolveWorkspace(workspace), '.game-harness')
}

function projectFile(workspace) {
  return path.join(harnessDir(workspace), 'project.json')
}

function tasksFile(workspace) {
  return path.join(harnessDir(workspace), 'tasks.json')
}

export function jobsDir(workspace) {
  return path.join(harnessDir(workspace), 'jobs')
}

function writeJsonAtomic(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`
  fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
  fs.renameSync(tmp, file)
}

function readJson(file) {
  if (!fs.existsSync(file)) return null
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (error) {
    throw new GameHarnessError(`文件损坏：${error.message}`, 'CORRUPT')
  }
}

function writeIfMissing(file, content) {
  if (!fs.existsSync(file)) {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, content, 'utf8')
  }
}

export function agentsBlock(project) {
  const mode = project.mode || 'guided'
  const modeLine = mode === 'free'
    ? `当前模式：free。工具只做项目账本、证据记录与引擎执行，不限制代理的架构、功能范围或任务并行；项目检查点、P0 上限和范围卡都是可选建议，强代理可以自由扩展、提前验证或跳过流程。注意：free 只放宽流程限制，任务标为 done 仍必须引用可回对的真实通过 job 证据。`
    : `当前模式：guided。按项目检查点与范围卡推进；一次只做一个 P0 任务，先证明核心循环再扩展。`
  return `${AGENTS_START}
# Game Harness 代理规则（自动维护）

如果当前 Agent 不能用 MCP，就在项目目录运行 node <Game Harness 仓库>/bin/game-harness.mjs <子命令> --workspace .；完整流程先读 <Game Harness 仓库>/docs/agent-quickstart.md。常用子命令：
- node <Game Harness 仓库>/bin/game-harness.mjs doctor --workspace .
- node <Game Harness 仓库>/bin/game-harness.mjs round brief --workspace .
- node <Game Harness 仓库>/bin/game-harness.mjs tool game_project_get --workspace .
- node <Game Harness 仓库>/bin/game-harness.mjs preset unity_compile --workspace .
- node <Game Harness 仓库>/bin/game-harness.mjs version add --workspace . --title "<标题>" --summary "<面向玩家的变更>"

${modeLine}

1. 开始前先读取 \`.game-harness/project.json\` 与 \`docs/design/GDD.md\`；用 \`game_project_get\` 获取当前项目检查点与任务。
2. ${mode === 'free' ? '范围上限（1 个核心循环 + 最多 ' + project.scope_limits.max_mechanics + ' 个机制，切片 ' + project.target_slice_minutes + ' 分钟）是默认建议，不是能力上限；先把可玩闭环跑通，再按需要扩展。' : '一次只做一个 P0 任务；当前 P0 未通过编译/测试前，不新增玩法机制。范围上限：1 个核心循环 + 最多 ' + project.scope_limits.max_mechanics + ' 个机制，切片目标 ' + project.target_slice_minutes + ' 分钟。'}
3. ${mode === 'free' ? '可用 \`game_preset_run\` 或 \`game_custom_run\` 执行任意编译、测试、构建命令并留下日志；也可以直接使用你自己的 shell 与文件工具。但把任务标为 done 仍必须引用真实通过、可由工具回查的 job 证据；没有 job id 不得声称“已完成/已通过”。' : '机制实现后必须通过 \`game_preset_run\` 启动编译或测试，再用 \`game_job_status\` / \`game_job_log\` 读取真实结果。没有 job id 或日志证据，不许把任务标为 done，不许声称“已完成/已通过”。'}
4. G3 通过前只使用占位美术是默认建议：几何体、纯色、程序化纹理、UI 卡片或许可清晰的 CC0 素材；如果你有明确的美术/玩法判断，可以自行选择，但记录来源与取舍。
5. 不复制任何参考游戏的源码、素材、内部命名或界面。REA 只用于你拥有或明确获授权的参考游戏，产物限于行为规格与验收用例。
6. 做不出来时把任务标为 \`blocked\` 并写清阻塞原因和下一步需要人类做的事，不要伪造日志或缩小验收标准。
7. 素材来源与许可记录在 \`docs/assets/ASSETS.md\`；设计取舍记录在 \`docs/design/DECISIONS.md\`；试玩记录用 \`game_playtest_add\`。
8. 操作 Unity 工程时优先用工具层：修改前 \`game_unity_inspect\`；查层级/列资源/创建场景对象、材质、预制体用 \`game_unity_editor\`；编译、测试、构建后用 \`game_unity_diagnose\` 读取文件/行号/错误码与失败测试。不要只靠读日志尾部猜错误。
9. 用户提愿望时永远按三档回应，既不说“都能做”，也不说“做不了”：
   - 今天就能做：3D 小场景（固定相机、程序化/方块美术）、一个核心循环、升级/拾取/敌人 AI、存档、菜单、音效开关；
   - 能做但要等或有代价：第三人称跟随镜头、简单过场镜头、更好看的美术、多关卡；
   - 第一版不做、给个能玩的替身：联机 → 本地双人/热座/本地排行榜；大场面 CG → 开场镜头/过场/几秒动画；开放世界 → 一张图一个场景。
   所有需求写进需求池（\`docs/design/SCOPE.md\` 的「需求池」表），每条带状态：当前版本 / 后续版本 / 替代做法；当前版本只推进一项需求（WIP = 1），其余留在池中。
10. 先确认 3 个问题（参考哪类游戏？10 分钟内希望玩到什么？哪项体验最不能少？）→ 将答案写入玩家视角范围卡（\`docs/design/SCOPE.md\`：第一版做什么 / 不做什么 / 怎么算完成 / 大概几分钟能玩）。用可运行的内容展示方向，而非只做文字承诺；先交付可运行的最小版本，再逐步扩展。
${AGENTS_END}`
}

function upsertAgentsFile(workspace, project) {
  const file = path.join(resolveWorkspace(workspace), 'AGENTS.md')
  const block = agentsBlock(project)
  let current = ''
  if (fs.existsSync(file)) current = fs.readFileSync(file, 'utf8')
  if (current.includes(AGENTS_START) && current.includes(AGENTS_END)) {
    const start = current.indexOf(AGENTS_START)
    const end = current.indexOf(AGENTS_END) + AGENTS_END.length
    fs.writeFileSync(file, `${current.slice(0, start)}${block}${current.slice(end)}`.trimEnd() + '\n', 'utf8')
  } else {
    const prefix = current.trim() ? `${current.trimEnd()}\n\n` : '# AGENTS\n\n'
    fs.writeFileSync(file, `${prefix}${block}\n`, 'utf8')
  }
}

function ensureClaudeAlias(workspace) {
  writeIfMissing(path.join(resolveWorkspace(workspace), 'CLAUDE.md'), '@AGENTS.md\n')
}

function gddTemplate(project) {
  return `# ${project.name} — 游戏设计文档（GDD）

> 由 Game Harness 初始化。先把这份文档写短、写具体；G3 前不要扩成完整设定集。

## 一句话概念

${project.genre}：${project.core_loop}

## 目标感受

- 玩家每 30 秒做一次什么决策？
- 10 分钟结束时玩家应该想：“再来一局”还是“我想试试另一种搭配”？

## 核心循环

1. 观察 / 获取信息：
2. 做决策 / 付出代价：
3. 获得反馈 / 改变状态：
4. 回到第 1 步的新变化：

## 机制（最多 ${project.scope_limits.max_mechanics} 个）

| # | 机制 | 与其他机制的互动 | 验收方式 |
| --- | --- | --- | --- |
| 1 |  |  |  |
| 2 |  |  |  |
| 3 |  |  |  |

## 反目标（明确不做）

- 不做第二个核心玩法；
- G3 前不做正式美术、过场动画、配音；
- 不做多人、账号、云存档、商城。

## 美术策略（目标：${project.art_tier}）

- 占位：几何体 / 纯色 / 程序化纹理 / UI 卡片；
- 可读性优先于华丽：颜色区分状态，形状区分类型，文字说明规则；
- 所有素材来源与许可记录在 \`docs/assets/ASSETS.md\`。

## 切片成功判据（G3）

- [ ] 10–15 分钟内出现 3 次以上有意义的取舍；
- [ ] 核心规则有自动测试，且当前版本编译/测试通过；
- [ ] 至少 5 次试玩记录，能说出一个“想继续玩”的理由；
- [ ] 全程占位美术下可玩。
`
}

function scopeTemplate(project) {
  return `# 范围卡

- **项目**：${project.name}
- **引擎**：${project.engine}
- **类型**：${project.genre}
- **核心循环**：${project.core_loop}
- **切片时长**：${project.target_slice_minutes} 分钟
- **美术层级**：${project.art_tier}
- **机制上限**：${project.scope_limits.max_mechanics}
- **同时进行的 P0 任务上限**：${project.scope_limits.max_p0_in_progress}

## 范围冻结规则

1. 当前项目检查点未通过，不开启下一阶段工作；
2. 新增机制前先删掉一个旧机制，或证明新机制属于当前核心循环；
3. G3 通过前禁止正式美术、音效资产采购、多人/联网功能。

## 玩家视角范围卡

- **第一版做什么**：${project.core_loop}
- **不做什么**：联机、开放世界、大场面 CG、正式美术（第一版用替代做法，见需求池）
- **怎么算完成**：10 分钟内能从头玩到结算，核心循环自动测试通过，能打包并真人试玩
- **大概几分钟能玩**：约 ${project.target_slice_minutes} 分钟

## 需求池

> 所有需求先进入此表，每条带状态：\`当前版本\` / \`后续版本\` / \`替代做法\`。当前版本只推进一项需求（WIP = 1）。

| 需求（玩家原话） | 状态 | 落地方式 / 替代做法 | 目标版本 |
| --- | --- | --- | --- |
| （示例）加个新武器 | 当前版本 | 追加到武器表并配一条解锁升级 | 第 1 版 |
| （示例）做成联机 | 替代做法 | 第一版先做本地双人 / 热座 / 本地排行榜 | — |
`
}

function decisionsTemplate() {
  return `# 设计取舍记录（ADR）

## 模板

### YYYY-MM-DD — 决策标题

- **背景**：
- **选项**：
- **决定**：
- **代价 / 风险**：
- **何时复核**：
`
}

function assetsTemplate() {
  return `# 素材台账

> G3 通过前只用占位素材（几何体、纯色、程序化、UI 卡片）。使用任何外部素材前先记录来源与许可。

| 名称 | 类型 | 来源 / 作者 | 许可 | 状态（占位/最终） | 备注 |
| --- | --- | --- | --- | --- | --- |
| placeholder_cube | 3D/2D | 本机生成 | 自有 | 占位 | 默认方块 |
`
}

function playtestsTemplate() {
  return `# 试玩记录

> 每次试玩后立即记录。G3 需要至少 5 次记录。用 \`game_playtest_add\` 追加。

`
}

function evidenceTemplate() {
  return `# 行为证据（REA / 参考分析）

> 仅用于有权分析的参考游戏。只记录行为规格、边界与验收用例，不保存源码或素材。

`
}

export function initProject(workspace, input = {}) {
  const ws = resolveWorkspace(workspace)
  if (fs.existsSync(projectFile(ws))) {
    const existing = readJson(projectFile(ws))
    if (existing) {
      ensureClaudeAlias(ws)
      return existing
    }
  }
  const name = text(input.name, 'name', { required: true, max: 120 })
  const engine = oneOf(input.engine ?? 'unity', 'engine', ['unity'])
  const mode = oneOf(input.mode ?? 'guided', 'mode', PROJECT_MODES)
  const genre = text(input.genre, 'genre', { max: 200 })
  const coreLoop = text(input.core_loop, 'core_loop', { max: 1000 })
  const artTier = text(input.art_tier, 'art_tier', { max: 200 }) || 'placeholder-only'
  const sliceRaw = input.target_slice_minutes ?? 12
  const sliceMinutes = Number(sliceRaw)
  if (!Number.isFinite(sliceMinutes) || sliceMinutes < 5 || sliceMinutes > 30) {
    throw new GameHarnessError('target_slice_minutes 必须在 5–30 分钟之间', 'INVALID_INPUT')
  }
  const at = nowIso()
  const project = {
    schema: 1,
    name,
    engine,
    mode,
    mode_policy: 'user_only',
    genre,
    core_loop: coreLoop,
    art_tier: artTier,
    target_slice_minutes: Math.round(sliceMinutes),
    unity_project: engine === 'unity' ? 'UnityProject' : '',
    editor_path: '',
    scope_limits: {
      max_mechanics: 3,
      max_p0_in_progress: 1,
      placeholder_art_until_gate: 'G3',
    },
    gates: GATES.map(gate => ({
      id: gate.id,
      name: gate.name,
      status: 'pending',
      evidence: [],
      updated_at: at,
    })),
    created_at: at,
    updated_at: at,
  }
  fs.mkdirSync(harnessDir(ws), { recursive: true })
  writeJsonAtomic(projectFile(ws), project)
  writeJsonAtomic(tasksFile(ws), { next_task: 1, tasks: [] })

  writeIfMissing(path.join(ws, 'docs', 'design', 'GDD.md'), gddTemplate(project))
  writeIfMissing(path.join(ws, 'docs', 'design', 'SCOPE.md'), scopeTemplate(project))
  writeIfMissing(path.join(ws, 'docs', 'design', 'DECISIONS.md'), decisionsTemplate())
  writeIfMissing(path.join(ws, 'docs', 'assets', 'ASSETS.md'), assetsTemplate())
  writeIfMissing(path.join(ws, 'docs', 'qa', 'PLAYTESTS.md'), playtestsTemplate())
  writeIfMissing(path.join(ws, 'docs', 'evidence', 'README.md'), evidenceTemplate())
  upsertAgentsFile(ws, project)
  ensureClaudeAlias(ws)

  return project
}

export function readProject(workspace) {
  const project = readJson(projectFile(workspace))
  if (!project) {
    throw new GameHarnessError('当前 workspace 不是 Game Harness 项目；先调用 game_project_init', 'NOT_FOUND')
  }
  if (project.mode_policy !== 'user_only') {
    throw new GameHarnessError(
      'project.json 的 mode_policy 必须是 user_only（模式切换入口只在用户终端 game-harness mode；工具层不提供代理切换入口，但该文件位于工作区，属于流程约束而非 OS 隔离）',
      'MODE_POLICY_INVALID',
    )
  }
  if (!PROJECT_MODES.includes(project.mode || 'guided')) {
    throw new GameHarnessError(`project.json 的 mode 无效（${project.mode}）；请用 game-harness mode guided|free 修复`, 'MODE_POLICY_INVALID')
  }
  return project
}

export function updateProject(workspace, patch = {}, options = {}) {
  const ws = resolveWorkspace(workspace)
  const canRepairMode = options.actor === 'user' && patch.mode !== undefined
  const project = canRepairMode
    ? (readJson(projectFile(ws)) || (() => { throw new GameHarnessError('当前 workspace 不是 Game Harness 项目；先调用 game_project_init', 'NOT_FOUND') })())
    : readProject(ws)
  if (patch.editor_path !== undefined) project.editor_path = text(patch.editor_path, 'editor_path', { max: 1000 })
  if (patch.unity_project !== undefined) project.unity_project = text(patch.unity_project, 'unity_project', { max: 300 })
  if (patch.core_loop !== undefined) project.core_loop = text(patch.core_loop, 'core_loop', { max: 1000 })
  if (patch.mode !== undefined) {
    const nextMode = oneOf(patch.mode, 'mode', PROJECT_MODES)
    if (nextMode !== project.mode || project.mode_policy !== 'user_only') {
      if (options.actor !== 'user') {
        throw new GameHarnessError(
          '工具不提供代理切换运行模式的入口；请用户在终端通过 `game-harness mode guided|free` 修改（project.json 仍在工作区，属于流程约束而非 OS 权限隔离）',
          'MODE_USER_ONLY',
        )
      }
      project.mode = nextMode
      project.mode_policy = 'user_only'
    }
  }
  project.updated_at = nowIso()
  writeJsonAtomic(projectFile(ws), project)
  upsertAgentsFile(ws, project)
  return project
}

function testEvidenceRequirement(acceptance) {
  const raw = String(acceptance || '')
  if (!/(测试|用例|test|editmode|playmode|edit\s*mode|play\s*mode)/i.test(raw)) return null
  const wantsEditMode = /(editmode|edit\s*mode)/i.test(raw)
  const wantsPlayMode = /(playmode|play\s*mode)/i.test(raw)
  if (wantsEditMode && wantsPlayMode) {
    return { presets: ['unity_editmode_tests', 'unity_playmode_tests'], any: false, label: 'EditMode 与 PlayMode 测试' }
  }
  if (wantsEditMode) return { presets: ['unity_editmode_tests'], any: false, label: 'EditMode 测试' }
  if (wantsPlayMode) return { presets: ['unity_playmode_tests'], any: false, label: 'PlayMode 测试' }
  return { presets: ['unity_editmode_tests', 'unity_playmode_tests'], any: true, label: '测试（EditMode 或 PlayMode）' }
}

function passingTestChecks(checks, preset) {
  return (checks || []).filter(check => {
    const t = check.tests
    return check.preset === preset
      && Boolean(t)
      && t.total > 0
      && t.failed === 0
      && t.skipped === 0
      && t.inconclusive === 0
      && t.passed === t.total
  })
}

function hasRequiredTestEvidence(checks, requirement) {
  if (!requirement) return true
  if (requirement.any) return requirement.presets.some(preset => passingTestChecks(checks, preset).length > 0)
  return requirement.presets.every(preset => passingTestChecks(checks, preset).length > 0)
}

function taskWorkBaseline(task) {
  return task.work_updated_at || task.created_at || task.updated_at || ''
}

function usedJobIdsByOtherTasks(data, taskId) {
  const used = new Map()
  for (const other of data.tasks || []) {
    if (!other || other.id === taskId) continue
    for (const item of other.evidence || []) {
      for (const check of item?.verified?.checks || []) {
        if (check?.job_id) used.set(check.job_id, other.id)
      }
    }
  }
  return used
}

export function setGate(workspace, gateId, status, evidence) {
  const ws = resolveWorkspace(workspace)
  const project = readProject(ws)
  const gate = project.gates.find(item => item.id === gateId)
  if (!gate) throw new GameHarnessError(`未知项目检查点 ${gateId}`, 'INVALID_INPUT')
  const next = oneOf(status, 'status', GATE_STATUSES)
  const note = text(evidence, 'evidence', { max: 2000 })
  const baseline = gate.updated_at || project.created_at || ''
  const verifyOptions = { after: baseline, afterLabel: `项目检查点 ${gateId} 上次更新时间` }
  const verified = note ? verifyEvidence(ws, note, verifyOptions) : null
  const freshChecks = []
  for (const item of gate.evidence || []) {
    if (!item?.text) continue
    try {
      item.verified = verifyEvidence(ws, item.text, verifyOptions)
      freshChecks.push(...item.verified.checks)
    } catch { /* stale or invalid old evidence cannot satisfy the gate */ }
  }
  const hasVerified = Boolean(verified) || freshChecks.length > 0
  if (next === 'passed' && !hasVerified && (project.mode || 'guided') !== 'free') {
    throw new GameHarnessError(
      '将项目检查点设为 passed 需要提供已验证且晚于上次更新时间的 evidence：包含带签名的真实 job id，且 job 状态 passed、exit=0、日志摘要与 EditMode/PlayMode 测试 XML 校验通过',
      'EVIDENCE_REQUIRED',
    )
  }
  gate.status = next
  if (note) gate.evidence.push({ note, at: nowIso(), ...(verified ? { verified } : {}) })
  gate.updated_at = nowIso()
  project.updated_at = gate.updated_at
  writeJsonAtomic(projectFile(ws), project)
  return project
}

function readTasks(workspace) {
  const data = readJson(tasksFile(workspace))
  if (!data) throw new GameHarnessError('任务文件不存在；先调用 game_project_init', 'NOT_FOUND')
  if (!Array.isArray(data.tasks)) data.tasks = []
  if (!Number.isInteger(data.next_task)) data.next_task = data.tasks.length + 1
  return data
}

export function createTask(workspace, input = {}) {
  const ws = resolveWorkspace(workspace)
  readProject(ws)
  const data = readTasks(ws)
  const title = text(input.title, 'title', { required: true, max: 200 })
  const description = text(input.description, 'description', { max: 4000 })
  const acceptance = text(input.acceptance, 'acceptance', { max: 2000 })
  const area = oneOf(input.area ?? 'code', 'area', TASK_AREAS)
  const priority = oneOf(input.priority ?? 'P1', 'priority', PRIORITIES)
  const at = nowIso()
  const task = {
    id: `T${data.next_task}`,
    title,
    description,
    acceptance,
    area,
    priority,
    status: 'todo',
    evidence: [],
    notes: [],
    created_at: at,
    updated_at: at,
  }
  data.next_task += 1
  data.tasks.push(task)
  writeJsonAtomic(tasksFile(ws), data)
  return task
}

export function updateTask(workspace, id, patch = {}) {
  const ws = resolveWorkspace(workspace)
  const project = readProject(ws)
  const strict = (project.mode || 'guided') !== 'free'
  const data = readTasks(ws)
  const task = data.tasks.find(item => item.id === id)
  if (!task) throw new GameHarnessError(`找不到任务 ${id}`, 'NOT_FOUND')

  let workChanged = false
  if (patch.title !== undefined) {
    const nextTitle = text(patch.title, 'title', { required: true, max: 200 })
    if (nextTitle !== task.title) workChanged = true
    task.title = nextTitle
  }
  if (patch.acceptance !== undefined) {
    const nextAcceptance = text(patch.acceptance, 'acceptance', { max: 2000 })
    if (nextAcceptance !== task.acceptance) workChanged = true
    task.acceptance = nextAcceptance
  }
  if (patch.area !== undefined) {
    const nextArea = oneOf(patch.area, 'area', TASK_AREAS)
    if (nextArea !== task.area) workChanged = true
    task.area = nextArea
  }
  if (patch.priority !== undefined) {
    const nextPriority = oneOf(patch.priority, 'priority', PRIORITIES)
    if (nextPriority !== task.priority) workChanged = true
    task.priority = nextPriority
  }
  if (patch.note !== undefined) {
    const note = text(patch.note, 'note', { max: 2000 })
    if (note) task.notes.push({ text: note, at: nowIso() })
  }
  if (patch.status === 'doing' && task.status !== 'doing') workChanged = true
  if (workChanged) task.work_updated_at = nowIso()
  const baseline = taskWorkBaseline(task)
  const verifyOptions = { after: baseline, afterLabel: '任务工作基线时间' }
  const usedByOthers = usedJobIdsByOtherTasks(data, task.id)

  if (patch.evidence !== undefined) {
    const evidence = text(patch.evidence, 'evidence', { max: 2000 })
    if (evidence) {
      const verified = verifyEvidence(ws, evidence, verifyOptions)
      for (const check of verified.checks) {
        if (usedByOthers.has(check.job_id)) {
          throw new GameHarnessError(
            `任务 ${check.job_id} 已被任务 ${usedByOthers.get(check.job_id)} 作为证据使用；同一个 job 不能重复给多个任务当完成证据，请为本任务重新运行验证`,
            'EVIDENCE_JOB_REUSED',
          )
        }
      }
      task.evidence.push({ text: evidence, at: nowIso(), verified })
    }
  }

  if (patch.status !== undefined) {
    const next = oneOf(patch.status, 'status', TASK_STATUSES)
    if (next === 'done') {
      if (task.evidence.length === 0) {
        throw new GameHarnessError(
          '任务标为 done 前必须提供已验证的 evidence：包含带账本签名的真实 job id，且该 job 状态 passed、exit=0、日志摘要一致；验收提到测试时必须提供对应平台（EditMode/PlayMode）且 XML 全部通过的测试 job',
          'EVIDENCE_REQUIRED',
        )
      }
      const freshChecks = []
      let lastError = null
      for (const item of task.evidence) {
        try {
          const verified = verifyEvidence(ws, item.text, verifyOptions)
          for (const check of verified.checks) {
            if (usedByOthers.has(check.job_id)) {
              throw new GameHarnessError(
                `任务 ${check.job_id} 已被任务 ${usedByOthers.get(check.job_id)} 作为证据使用`,
                'EVIDENCE_JOB_REUSED',
              )
            }
          }
          item.verified = verified
          freshChecks.push(...verified.checks)
        } catch (error) {
          lastError = error
        }
      }
      if (freshChecks.length === 0) {
        if (lastError && lastError.code !== 'EVIDENCE_REQUIRED') throw lastError
        throw new GameHarnessError('任务没有仍然有效的证据；请重新运行验证', 'EVIDENCE_REQUIRED')
      }
      const testRequirement = testEvidenceRequirement(task.acceptance)
      if (testRequirement && !hasRequiredTestEvidence(freshChecks, testRequirement)) {
        const wanted = testRequirement.any
          ? 'unity_editmode_tests 或 unity_playmode_tests'
          : testRequirement.presets.join(' 与 ')
        throw new GameHarnessError(
          `任务验收提到${testRequirement.label}，但通过证据里没有 ${wanted} 且本任务 XML 全部通过的测试 job；请先运行${testRequirement.label}并用它作为证据`,
          'EVIDENCE_TESTS_REQUIRED',
        )
      }
    }
    const note = patch.note === undefined ? '' : text(patch.note, 'note', { max: 2000 })
    if (strict && next === 'blocked' && !note) {
      throw new GameHarnessError('任务标为 blocked 时必须在 note 里写清阻塞原因和需要人类做什么', 'NOTE_REQUIRED')
    }
    task.status = next
  }
  if (patch.status === 'doing' && task.priority === 'P0' && strict) {
    const activeP0 = data.tasks.filter(item => item.id !== task.id && item.status === 'doing' && item.priority === 'P0')
    if (activeP0.length >= project.scope_limits.max_p0_in_progress) {
      throw new GameHarnessError(`已有进行中的 P0 任务（${activeP0.map(t => t.id).join(', ')}）；先完成或阻塞它`, 'WIP_LIMIT')
    }
  }
  task.updated_at = nowIso()
  writeJsonAtomic(tasksFile(ws), data)
  return task
}

export function listTasks(workspace, status) {
  const ws = resolveWorkspace(workspace)
  readProject(ws)
  const data = readTasks(ws)
  return status ? data.tasks.filter(item => item.status === status) : data.tasks
}

export function addPlaytest(workspace, input = {}) {
  const ws = resolveWorkspace(workspace)
  readProject(ws)
  const build = text(input.build, 'build', { max: 200 })
  const jobId = text(input.job_id, 'job_id', { max: 100 })
  const worked = text(input.worked, 'worked', { max: 2000 })
  const confusion = text(input.confusion, 'confusion', { max: 2000 })
  const nextAction = text(input.next_action, 'next_action', { max: 1000 })
  if (!worked && !confusion) throw new GameHarnessError('至少记录 worked 或 confusion 之一', 'INVALID_INPUT')
  const bored = text(input.bored, 'bored', { max: 2000 })
  const file = path.join(ws, 'docs', 'qa', 'PLAYTESTS.md')
  fs.mkdirSync(path.dirname(file), { recursive: true })
  if (!fs.existsSync(file)) fs.writeFileSync(file, playtestsTemplate(), 'utf8')
  const stamp = input.date ? text(input.date, 'date', { max: 40 }) : nowIso().slice(0, 10)
  const entry = `
## ${stamp}

- 构建 / 任务：${build || '未记录'} ${jobId ? `· job ${jobId}` : ''}
- 玩得下去的部分：${worked || '未记录'}
- 困惑 / 卡住：${confusion || '未记录'}
- 下一步：${nextAction || '未记录'}
`
  fs.appendFileSync(file, entry, 'utf8')
  // 同步写入结构化记录 .game-harness/playtests.json（不记录评分）。
  const playtest = appendPlaytestRecord(ws, {
    build_label: build,
    minutes: input.minutes,
    stuck: confusion,
    bored,
    wish: nextAction,
    note: worked,
    seq: input.seq,
  })
  return { file, entry, playtest }
}

export function summarizeProject(project, tasks) {
  const lines = []
  lines.push(`项目：${project.name}（${project.engine} · ${project.mode || 'guided'} 模式）`)
  lines.push(`类型：${project.genre || '未指定'}`)
  lines.push(`核心循环：${project.core_loop || '未指定'}`)
  lines.push(`切片目标：${project.target_slice_minutes} 分钟 · 美术：${project.art_tier}`)
  lines.push(`机制上限：${project.scope_limits.max_mechanics} · 同时 P0 上限：${project.scope_limits.max_p0_in_progress}`)
  lines.push(`Unity 工程路径：${project.unity_project || '未设置'} · 编辑器覆盖：${project.editor_path || '未设置'}`)
  lines.push('项目检查点：')
  for (const gate of project.gates) {
    const last = gate.evidence.length ? gate.evidence[gate.evidence.length - 1].note : '无证据'
    lines.push(`- ${gate.id} ${gate.name}: ${gate.status}${gate.evidence.length ? ` （${gate.evidence.length} 条证据；最新：${last}）` : ''}`)
  }
  if (tasks) {
    const counts = { todo: 0, doing: 0, blocked: 0, done: 0 }
    for (const task of tasks) counts[task.status] = (counts[task.status] || 0) + 1
    lines.push(`任务：todo=${counts.todo} doing=${counts.doing} blocked=${counts.blocked} done=${counts.done}`)
    const active = tasks.filter(task => task.status === 'doing' || task.priority === 'P0')
    if (active.length) {
      lines.push('重点任务：')
      for (const task of active.slice(0, 10)) {
        lines.push(`- ${task.id} [${task.priority}/${task.status}] ${task.title}${task.acceptance ? ` · 验收：${task.acceptance}` : ''}`)
      }
    }
  }
  return lines.join('\n')
}
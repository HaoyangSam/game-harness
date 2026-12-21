/**
 * dsh-game-harness — an execution-loop harness for AI-driven Unity game development.
 * Registers local project/task/gate/engine/job tools and a runtime workflow skill.
 */
import {
  GameHarnessError,
  GATES,
  TASK_STATUSES,
  TASK_AREAS,
  PRIORITIES,
  GATE_STATUSES,
  resolveWorkspace,
  initProject,
  readProject,
  updateProject,
  setGate,
  createTask,
  updateTask,
  listTasks,
  addPlaytest,
  summarizeProject,
} from './lib/harness.mjs'
import { PRESETS, detectEngines, formatEngineStatus, buildPresetCommand, unityProjectPath } from './lib/engines.mjs'
import { startJob, readJob, readJobLog, formatJob } from './lib/jobs.mjs'

export const name = 'game-harness'
export const inject = ['tools']

const WORKSPACE_PROP = {
  type: 'string',
  description: '项目绝对路径；省略时优先使用 DSH 会话的工作目录（session.header.cwd）。',
}

const TEXT_OUTPUT = {
  schema: {
    type: 'object',
    additionalProperties: false,
    properties: { text: { type: 'string' } },
    required: ['text'],
  },
  render(_args, value) {
    return [{ type: 'text', text: value.text }]
  },
}

function textResult(text) {
  return { text }
}

function errorText(error) {
  if (error instanceof GameHarnessError) return `Game Harness error [${error.code}]: ${error.message}`
  return `Game Harness error: ${error?.message || String(error)}`
}

function wrap(fn) {
  return async (args, exec) => {
    try {
      const raw = args && typeof args === 'object' ? args : {}
      const input = raw.workspace && String(raw.workspace).trim()
        ? raw
        : { ...raw, workspace: defaultWorkspace(raw, exec) }
      return textResult(await fn(input, exec))
    } catch (error) {
      return textResult(errorText(error))
    }
  }
}

function defaultWorkspace(args, exec) {
  const cwd = exec?.agent?.session?.header?.cwd
  return typeof cwd === 'string' && cwd.trim() ? cwd : process.cwd()
}

function formatTask(task) {
  const lines = [`${task.id} [${task.priority}/${task.status}] (${task.area}) ${task.title}`]
  if (task.description) lines.push(`  描述: ${task.description}`)
  if (task.acceptance) lines.push(`  验收: ${task.acceptance}`)
  if (task.evidence.length) lines.push(`  证据: ${task.evidence.map(e => e.text).join(' | ')}`)
  if (task.notes.length) lines.push(`  备注: ${task.notes.map(n => n.text).join(' | ')}`)
  return lines.join('\n')
}

function taskSummary(task) {
  return `${task.id} · ${task.priority}/${task.status} · ${task.title}`
}

const SKILL_CONTENT = `# Game Harness：用可验证闭环开发 Unity 游戏

当用户要求开发、修改、测试或规划游戏项目时使用本技能。核心原则：**先读状态，一次只做一个 P0 任务，没有 job 证据不算完成。**

## 工作流

1. **读取状态**：调用 \`game_project_get\`。
   - 若返回 NOT_FOUND：先和用户确认游戏名、类型、核心循环，再调用 \`game_project_init\`。
   - 读取返回的阶段门；G0 未通过时，下一步是环境检查，不是写玩法代码。
2. **检查环境（G0）**：调用 \`game_engine_status\`。
   - 没有找到 Unity 编辑器：明确告诉用户需要安装 Unity Hub + Unity LTS（Windows Build Support / Mono），不要假装能编译，也不要继续写依赖运行验证的代码。
   - 找到编辑器后，后续编译/测试都通过 \`game_preset_run\` 启动后台任务。
3. **任务化**：每个可交付改动先建任务（\`game_task_create\`），写清 acceptance（可观察的验收标准）。一次只把一个 P0 设为 doing；已有 doing 的 P0 时不要开新 P0。
4. **实现**：只改与当前任务相关的文件。G3 通过前只使用占位美术（几何体、纯色、程序化、UI 卡片），不要做正式美术、过场、配音。
5. **验证**：代码改动后必须调用：
   - \`game_preset_run\`（\`unity_compile\` 或 \`unity_editmode_tests\`）；
   - \`game_job_status\` 查真实状态；
   - \`game_job_log\` 读日志尾部，确认没有编译错误/测试失败。
   - 若任务仍在 running，先等待或告知用户正在运行；不要把 running 当通过。
6. **回写证据**：把 job id + 关键日志结论写入 \`game_task_update\` 的 evidence，然后才能设为 done。失败就修，修不了改 blocked 并写清需要人类做什么。
7. **阶段门**：只有满足证据才 \`game_gate_set\`：
   - G0：\`game_engine_status\` 找到可用 Unity 编辑器；
   - G1：\`docs/design/GDD.md\` 写完，机制不超过 3 个；
   - G2：核心循环可运行，编译与测试 job 通过；
   - G3：10–15 分钟可玩，\`game_playtest_add\` 至少 5 次记录；
   - G4：数据驱动内容扩展且测试仍通过。
8. **试玩**：让用户试玩后，用 \`game_playtest_add\` 记录 fun_score、worked、confusion、next_action。

## 纪律

- 不把“代码写完了”当“完成”；完成 = 编译/测试通过 + 证据回写。
- 不改用户未要求改的范围；不新增第二个核心循环。
- 不复制参考游戏的代码、素材、内部命名；REA 只用于有权分析的参考游戏，且只产出行为规格/验收用例。
- 不伪造 job、日志或测试结果；工具报错时如实转述并给出下一步。
- 需要用户安装软件、登录账号、下载大型资源时，停下来说明操作步骤，等用户确认。`

export const skill = {
  name: 'game-harness',
  description: '用可验证闭环开发 Unity 游戏：项目/范围卡、任务板、阶段门、引擎探测、后台编译/测试任务与试玩记录。',
  whenToUse: '用户要求在 game-harness 项目里初始化、规划、实现、验证或继续开发 Unity 游戏时使用。',
  content: SKILL_CONTENT,
  source: 'bundled',
  provider: 'game-harness',
  invocation: { modelInvocable: true, userInvocable: true },
}

export const tools = [
  {
    name: 'game_project_init',
    host: 'independent',
    description: '初始化一个 Game Harness 游戏项目：写入 .game-harness/project.json、GDD/范围卡/决策记录/素材台账/试玩记录、以及 AGENTS.md 规则。只会创建缺失文件，不覆盖用户已有文档。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        name: { type: 'string', description: '游戏项目名称。' },
        engine: { type: 'string', enum: ['unity', 'unreal'], description: '引擎，默认 unity。' },
        genre: { type: 'string', description: '类型，例如“格子肉鸽 / 卡牌构筑 / 小型经营模拟”。' },
        core_loop: { type: 'string', description: '一句话核心循环：玩家反复做什么决策、获得什么反馈。' },
        art_tier: { type: 'string', description: '美术层级，默认 placeholder-only。' },
        target_slice_minutes: { type: 'number', description: '垂直切片目标时长（5–30 分钟），默认 12。' },
      },
      required: ['name'],
    },
    output: TEXT_OUTPUT,
    execute: wrap(async (args) => {
      const project = initProject(args.workspace, args)
      const tasks = listTasks(args.workspace)
      return `已初始化 Game Harness 项目。\n${summarizeProject(project, tasks)}\n\n下一步：调用 game_engine_status 检查引擎，或 game_task_create 创建第一个任务。\n初始化文件：.game-harness/project.json、docs/design/GDD.md、docs/design/SCOPE.md、docs/design/DECISIONS.md、docs/qa/PLAYTESTS.md、docs/assets/ASSETS.md、AGENTS.md`
    }),
  },
  {
    name: 'game_project_get',
    host: 'independent',
    description: '读取当前游戏项目状态：范围卡、阶段门、任务计数与重点任务。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: { workspace: WORKSPACE_PROP },
    },
    output: TEXT_OUTPUT,
    execute: wrap(async (args) => {
      const project = readProject(args.workspace)
      const tasks = listTasks(args.workspace)
      return summarizeProject(project, tasks)
    }),
  },
  {
    name: 'game_project_update',
    host: 'independent',
    description: '更新项目配置：Unity 编辑器路径、Unity 工程相对路径、核心循环描述。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        editor_path: { type: 'string', description: 'Unity.exe 的绝对路径；留空字符串清除。' },
        unity_project: { type: 'string', description: 'Unity 工程目录（相对 workspace），默认 UnityProject。' },
        core_loop: { type: 'string', description: '更新核心循环描述。' },
      },
    },
    output: TEXT_OUTPUT,
    execute: wrap(async (args) => {
      const project = updateProject(args.workspace, args)
      return summarizeProject(project, listTasks(args.workspace))
    }),
  },
  {
    name: 'game_engine_status',
    host: 'independent',
    description: '探测本机已安装的 Unity / Unreal 编辑器与 Unity Hub，并显示当前项目将使用的编辑器路径。不会启动引擎。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: { workspace: WORKSPACE_PROP },
    },
    output: TEXT_OUTPUT,
    execute: wrap(async (args) => {
      let project = null
      try { project = readProject(args.workspace) } catch { /* engine probe also works outside a project */ }
      const detection = detectEngines({ projectEditorPath: project?.editor_path || '' })
      const lines = [formatEngineStatus(detection)]
      if (project) {
        lines.push(`项目引擎：${project.engine}`)
        lines.push(`Unity 工程目录：${unityProjectPath(project, resolveWorkspace(args.workspace))}`)
      }
      return lines.join('\n')
    }),
  },
  {
    name: 'game_task_create',
    host: 'independent',
    description: '创建一个带验收标准的开发任务。一次只把一个 P0 设为 doing。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        title: { type: 'string', description: '任务标题。' },
        description: { type: 'string', description: '任务说明（改哪里、为什么）。' },
        acceptance: { type: 'string', description: '可观察的验收标准（测试断言/行为/日志）。' },
        area: { type: 'string', enum: TASK_AREAS, description: '任务领域，默认 code。' },
        priority: { type: 'string', enum: PRIORITIES, description: '优先级，默认 P1。' },
      },
      required: ['title'],
    },
    output: TEXT_OUTPUT,
    execute: wrap(async (args) => {
      const task = createTask(args.workspace, args)
      return `已创建任务。\n${formatTask(task)}`
    }),
  },
  {
    name: 'game_task_update',
    host: 'independent',
    description: '更新任务状态/验收/备注/证据。标为 done 前必须已有 evidence（例如 job id + 测试结论）；标为 blocked 时必须写 note。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        id: { type: 'string', description: '任务 ID，例如 T1。' },
        status: { type: 'string', enum: TASK_STATUSES, description: '任务状态。' },
        title: { type: 'string' },
        acceptance: { type: 'string' },
        area: { type: 'string', enum: TASK_AREAS },
        priority: { type: 'string', enum: PRIORITIES },
        note: { type: 'string', description: '追加备注；blocked 时必填。' },
        evidence: { type: 'string', description: '追加证据，例如 "job-xxx passed；EditMode 6/6 passed"。' },
      },
      required: ['id'],
    },
    output: TEXT_OUTPUT,
    execute: wrap(async (args) => {
      const task = updateTask(args.workspace, args.id, args)
      return `任务已更新。\n${formatTask(task)}`
    }),
  },
  {
    name: 'game_task_list',
    host: 'independent',
    description: '列出项目任务，可按状态过滤。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        status: { type: 'string', enum: TASK_STATUSES, description: '可选状态过滤。' },
      },
    },
    output: TEXT_OUTPUT,
    execute: wrap(async (args) => {
      const tasks = listTasks(args.workspace, args.status)
      if (tasks.length === 0) return args.status ? `没有 ${args.status} 状态的任务。` : '当前没有任务。'
      return tasks.map(formatTask).join('\n\n')
    }),
  },
  {
    name: 'game_gate_set',
    host: 'independent',
    description: '更新阶段门状态（G0–G5）。设为 passed 时必须在 evidence 里写清证据（日志/测试/试玩记录）。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        id: { type: 'string', enum: GATES.map(g => g.id), description: '阶段门 ID，例如 G0。' },
        status: { type: 'string', enum: GATE_STATUSES, description: '阶段门状态。' },
        evidence: { type: 'string', description: '证据说明；passed 时必填。' },
      },
      required: ['id', 'status'],
    },
    output: TEXT_OUTPUT,
    execute: wrap(async (args) => {
      const project = setGate(args.workspace, args.id, args.status, args.evidence)
      return summarizeProject(project, listTasks(args.workspace))
    }),
  },
  {
    name: 'game_preset_run',
    host: 'independent',
    description: '启动一个受控的引擎后台任务预设：unity_compile（批处理编译检查）、unity_editmode_tests（EditMode 测试）、unity_open（打开编辑器）。返回 job id 后必须用 game_job_status / game_job_log 查看真实结果。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        preset: { type: 'string', enum: PRESETS, description: '要运行的预设。' },
      },
      required: ['preset'],
    },
    output: TEXT_OUTPUT,
    execute: wrap(async (args) => {
      const project = readProject(args.workspace)
      const spec = buildPresetCommand(project, resolveWorkspace(args.workspace), args.preset)
      const job = startJob(args.workspace, spec)
      return `${formatJob(job)}\n\n任务已在后台启动。稍后调用 game_job_status（必要时 game_job_log）读取真实结果。`
    }),
  },
  {
    name: 'game_job_status',
    host: 'independent',
    description: '读取一个后台任务的状态、退出码与关键信息。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        id: { type: 'string', description: 'job id。' },
      },
      required: ['id'],
    },
    output: TEXT_OUTPUT,
    execute: wrap(async (args) => formatJob(readJob(args.workspace, args.id))),
  },
  {
    name: 'game_job_log',
    host: 'independent',
    description: '读取一个后台任务日志的尾部内容。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        id: { type: 'string', description: 'job id。' },
        tail: { type: 'integer', description: '读取最后多少行，默认 80，最大 500。' },
      },
      required: ['id'],
    },
    output: TEXT_OUTPUT,
    execute: wrap(async (args) => {
      const job = readJob(args.workspace, args.id)
      const log = readJobLog(args.workspace, args.id, args.tail ?? 80)
      return `${formatJob(job)}\n\n--- log tail ---\n${log || '（日志为空）'}`
    }),
  },
  {
    name: 'game_playtest_add',
    host: 'independent',
    description: '追加一条试玩记录到 docs/qa/PLAYTESTS.md（G3 需要至少 5 条）。',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        workspace: WORKSPACE_PROP,
        fun_score: { type: 'integer', description: '好玩程度 1–5。' },
        build: { type: 'string', description: '构建/版本标识。' },
        job_id: { type: 'string', description: '相关 job id（可选）。' },
        worked: { type: 'string', description: '玩得下去的部分。' },
        confusion: { type: 'string', description: '困惑/卡住的地方。' },
        next_action: { type: 'string', description: '下一步修改动作。' },
        date: { type: 'string', description: '日期 YYYY-MM-DD，默认今天。' },
      },
      required: ['fun_score'],
    },
    output: TEXT_OUTPUT,
    execute: wrap(async (args) => {
      const result = addPlaytest(args.workspace, args)
      return `已记录试玩（fun ${result.fun_score}/5）。\n文件：${result.file}${result.entry}`
    }),
  },
]

export function apply(ctx) {
  if (!ctx || !ctx.tools || typeof ctx.tools.register !== 'function') {
    throw new Error('game-harness requires the DSH tools service')
  }
  for (const tool of tools) ctx.tools.register(tool)

  const registerSkill = (host) => {
    if (host?.skills && typeof host.skills.register === 'function') host.skills.register(skill)
  }
  if (typeof ctx.inject === 'function') {
    try {
      ctx.inject(['skills'], registerSkill)
    } catch {
      // Skill registration is optional; tools still work without it.
    }
  }
}
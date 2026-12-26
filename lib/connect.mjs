/**
 * 通用 Agent 接入信息（不绑定任何 AI 客户端，不调用任何 AI 命令）：
 *   - MCP 客户端：通用 mcpServers 片段 + 开场提示；
 *   - 只会跑命令的 Agent：启动提示词 + 填好绝对路径的命令序列；
 *   - Studio 交接指令：game_round_brief 文本 + 一句先调工具再动手。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { GameHarnessError, resolveWorkspace, readProject } from './harness.mjs'
import { mcpEntry, loadManifest, REPO_ROOT } from './setup.mjs'
import { buildRoundBrief, formatRoundBrief } from './round.mjs'

export const KICKOFF_LEAD = '先调 game_round_brief / game_project_get 再动手。'

function quoteCliArg(value) {
  const text = String(value)
  return `"${text.replace(/"/g, '\\"')}"`
}

/** 校验 workspace 是已有 Game Harness 项目；非法路径给出清晰错误。 */
export function resolveConnectWorkspace(workspace) {
  const ws = resolveWorkspace(workspace)
  if (!fs.existsSync(ws)) {
    throw new GameHarnessError(`workspace 目录不存在：${ws}`, 'NOT_FOUND')
  }
  if (!fs.existsSync(path.join(ws, '.game-harness', 'project.json'))) {
    throw new GameHarnessError(`当前 workspace 不是 Game Harness 项目（缺少 .game-harness/project.json）：${ws}；请先运行 game-harness init --name <游戏名>，或打开已有项目`, 'NOT_FOUND')
  }
  readProject(ws)
  return ws
}

/** 组装通用接入信息；--json 输出结构 = { mcp, prompt, cli_prompt, cli_steps, workspace }。 */
export function buildConnectInfo(workspace, options = {}) {
  const ws = resolveConnectWorkspace(workspace)
  const repoRoot = path.resolve(options.repoRoot || REPO_ROOT)
  const manifest = options.manifest || loadManifest(repoRoot)
  const repoBin = path.join(repoRoot, ...String(manifest.harness?.cli || 'bin/game-harness.mjs').replace(/\\/g, '/').split('/'))
  const serverName = manifest.mcp?.server_name || 'game-harness'
  const entry = mcpEntry(repoRoot, manifest, ws)
  const quickstart = path.join(repoRoot, 'docs', 'agent-quickstart.md')
  const agentsFile = path.join(ws, 'AGENTS.md')
  const qBin = quoteCliArg(repoBin)
  const qWs = quoteCliArg(ws)
  const prompt = [
    `请在 ${ws} 开发这个游戏项目。`,
    '先调用 game_project_get 和 game_round_brief 读取项目状态与开工输入，遵循项目根目录 AGENTS.md；',
    '所有通过和完成声明必须引用真实 job 证据，不评价游戏。',
  ].join('')
  const cliPrompt = [
    `请先阅读 ${quickstart} 和 ${agentsFile}，然后只在项目目录 ${ws} 内通过命令行完成本次修改。`,
    '你不需要 MCP 或 Studio：在项目目录运行 Game Harness CLI 读取 brief、修改、运行编译/测试/诊断并记录版本；',
    '通过声明必须引用真实 job 证据，不评价游戏。',
  ].join('')
  const cliSteps = [
    `node ${qBin} doctor --workspace ${qWs}`,
    `node ${qBin} round brief --workspace ${qWs}`,
    `node ${qBin} tool game_project_get --workspace ${qWs}`,
    `node ${qBin} preset unity_compile --workspace ${qWs}`,
    `node ${qBin} wait <jobId> --workspace ${qWs}`,
    `node ${qBin} diagnose <jobId> --workspace ${qWs}`,
    `node ${qBin} version add --workspace ${qWs} --title "<版本标题>" --summary "<面向玩家的变更>"`,
  ]
  return {
    mcp: { server_name: serverName, entry },
    prompt,
    cli_prompt: cliPrompt,
    cli_steps: cliSteps,
    workspace: ws,
  }
}

/** 纯文本输出（给人和 Agent 直接阅读）。 */
export function formatConnectInfo(info) {
  const snippet = JSON.stringify({ mcpServers: { [info.mcp.server_name]: info.mcp.entry } }, null, 2)
  return [
    'Game Harness 通用接入信息',
    `工作区：${info.workspace}`,
    '',
    '一、支持 MCP 的客户端（如 Claude Code、Cursor、Codex；其它客户端手动粘贴）',
    '把下面的片段合并进客户端的 MCP 配置：',
    snippet,
    '',
    '开场提示（复制给 Agent）：',
    info.prompt,
    '',
    '二、只会跑命令的 Agent（如豆包工作、WorkBuddy）',
    '启动提示词（复制给 Agent）：',
    info.cli_prompt,
    '',
    '命令序列（仓库与项目均为绝对路径，可直接在项目目录运行）：',
    ...info.cli_steps.map(step => `  ${step}`),
    '',
  ].join('\n')
}

/** Studio「交接指令」：game_round_brief 文本 + 一句先调工具再动手。 */
export function buildKickoffInstruction(workspace) {
  const ws = resolveWorkspace(workspace)
  return `${KICKOFF_LEAD}\n\n${formatRoundBrief(buildRoundBrief(ws))}`
}
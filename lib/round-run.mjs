/**
 * 开工指令文本生成：
 *   - 只负责生成给外部 Agent 的交接 prompt 文本（按工作区模板选择内容操作入口）；
 *   - 不调用任何 AI 命令，不读写 Studio 的任何代理命令配置，也不保存或执行 AI 回合；
 *   - 外部 Agent 可通过 MCP 或 CLI 读取项目并执行。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveWorkspace, readProject } from './harness.mjs'
import { unityProjectPath } from './engines.mjs'

const REPO_BIN = fileURLToPath(new URL('../bin/game-harness.mjs', import.meta.url))

function quoteArg(value) {
  const text = String(value)
  if (/^[A-Za-z0-9_./:\\-]+$/.test(text) && !/\s/.test(text)) return text
  return `"${text.replace(/"/g, '\\"')}"`
}

/** 生成给外部 Agent 的开工指令文本（按工作区模板选择内容操作入口）。 */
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
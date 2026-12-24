/**
 * 开工输入包（round brief）：
 *   - 未处理的 Studio inbox 条目；
 *   - 当前版本号与摘要；
 *   - 最新试玩反馈文字；
 *   - stale 状态与可直接粘贴给 AI 的指令。
 * buildRoundBrief 复用 buildStudioState 的只读汇总，保证 Studio 与 AI 看到同一份事实。
 */
import { resolveWorkspace, readProject } from './harness.mjs'
import { buildStudioState } from './studio.mjs'
import { listPendingInbox, roundInstruction } from './inbox.mjs'
import { listPlaytests } from './playtests.mjs'

export function buildRoundBrief(workspace) {
  const ws = resolveWorkspace(workspace)
  const project = readProject(ws)
  const state = buildStudioState(ws, null)
  const pending = listPendingInbox(ws).map(entry => ({ id: entry.id, at: entry.at, kind: entry.kind, text: entry.text }))
  const playtests = listPlaytests(ws)
  const latest = playtests.length ? playtests[playtests.length - 1] : null
  const latestPlaytest = latest
    ? {
        id: latest.id,
        seq: latest.seq,
        created_at: latest.created_at,
        build_label: latest.build_label || '',
        minutes: latest.minutes,
        stuck: latest.stuck || '',
        bored: latest.bored || '',
        wish: latest.wish || '',
        note: latest.note || '',
      }
    : null
  const version = state.version
    ? {
        number: state.version.seq,
        seq: state.version.seq,
        title: state.version.title,
        summary: state.version.summary,
        created_at: state.version.created_at,
        snapshot_id: state.version.snapshot_id || null,
      }
    : null
  return {
    schema: 1,
    generated_at: new Date().toISOString(),
    workspace: ws,
    template: state.template || null,
    game: { name: project.name || '我的游戏', genre: project.genre || '', core_loop: project.core_loop || '' },
    version,
    version_number: state.version_number || 0,
    inbox: { pending_count: pending.length, pending },
    latest_playtest: latestPlaytest,
    stale: state.stale,
    instruction: roundInstruction(ws),
  }
}

function playtestLines(pt) {
  if (!pt) return ['还没有试玩记录。']
  const meta = [`${pt.id} · 第 ${pt.seq} 版${pt.build_label ? `（${pt.build_label}）` : ''}`]
  if (pt.minutes !== null && pt.minutes !== undefined) meta.push(`${pt.minutes} 分钟`)
  const lines = [meta.join(' · ')]
  lines.push(`卡住：${pt.stuck || '（没写）'}`)
  lines.push(`无聊/太难：${pt.bored || '（没写）'}`)
  lines.push(`最想改的一件事：${pt.wish || '（没写）'}`)
  if (pt.note) lines.push(`备注：${pt.note}`)
  return lines
}

export function formatRoundBrief(brief) {
  const lines = []
  lines.push(`【开工输入 · round brief】工作区：${brief.workspace}`)
  lines.push(`游戏：${brief.game.name}${brief.game.genre ? ` · ${brief.game.genre}` : ''}`)
  if (brief.version) {
    lines.push(`当前版本：第 ${brief.version.seq} 版「${brief.version.title}」（${String(brief.version.created_at || '').replace('T', ' ').slice(0, 19)}）`)
    for (const line of brief.version.summary) lines.push(`  · ${line}`)
  } else {
    lines.push('当前版本：尚无版本摘要（收尾必须调用 game_version_add 写第 1 版）。')
  }
  lines.push('')
  lines.push(`未处理的收件箱（${brief.inbox.pending_count} 条）：`)
  if (!brief.inbox.pending.length) lines.push('  （没有未处理的话）')
  for (const item of brief.inbox.pending) {
    lines.push(`  · [${item.id} · ${item.kind === 'fix' ? '请修问题' : '说一句话'} · ${String(item.at || '').replace('T', ' ').slice(0, 19)}] ${item.text}`)
  }
  lines.push('')
  lines.push('最新试玩反馈：')
  for (const line of playtestLines(brief.latest_playtest)) lines.push(`  ${line}`)
  lines.push('')
  lines.push(`过期状态：打包${brief.stale.build ? '过期' : '正常'} · 测试${brief.stale.tests ? '过期/还没跑' : '正常'} · 截图${brief.stale.shots ? '过期/还没截' : '正常'}`)
  lines.push('')
  lines.push('收尾要求：')
  lines.push('  1) 按未处理的话与最新反馈做实际修改并跑验证；')
  lines.push('  2) 必须调用 game_version_add 写 1–3 条面向玩家的变更摘要（自动保存快照）；')
  lines.push('  3) 处理完的收件箱用 game_inbox_done（或 CLI round done <id...>）标为 done，只追加标记，不删原始记录。')
  lines.push('')
  lines.push('可直接粘贴给 AI 的指令：')
  lines.push(brief.instruction)
  return lines.join('\n')
}
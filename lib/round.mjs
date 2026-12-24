/**
 * 一轮开工输入包（v4 round brief）：
 *   - 未处理的 Studio inbox 条目；
 *   - 当前版本号与摘要；
 *   - 最新试玩四问；
 *   - 机器人试跑结果（含 pass / fresh）；
 *   - stale 状态与直接粘贴给 AI 的指令。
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
        fun: latest.fun,
        minutes: latest.minutes,
        stuck: latest.stuck || '',
        bored: latest.bored || '',
        wish: latest.wish || '',
        note: latest.note || '',
      }
    : null
  let sim = null
  if (state.sim && state.sim.result) {
    const result = state.sim.result
    sim = {
      pass: state.sim.pass === true,
      fresh: state.sim.fresh === true,
      summary: state.sim.summary,
      template: result.template || 'survivor',
      created_at: result.created_at,
      content_hash: result.content_hash,
      source_hash: result.source_hash,
      results_hash: result.results_hash,
      duration_seconds: result.duration_seconds,
      ...(result.template === 'tower' ? { max_seconds: result.max_seconds } : {}),
      seeds: result.seeds,
      bots: result.bots,
      wave_survival: result.wave_survival,
      verdict: result.verdict,
    }
  }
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
    sim,
    stale: state.stale,
    instruction: roundInstruction(ws),
  }
}

function playtestLines(pt) {
  if (!pt) return ['还没有试玩记录。']
  const lines = [`${pt.id} · 第 ${pt.seq} 版${pt.build_label ? `（${pt.build_label}）` : ''} · 好玩 ${pt.fun}/5${pt.minutes !== null && pt.minutes !== undefined ? ` · 玩了 ${pt.minutes} 分钟` : ''}`]
  lines.push(`1) 好玩吗：${pt.fun}/5`)
  lines.push(`2) 哪里卡住了：${pt.stuck || '（没写）'}`)
  lines.push(`3) 哪里无聊/太难：${pt.bored || '（没写）'}`)
  lines.push(`4) 最想改的一件事：${pt.wish || '（没写）'}`)
  if (pt.note) lines.push(`备注：${pt.note}`)
  return lines
}

export function formatRoundBrief(brief) {
  const lines = []
  lines.push(`【本轮开工输入 · round brief】工作区：${brief.workspace}`)
  lines.push(`游戏：${brief.game.name}${brief.game.genre ? ` · ${brief.game.genre}` : ''}`)
  if (brief.version) {
    lines.push(`当前版本：第 ${brief.version.seq} 版「${brief.version.title}」（${String(brief.version.created_at || '').replace('T', ' ').slice(0, 19)}）`)
    for (const line of brief.version.summary) lines.push(`  · ${line}`)
  } else {
    lines.push('当前版本：还没有版本摘要（收尾必须调用 game_version_add 写第 1 版）。')
  }
  lines.push('')
  lines.push(`未处理的收件箱（${brief.inbox.pending_count} 条）：`)
  if (!brief.inbox.pending.length) lines.push('  （没有未处理的话）')
  for (const item of brief.inbox.pending) {
    lines.push(`  · [${item.id} · ${item.kind === 'fix' ? '请修问题' : '说一句话'} · ${String(item.at || '').replace('T', ' ').slice(0, 19)}] ${item.text}`)
  }
  lines.push('')
  lines.push('最新试玩四问：')
  for (const line of playtestLines(brief.latest_playtest)) lines.push(`  ${line}`)
  lines.push('')
  lines.push('机器人试跑：')
  if (!brief.sim) {
    lines.push('  还没有机器人试跑结果。')
  } else {
    const summaryLines = String(brief.sim.summary || '').split('\n')
    const simCmd = brief.template === 'tower' || brief.sim.template === 'tower' ? 'tower-sim' : 'survivor-sim'
    if (!summaryLines[0] || !summaryLines[0].startsWith('机器人试跑：')) lines.push(`  机器人试跑：${brief.sim.pass ? '达标' : '不达标'} · ${brief.sim.fresh ? '对应当前内容' : `已过期（内容或代码改过了，需要重跑 ${simCmd}）`}`)
    const staleText = '已过期（内容或代码改过了，需要重跑）'
    const staleWithCmd = `已过期（内容或代码改过了，需要重跑 ${simCmd}）`
    for (const line of summaryLines) {
      const clean = (line.startsWith('机器人试跑：') ? line.slice('机器人试跑：'.length) : line).replace(staleText, staleWithCmd)
      lines.push(`  ${clean}`)
    }
    for (const rule of (brief.sim.verdict && brief.sim.verdict.failed_rules) || []) lines.push(`  没过的门槛：${rule}`)
  }
  lines.push('')
  lines.push(`过期状态：打包${brief.stale.build ? '过期' : '正常'} · 测试${brief.stale.tests ? '过期/还没跑' : '正常'} · 截图${brief.stale.shots ? '过期/还没截' : '正常'}`)
  lines.push('')
  lines.push('这一轮收尾要求：')
  lines.push('  1) 按未处理的话/最新试玩/机器人结果做实际修改并跑真实验证；')
  lines.push('  2) 必须调用 game_version_add 写 1–3 条玩家能感觉到的人话摘要；')
  lines.push('  3) 处理完的收件箱用 game_inbox_done（或 CLI round done <id...>）标为 done，只追加标记，不删原始记录。')
  lines.push('')
  lines.push('可直接粘贴给 AI 的指令：')
  lines.push(brief.instruction)
  return lines.join('\n')
}


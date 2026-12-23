/**
 * 无头机器人全流程模拟（第 8 步）的 Node 侧入口：
 *   - C# 规则层测试 SurvivorBotSimTests.cs 在 EditMode 里按固定种子 + 60fps 跑完一局，写 .game-harness/sim/latest.json；
 *   - 这里负责触发只跑机器人分类的 Unity 测试、读结果、格式化成一句人话。
 */
import fs from 'node:fs'
import path from 'node:path'
import { GameHarnessError, resolveWorkspace, readProject, harnessDir } from './harness.mjs'
import { detectEngines, unityProjectPath, buildPresetCommand } from './engines.mjs'
import { startJob, waitForJob } from './jobs.mjs'

export const SIM_RESULT_REL = '.game-harness/sim/latest.json'
export const SIM_CATEGORY = 'SurvivorBotSim'

export function simResultFile(workspace) {
  return path.join(harnessDir(resolveWorkspace(workspace)), 'sim', 'latest.json')
}

export function readSimResult(workspace) {
  const file = simResultFile(workspace)
  if (!fs.existsSync(file)) return null
  let data
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')) } catch (error) {
    throw new GameHarnessError(`机器人试跑结果文件损坏：${file}（${error.message}）`, 'SIM_RESULT_CORRUPT')
  }
  if (!data || typeof data !== 'object' || data.schema !== 1) {
    throw new GameHarnessError(`机器人试跑结果格式不认识：${file}`, 'SIM_RESULT_INVALID')
  }
  return data
}

export function formatSimResult(sim, workspace) {
  if (!sim) return '还没有机器人试跑结果。运行 game-harness survivor-sim --workspace <dir> 跑一局。'
  const outcome = sim.victory ? '胜利' : (sim.defeat ? '失败' : (sim.timed_out ? '超时' : '未结束'))
  const lines = []
  lines.push(`机器人试跑：${outcome} · 用时 ${Number(sim.time_seconds || 0).toFixed(1)} 秒（一局 ${Number(sim.duration_seconds || 0).toFixed(0)} 秒）`)
  lines.push(`击杀 ${sim.kills} · 等级 ${sim.level} · 血量 ${Math.round(Number(sim.hp) || 0)}/${Math.round(Number(sim.max_hp) || 0)} · 受伤 ${Math.round(Number(sim.damage_taken) || 0)} · 刷出 ${sim.spawned} 只`)
  lines.push(`武器 ${(sim.weapons || []).length} 把（${(sim.weapons || []).join(', ') || '无'}） · 升级 ${(sim.upgrades || []).length} 次${(sim.upgrades || []).length ? `（${sim.upgrades.join(', ')}）` : ''}`)
  lines.push(`随机种子 ${sim.seed} · 每步 ${Number(sim.dt || 0).toFixed(4)} 秒（共 ${sim.ticks} 步） · 结果文件 ${SIM_RESULT_REL}`)
  return lines.join('\n')
}

/** 只跑 [Category("SurvivorBotSim")] 的 EditMode 测试；结果必须新鲜写出 latest.json。 */
export async function runSimulation(workspace, options = {}) {
  const ws = resolveWorkspace(workspace)
  const project = readProject(ws)
  const unityProject = unityProjectPath(project, ws)
  const contentFile = path.join(unityProject, 'Assets', 'Game', 'Resources', 'survivor-content.json')
  if (!fs.existsSync(contentFile)) {
    throw new GameHarnessError('这个工程里没有 survivor-content.json：机器人试跑目前只支持割草幸存者底板（survivor）。', 'SIM_UNSUPPORTED_TEMPLATE')
  }
  const detection = detectEngines({ projectEditorPath: project.editor_path })
  if (!detection.unity || !detection.unity.selected) {
    throw new GameHarnessError('没找到 Unity 编辑器，跑不了机器人试跑。请先安装 Unity（推荐 6000.7.1f1），或先用 game-harness doctor 检查环境。', 'EDITOR_NOT_FOUND')
  }
  if (options.deps && typeof options.deps.run === 'function') {
    const injected = await options.deps.run(ws, { contentFile })
    if (!injected || injected.ok !== true) throw new GameHarnessError((injected && injected.detail) || '机器人试跑没成功', 'SIM_FAILED')
    const sim = injected.sim || readSimResult(ws)
    if (!sim) throw new GameHarnessError('机器人试跑结束但没有读到结果文件。', 'SIM_NO_RESULT')
    return { ok: true, job_id: injected.job_id || null, sim, text: formatSimResult(sim, ws) }
  }
  const base = buildPresetCommand(project, ws, 'unity_editmode_tests')
  const outFile = simResultFile(ws)
  try { if (fs.existsSync(outFile)) fs.rmSync(outFile, { force: true }) } catch { /* ignore */ }
  const timeoutMs = options.timeout_ms || 10 * 60 * 1000
  const spec = {
    preset: 'survivor_sim',
    label: '机器人试跑一局',
    command: base.command,
    args: [...base.args, '-testCategory', SIM_CATEGORY],
    cwd: base.cwd,
    lock: base.lock,
    timeout_ms: timeoutMs,
  }
  const job = startJob(ws, spec)
  const finished = await waitForJob(ws, job.id, { timeoutMs: timeoutMs + 15000, intervalMs: 500 })
  if (finished.status !== 'passed') {
    return { ok: false, job_id: finished.id, sim: null, text: `机器人试跑没成功：${finished.id} ${finished.status}${finished.exit_code === null || finished.exit_code === undefined ? '' : ` · exit=${finished.exit_code}`}。可以运行 game-harness diagnose ${finished.id} 看原因。` }
  }
  let sim = null
  try { sim = readSimResult(ws) } catch (error) { return { ok: false, job_id: finished.id, sim: null, text: `机器人试跑结果读不出来：${error.message}` } }
  if (!sim) {
    return { ok: false, job_id: finished.id, sim: null, text: `机器人试跑结束了（${finished.id} passed），但没有写出 ${SIM_RESULT_REL}：可能工程里缺少 SurvivorBotSimTests.cs，或测试分类没有匹配到。` }
  }
  return { ok: true, job_id: finished.id, sim, text: formatSimResult(sim, ws) }
}
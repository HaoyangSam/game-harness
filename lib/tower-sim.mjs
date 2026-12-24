/**
 * 塔防机器人试跑（tower-sim）的 Node 侧入口：
 *   - C# 规则层测试 TowerBotSimTests.cs 在 EditMode 里按 3 个固定策略机器人（idle / normal / smart）
 *     × 10 个固定种子（1..10）× 最长 300 秒跑矩阵，写 .game-harness/sim/latest.json（schema 1）；
 *   - 这里负责触发只跑塔防机器人分类的 Unity 测试、校验结果 schema、重算门槛判定、判断内容/代码是否变化（fresh），
 *     并格式化成给人和 AI 看的摘要。
 */
import fs from 'node:fs'
import path from 'node:path'
import { GameHarnessError, resolveWorkspace, readProject } from './harness.mjs'
import { detectEngines, unityProjectPath, buildPresetCommand } from './engines.mjs'
import { startJob, waitForJob } from './jobs.mjs'
import { SIM_RESULT_REL, simResultFile, simIsFresh } from './sim.mjs'

export const TOWER_SIM_SCHEMA = 1
export const TOWER_SIM_CATEGORY = 'TowerBotSim'
export const TOWER_SIM_BOTS = ['idle', 'normal', 'smart']
export const TOWER_SIM_SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
export const TOWER_SIM_MAX_SECONDS = 300
export const TOWER_SIM_RULES = {
  idleWins: 0,
  smartWinRateMin: 0.8,
  normalWinRateLessThanSmart: true,
}

const EPS = 1e-6

function requireNumber(obj, key, label) {
  const value = obj[key]
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new GameHarnessError(`塔防机器人试跑结果格式不对：${label}.${key} 不是数字`, 'SIM_RESULT_INVALID')
  }
  return value
}

/** 和 C# 侧完全一致的门槛判定（纯函数）：返回 { pass, failed_rules }。 */
export function evaluateTowerVerdict(bots) {
  const failed = []
  const read = (id) => {
    const b = bots && typeof bots === 'object' ? bots[id] : null
    if (!b || typeof b !== 'object') {
      throw new GameHarnessError(`塔防机器人试跑结果缺少 ${id} 的数据`, 'SIM_RESULT_INVALID')
    }
    return b
  }
  const idle = read('idle')
  const normal = read('normal')
  const smart = read('smart')
  const idleWins = requireNumber(idle, 'wins', 'bots.idle')
  const idleRate = requireNumber(idle, 'win_rate', 'bots.idle')
  const normalRate = requireNumber(normal, 'win_rate', 'bots.normal')
  const smartRate = requireNumber(smart, 'win_rate', 'bots.smart')

  if (idleWins !== TOWER_SIM_RULES.idleWins) {
    failed.push(`idle 胜率 ${idleRate.toFixed(2)} 应为 0`)
  }
  if (smartRate < TOWER_SIM_RULES.smartWinRateMin - EPS) {
    failed.push(`smart 胜率 ${smartRate.toFixed(2)} 低于 0.8`)
  }
  if (normalRate >= smartRate - EPS) {
    failed.push(`normal 胜率 ${normalRate.toFixed(2)} 不低于 smart 的 ${smartRate.toFixed(2)}`)
  }
  return { pass: failed.length === 0, failed_rules: failed }
}

/** 校验 schema 1 塔防机器人结果结构；不合法就抛 SIM_RESULT_INVALID。返回原对象。 */
export function validateTowerSimResult(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new GameHarnessError('塔防机器人试跑结果格式不对：不是对象', 'SIM_RESULT_INVALID')
  }
  if (data.schema !== TOWER_SIM_SCHEMA) {
    throw new GameHarnessError(`塔防机器人试跑结果格式不认识：schema=${JSON.stringify(data.schema)}（只认识 ${TOWER_SIM_SCHEMA}）`, 'SIM_RESULT_INVALID')
  }
  if (data.template !== 'tower') {
    throw new GameHarnessError(`塔防机器人试跑结果格式不对：template 必须是 tower（当前 ${JSON.stringify(data.template)}）`, 'SIM_RESULT_INVALID')
  }
  for (const key of ['created_at', 'content_hash', 'source_hash', 'results_hash']) {
    if (typeof data[key] !== 'string' || !data[key].trim()) {
      throw new GameHarnessError(`塔防机器人试跑结果格式不对：缺少 ${key}`, 'SIM_RESULT_INVALID')
    }
  }
  for (const key of ['content_hash', 'source_hash', 'results_hash']) {
    if (!/^[0-9a-f]{64}$/i.test(data[key])) {
      throw new GameHarnessError(`塔防机器人试跑结果格式不对：${key} 不是 SHA256`, 'SIM_RESULT_INVALID')
    }
  }
  if (!Array.isArray(data.seeds) || !data.seeds.length || !data.seeds.every(n => Number.isInteger(n))) {
    throw new GameHarnessError('塔防机器人试跑结果格式不对：seeds 不是整数数组', 'SIM_RESULT_INVALID')
  }
  if (requireNumber(data, 'max_seconds', '结果') <= 0) {
    throw new GameHarnessError('塔防机器人试跑结果格式不对：max_seconds 必须大于 0', 'SIM_RESULT_INVALID')
  }
  if (!data.bots || typeof data.bots !== 'object') {
    throw new GameHarnessError('塔防机器人试跑结果格式不对：缺少 bots', 'SIM_RESULT_INVALID')
  }
  for (const id of TOWER_SIM_BOTS) {
    const bot = data.bots[id]
    if (!bot || typeof bot !== 'object') {
      throw new GameHarnessError(`塔防机器人试跑结果格式不对：缺少 bots.${id}`, 'SIM_RESULT_INVALID')
    }
    const runs = requireNumber(bot, 'runs', `bots.${id}`)
    if (!Number.isInteger(runs) || runs <= 0) {
      throw new GameHarnessError(`塔防机器人试跑结果格式不对：bots.${id}.runs 必须是正整数`, 'SIM_RESULT_INVALID')
    }
    const wins = requireNumber(bot, 'wins', `bots.${id}`)
    if (!Number.isInteger(wins) || wins < 0 || wins > runs) {
      throw new GameHarnessError(`塔防机器人试跑结果格式不对：bots.${id}.wins 必须是 0..runs 的整数`, 'SIM_RESULT_INVALID')
    }
    const winRate = requireNumber(bot, 'win_rate', `bots.${id}`)
    if (winRate < -EPS || winRate > 1 + EPS) {
      throw new GameHarnessError(`塔防机器人试跑结果格式不对：bots.${id}.win_rate 超出 0–1`, 'SIM_RESULT_INVALID')
    }
    for (const key of ['avg_base_hp', 'avg_seconds']) {
      const value = requireNumber(bot, key, `bots.${id}`)
      if (value < 0) throw new GameHarnessError(`塔防机器人试跑结果格式不对：bots.${id}.${key} 不能是负数`, 'SIM_RESULT_INVALID')
    }
  }
  if (!data.verdict || typeof data.verdict !== 'object' || typeof data.verdict.pass !== 'boolean' || !Array.isArray(data.verdict.failed_rules)) {
    throw new GameHarnessError('塔防机器人试跑结果格式不对：verdict 结构不对', 'SIM_RESULT_INVALID')
  }
  const expected = evaluateTowerVerdict(data.bots)
  const actualRules = data.verdict.failed_rules
  const sameRules = actualRules.length === expected.failed_rules.length
    && actualRules.every((item, i) => typeof item === 'string' && item === expected.failed_rules[i])
  if (data.verdict.pass !== expected.pass || !sameRules) {
    throw new GameHarnessError('塔防机器人试跑结果里的 verdict 和数据算出来的门槛结果对不上', 'SIM_RESULT_INVALID')
  }
  return data
}

export function formatTowerSimResult(sim, workspace) {
  if (!sim) return '还没有机器人试跑结果。运行 game-harness tower-sim --workspace <dir> 试跑一轮（3 个机器人 × 10 个种子 × 最长 300 秒）。'
  const pass = !!(sim.verdict && sim.verdict.pass === true)
  const fresh = workspace ? simIsFresh(sim, workspace) : null
  const freshText = fresh === null ? '' : (fresh ? ' · 对应当前内容' : ' · 已过期（内容或代码改过了，需要重跑）')
  const totalRuns = TOWER_SIM_BOTS.reduce((sum, id) => sum + Number(sim.bots[id].runs || 0), 0)
  const lines = []
  lines.push(`机器人试跑：${pass ? '达标' : '不达标'}${freshText} · ${totalRuns} 局（3 个机器人 × ${sim.seeds.length} 个种子 × 最长 ${Number(sim.max_seconds).toFixed(0)} 秒）`)
  const pct = (value) => `${Math.round(Number(value) * 1000) / 10}%`
  for (const id of TOWER_SIM_BOTS) {
    const b = sim.bots[id]
    lines.push(`${id}：胜 ${b.wins}/${b.runs}（${pct(b.win_rate)}） · 平均剩血 ${Number(b.avg_base_hp).toFixed(1)} · 平均 ${Number(b.avg_seconds).toFixed(1)} 秒`)
  }
  if (pass) lines.push('门槛：全部通过（idle 必须 0 胜；smart 胜率 ≥0.8；normal 胜率 < smart 胜率）')
  else lines.push(`没过的门槛：${(sim.verdict.failed_rules || []).join('；') || '（未知）'}`)
  lines.push(`内容 ${sim.content_hash.slice(0, 12)}… · 结果哈希 ${sim.results_hash.slice(0, 12)}…（同一份内容重跑应一致） · 结果文件 ${SIM_RESULT_REL}`)
  return lines.join('\n')
}

/** 只跑 [Category("TowerBotSim")] 的 EditMode 测试；结果必须新鲜写出 latest.json。 */
export async function runTowerSimulation(workspace, options = {}) {
  const ws = resolveWorkspace(workspace)
  const project = readProject(ws)
  const unityProject = unityProjectPath(project, ws)
  const contentFile = path.join(unityProject, 'Assets', 'Game', 'Resources', 'tower-content.json')
  if (!fs.existsSync(contentFile)) {
    throw new GameHarnessError('这个工程里没有 tower-content.json：塔防机器人试跑只支持塔防底板（tower）。', 'SIM_UNSUPPORTED_TEMPLATE')
  }
  if (options.deps && typeof options.deps.run === 'function') {
    const injected = await options.deps.run(ws, { contentFile })
    if (!injected || injected.ok !== true) throw new GameHarnessError((injected && injected.detail) || '塔防机器人试跑没成功', 'SIM_FAILED')
    const sim = validateTowerSimResult(injected.sim || readSimResultForTower(ws))
    if (!sim) throw new GameHarnessError('塔防机器人试跑结束但没有读到结果文件。', 'SIM_NO_RESULT')
    return { ok: true, job_id: injected.job_id || null, sim, pass: sim.verdict.pass === true, fresh: simIsFresh(sim, ws), text: formatTowerSimResult(sim, ws) }
  }
  const detection = detectEngines({ projectEditorPath: project.editor_path })
  if (!detection.unity || !detection.unity.selected) {
    throw new GameHarnessError('没找到 Unity 编辑器，跑不了塔防机器人试跑。请先安装 Unity（推荐 6000.7.1f1），或先用 game-harness doctor 检查环境。', 'EDITOR_NOT_FOUND')
  }
  const base = buildPresetCommand(project, ws, 'unity_editmode_tests')
  const outFile = simResultFile(ws)
  try { if (fs.existsSync(outFile)) fs.rmSync(outFile, { force: true }) } catch { /* ignore */ }
  const timeoutMs = options.timeout_ms || 10 * 60 * 1000
  const spec = {
    preset: 'tower_sim',
    label: '塔防机器人试跑（3 个机器人 × 10 个种子）',
    command: base.command,
    args: [...base.args, '-testCategory', TOWER_SIM_CATEGORY],
    cwd: base.cwd,
    lock: base.lock,
    timeout_ms: timeoutMs,
  }
  const job = startJob(ws, spec)
  const finished = await waitForJob(ws, job.id, { timeoutMs: timeoutMs + 15000, intervalMs: 500 })
  if (finished.status !== 'passed') {
    return { ok: false, pass: null, fresh: null, job_id: finished.id, sim: null, text: `塔防机器人试跑没成功：${finished.id} ${finished.status}${finished.exit_code === null || finished.exit_code === undefined ? '' : ` · exit=${finished.exit_code}`}。可以运行 game-harness diagnose ${finished.id} 看原因。` }
  }
  let sim = null
  try { sim = readSimResultForTower(ws) } catch (error) { return { ok: false, pass: null, fresh: null, job_id: finished.id, sim: null, text: `塔防机器人试跑结果读不出来：${error.message}` } }
  if (!sim) {
    return { ok: false, pass: null, fresh: null, job_id: finished.id, sim: null, text: `塔防机器人试跑结束了（${finished.id} passed），但没有写出 ${SIM_RESULT_REL}：可能工程里缺少 TowerBotSimTests.cs，或测试分类没有匹配到。` }
  }
  sim.job_id = finished.id
  try { fs.writeFileSync(outFile, JSON.stringify(sim, null, 2) + '\n', 'utf8') } catch { /* 写不回去也不影响已读到的结果 */ }
  const fresh = simIsFresh(sim, ws)
  return { ok: true, pass: sim.verdict.pass === true, fresh, job_id: finished.id, sim, text: formatTowerSimResult(sim, ws) }
}

function readSimResultForTower(ws) {
  const file = simResultFile(ws)
  if (!fs.existsSync(file)) return null
  let data
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')) } catch (error) {
    throw new GameHarnessError(`机器人试跑结果文件损坏：${file}（${error.message}）`, 'SIM_RESULT_CORRUPT')
  }
  return validateTowerSimResult(data)
}
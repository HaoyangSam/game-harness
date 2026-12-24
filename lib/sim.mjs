/**
 * 无头机器人全流程模拟（第 8 步 B）的 Node 侧入口：
 *   - C# 规则层测试 SurvivorBotSimTests.cs 在 EditMode 里按 3 个固定策略机器人（idle / normal / skilled）
 *     × 10 个固定种子（1..10）× 每局 300 秒跑矩阵，写 .game-harness/sim/latest.json（schema 2）；
 *   - 这里负责触发只跑机器人分类的 Unity 测试、校验结果 schema、重算门槛判定、判断内容是否变化（fresh），
 *     并格式化成给人和 AI 看的摘要。
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { GameHarnessError, resolveWorkspace, readProject, harnessDir } from './harness.mjs'
import { detectEngines, unityProjectPath, buildPresetCommand } from './engines.mjs'
import { startJob, waitForJob } from './jobs.mjs'
import { validateTowerSimResult, formatTowerSimResult } from './tower-sim.mjs'

export const SIM_RESULT_REL = '.game-harness/sim/latest.json'
export const SIM_CATEGORY = 'SurvivorBotSim'
export const SIM_SCHEMA = 2
export const SIM_BOTS = ['idle', 'normal', 'skilled']
export const SIM_SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
export const SIM_DURATION_SECONDS = 300
export const SIM_RULES = {
  idleMedianMin: 20,
  idleMedianMax: 90,
  normalWinRateMin: 0.2,
  normalWinRateMax: 0.8,
  normalMedianMin: 120,
  skilledWinRateMin: 0.6,
}

const EPS = 1e-6

export function simResultFile(workspace) {
  return path.join(harnessDir(resolveWorkspace(workspace)), 'sim', 'latest.json')
}

/** 当前工程的内容文件（割草幸存者）：不存在返回 null。 */
export function simContentFile(workspace) {
  try {
    const ws = resolveWorkspace(workspace)
    const project = readProject(ws)
    const file = path.join(unityProjectPath(project, ws), 'Assets', 'Game', 'Resources', 'survivor-content.json')
    return fs.existsSync(file) ? file : null
  } catch {
    return null
  }
}

/** 当前工程的内容文件：优先 survivor-content.json，否则 tower-content.json；都没有返回 null。 */
export function simContentHash(workspace) {
  try {
    const ws = resolveWorkspace(workspace)
    const project = readProject(ws)
    const base = path.join(unityProjectPath(project, ws), 'Assets', 'Game', 'Resources')
    for (const name of ['survivor-content.json', 'tower-content.json']) {
      const file = path.join(base, name)
      if (fs.existsSync(file)) return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
    }
    return null
  } catch {
    return null
  }
}

/** 规则层源码目录：UnityProject/Assets/Game/Runtime。 */
function simRuntimeDir(workspace) {
  const ws = resolveWorkspace(workspace)
  const project = readProject(ws)
  return path.join(unityProjectPath(project, ws), 'Assets', 'Game', 'Runtime')
}

function sha256HexBuffer(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex')
}

function collectRuntimeCs(dir, base, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) collectRuntimeCs(full, base, out)
    else if (entry.isFile() && entry.name.endsWith('.cs')) out.push(full)
  }
}

/**
 * 规则层源码哈希（与 C# 侧逐字节一致）：
 * Runtime 下所有 .cs 按相对路径（/ 分隔）序数升序，逐文件拼 "<相对路径>\n<文件字节 SHA256 小写 hex>\n"（UTF-8），
 * 整串再做 SHA256 取小写 hex 64 位。Runtime 目录不存在返回 null。
 */
export function simSourceHash(workspace) {
  try {
    const dir = simRuntimeDir(workspace)
    if (!fs.existsSync(dir)) return null
    const files = []
    collectRuntimeCs(dir, dir, files)
    const entries = files.map((full) => ({
      full,
      rel: path.relative(dir, full).split(path.sep).join('/'),
    }))
    entries.sort((a, b) => (a.rel < b.rel ? -1 : (a.rel > b.rel ? 1 : 0)))
    let payload = ''
    for (const entry of entries) {
      payload += `${entry.rel}\n${sha256HexBuffer(fs.readFileSync(entry.full))}\n`
    }
    return sha256HexBuffer(Buffer.from(payload, 'utf8'))
  } catch {
    return null
  }
}

/** 试跑结果是否对应当前内容与当前规则层源码：content_hash 与 source_hash 都匹配才 true。 */
export function simIsFresh(sim, workspace) {
  if (!sim || typeof sim !== 'object' || typeof sim.content_hash !== 'string' || typeof sim.source_hash !== 'string') return false
  const current = simContentHash(workspace)
  const currentSource = simSourceHash(workspace)
  return !!current && !!currentSource && current === sim.content_hash && currentSource === sim.source_hash
}

/** 和 C# 侧完全一致的门槛判定（纯函数）：返回 { pass, failed_rules }。 */
export function evaluateSimVerdict(bots) {
  const failed = []
  const read = (id) => {
    const b = bots && typeof bots === 'object' ? bots[id] : null
    if (!b || typeof b !== 'object') {
      throw new GameHarnessError(`机器人试跑结果缺少 ${id} 的数据`, 'SIM_RESULT_INVALID')
    }
    return b
  }
  const idle = read('idle')
  const normal = read('normal')
  const skilled = read('skilled')
  const finite = (value, label) => {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new GameHarnessError(`机器人试跑结果里 ${label} 不是数字`, 'SIM_RESULT_INVALID')
    }
    return value
  }
  const idleMedian = finite(idle.death_second_median, 'idle.death_second_median')
  const normalRate = finite(normal.win_rate, 'normal.win_rate')
  const normalMedian = finite(normal.death_second_median, 'normal.death_second_median')
  const skilledRate = finite(skilled.win_rate, 'skilled.win_rate')

  if (idleMedian < SIM_RULES.idleMedianMin - EPS || idleMedian > SIM_RULES.idleMedianMax + EPS) {
    failed.push(`idle 死亡中位 ${idleMedian.toFixed(1)} 秒不在 20–90 秒`)
  }
  if (normalRate < SIM_RULES.normalWinRateMin - EPS || normalRate > SIM_RULES.normalWinRateMax + EPS) {
    failed.push(`normal 胜率 ${normalRate.toFixed(2)} 不在 0.2–0.8`)
  }
  if (normalMedian < SIM_RULES.normalMedianMin - EPS) {
    failed.push(`normal 死亡中位 ${normalMedian.toFixed(1)} 秒低于 120 秒`)
  }
  if (skilledRate < SIM_RULES.skilledWinRateMin - EPS) {
    failed.push(`skilled 胜率 ${skilledRate.toFixed(2)} 低于 0.6`)
  }
  return { pass: failed.length === 0, failed_rules: failed }
}

function requireNumber(obj, key, label) {
  const value = obj[key]
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new GameHarnessError(`机器人试跑结果格式不对：${label}.${key} 不是数字`, 'SIM_RESULT_INVALID')
  }
  return value
}

/** 校验 schema 2 结果结构；不合法就抛 SIM_RESULT_INVALID。返回原对象。 */
export function validateSimResult(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new GameHarnessError('机器人试跑结果格式不对：不是对象', 'SIM_RESULT_INVALID')
  }
  if (data.schema !== SIM_SCHEMA) {
    throw new GameHarnessError(`机器人试跑结果格式不认识：schema=${JSON.stringify(data.schema)}（只认识 ${SIM_SCHEMA}）`, 'SIM_RESULT_INVALID')
  }
  for (const key of ['created_at', 'content_hash', 'results_hash']) {
    if (typeof data[key] !== 'string' || !data[key].trim()) {
      throw new GameHarnessError(`机器人试跑结果格式不对：缺少 ${key}`, 'SIM_RESULT_INVALID')
    }
  }
  if (!/^[0-9a-f]{64}$/i.test(data.content_hash)) {
    throw new GameHarnessError('机器人试跑结果格式不对：content_hash 不是 SHA256', 'SIM_RESULT_INVALID')
  }
  if (!/^[0-9a-f]{64}$/i.test(data.results_hash)) {
    throw new GameHarnessError('机器人试跑结果格式不对：results_hash 不是 SHA256', 'SIM_RESULT_INVALID')
  }
  // 缺 source_hash 的旧结果仍可读（不抛格式错），但 fresh 会判 false；有的话必须是合法 SHA256。
  if (data.source_hash !== undefined) {
    if (typeof data.source_hash !== 'string' || !/^[0-9a-f]{64}$/i.test(data.source_hash)) {
      throw new GameHarnessError('机器人试跑结果格式不对：source_hash 不是 SHA256', 'SIM_RESULT_INVALID')
    }
  }
  if (!Array.isArray(data.seeds) || !data.seeds.length || !data.seeds.every(n => Number.isInteger(n))) {
    throw new GameHarnessError('机器人试跑结果格式不对：seeds 不是整数数组', 'SIM_RESULT_INVALID')
  }
  if (requireNumber(data, 'duration_seconds', '结果') <= 0) {
    throw new GameHarnessError('机器人试跑结果格式不对：duration_seconds 必须大于 0', 'SIM_RESULT_INVALID')
  }
  requireNumber(data, 'dt', '结果')
  if (!data.bots || typeof data.bots !== 'object') {
    throw new GameHarnessError('机器人试跑结果格式不对：缺少 bots', 'SIM_RESULT_INVALID')
  }
  for (const id of SIM_BOTS) {
    const bot = data.bots[id]
    if (!bot || typeof bot !== 'object') {
      throw new GameHarnessError(`机器人试跑结果格式不对：缺少 bots.${id}`, 'SIM_RESULT_INVALID')
    }
    const runs = requireNumber(bot, 'runs', `bots.${id}`)
    if (!Number.isInteger(runs) || runs <= 0) {
      throw new GameHarnessError(`机器人试跑结果格式不对：bots.${id}.runs 必须是正整数`, 'SIM_RESULT_INVALID')
    }
    for (const key of ['wins', 'win_rate', 'death_second_median', 'death_second_min', 'death_second_max']) {
      requireNumber(bot, key, `bots.${id}`)
    }
    if (bot.win_rate < -EPS || bot.win_rate > 1 + EPS) {
      throw new GameHarnessError(`机器人试跑结果格式不对：bots.${id}.win_rate 超出 0–1`, 'SIM_RESULT_INVALID')
    }
  }
  if (!Array.isArray(data.wave_survival)) {
    throw new GameHarnessError('机器人试跑结果格式不对：缺少 wave_survival', 'SIM_RESULT_INVALID')
  }
  for (let i = 0; i < data.wave_survival.length; i++) {
    const wave = data.wave_survival[i]
    if (!wave || typeof wave !== 'object' || !Number.isInteger(wave.index)) {
      throw new GameHarnessError(`机器人试跑结果格式不对：wave_survival[${i}] 结构不对`, 'SIM_RESULT_INVALID')
    }
    for (const id of SIM_BOTS) requireNumber(wave, id, `wave_survival[${i}]`)
  }
  if (!data.verdict || typeof data.verdict !== 'object' || typeof data.verdict.pass !== 'boolean' || !Array.isArray(data.verdict.failed_rules)) {
    throw new GameHarnessError('机器人试跑结果格式不对：verdict 结构不对', 'SIM_RESULT_INVALID')
  }
  const expected = evaluateSimVerdict(data.bots)
  if (data.verdict.pass !== expected.pass || data.verdict.failed_rules.length !== expected.failed_rules.length) {
    throw new GameHarnessError('机器人试跑结果里的 verdict 和数据算出来的门槛结果对不上', 'SIM_RESULT_INVALID')
  }
  return data
}

export function readSimResult(workspace) {
  const file = simResultFile(workspace)
  if (!fs.existsSync(file)) return null
  let data
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')) } catch (error) {
    throw new GameHarnessError(`机器人试跑结果文件损坏：${file}（${error.message}）`, 'SIM_RESULT_CORRUPT')
  }
  if (data && typeof data === 'object' && data.template === 'tower') return validateTowerSimResult(data)
  return validateSimResult(data)
}

export function formatSimResult(sim, workspace) {
  if (sim && typeof sim === 'object' && sim.template === 'tower') return formatTowerSimResult(sim, workspace)
  if (!sim) return '还没有机器人试跑结果。运行 game-harness survivor-sim --workspace <dir> 试跑一轮（3 个机器人 × 10 个种子 × 300 秒）。'
  const pass = !!(sim.verdict && sim.verdict.pass === true)
  const fresh = workspace ? simIsFresh(sim, workspace) : null
  const lines = []
  const freshText = fresh === null ? '' : (fresh ? ' · 对应当前内容' : ' · 已过期（内容或代码改过了，需要重跑）')
  lines.push(`机器人试跑：${pass ? '达标' : '不达标'}${freshText} · ${sim.bots.idle.runs + sim.bots.normal.runs + sim.bots.skilled.runs} 局（3 个机器人 × ${sim.seeds.length} 个种子 × ${Number(sim.duration_seconds).toFixed(0)} 秒）`)
  const pct = (value) => `${Math.round(Number(value) * 1000) / 10}%`
  for (const id of SIM_BOTS) {
    const b = sim.bots[id]
    lines.push(`${id}：胜 ${b.wins}/${b.runs}（${pct(b.win_rate)}） · 死亡中位 ${Number(b.death_second_median).toFixed(1)} 秒（${Number(b.death_second_min).toFixed(1)}–${Number(b.death_second_max).toFixed(1)} 秒）`)
  }
  if (pass) lines.push('门槛：全部通过（idle 中位 20–90 秒；normal 胜率 0.2–0.8 且中位 ≥120 秒；skilled 胜率 ≥0.6）')
  else lines.push(`没过的门槛：${(sim.verdict.failed_rules || []).join('；') || '（未知）'}`)
  lines.push(`内容 ${sim.content_hash.slice(0, 12)}… · 结果哈希 ${sim.results_hash.slice(0, 12)}…（同一份内容重跑应一致） · 结果文件 ${SIM_RESULT_REL}`)
  return lines.join('\n')
}

/** 只跑 [Category("SurvivorBotSim")] 的 EditMode 测试；结果必须新鲜写出 latest.json。 */
export async function runSimulation(workspace, options = {}) {
  const ws = resolveWorkspace(workspace)
  const project = readProject(ws)
  const unityProject = unityProjectPath(project, ws)
  const contentFile = path.join(unityProject, 'Assets', 'Game', 'Resources', 'survivor-content.json')
  if (!fs.existsSync(contentFile)) {
    const towerFile = path.join(unityProject, 'Assets', 'Game', 'Resources', 'tower-content.json')
    if (fs.existsSync(towerFile)) {
      throw new GameHarnessError('这个工程里没有 survivor-content.json：这是塔防工程，请改用 tower-sim（MCP 工具 game_tower_sim）跑塔防机器人试跑。', 'SIM_UNSUPPORTED_TEMPLATE')
    }
    throw new GameHarnessError('这个工程里没有 survivor-content.json：机器人试跑目前只支持割草幸存者底板（survivor）。', 'SIM_UNSUPPORTED_TEMPLATE')
  }
  const detection = detectEngines({ projectEditorPath: project.editor_path })
  if (!detection.unity || !detection.unity.selected) {
    throw new GameHarnessError('没找到 Unity 编辑器，跑不了机器人试跑。请先安装 Unity（推荐 6000.7.1f1），或先用 game-harness doctor 检查环境。', 'EDITOR_NOT_FOUND')
  }
  if (options.deps && typeof options.deps.run === 'function') {
    const injected = await options.deps.run(ws, { contentFile })
    if (!injected || injected.ok !== true) throw new GameHarnessError((injected && injected.detail) || '机器人试跑没成功', 'SIM_FAILED')
    const sim = validateSimResult(injected.sim || readSimResult(ws))
    if (!sim) throw new GameHarnessError('机器人试跑结束但没有读到结果文件。', 'SIM_NO_RESULT')
    return { ok: true, job_id: injected.job_id || null, sim, pass: sim.verdict.pass, fresh: simIsFresh(sim, ws), text: formatSimResult(sim, ws) }
  }
  const base = buildPresetCommand(project, ws, 'unity_editmode_tests')
  const outFile = simResultFile(ws)
  try { if (fs.existsSync(outFile)) fs.rmSync(outFile, { force: true }) } catch { /* ignore */ }
  const timeoutMs = options.timeout_ms || 10 * 60 * 1000
  const spec = {
    preset: 'survivor_sim',
    label: '机器人试跑（3 个机器人 × 10 个种子）',
    command: base.command,
    args: [...base.args, '-testCategory', SIM_CATEGORY],
    cwd: base.cwd,
    lock: base.lock,
    timeout_ms: timeoutMs,
  }
  const job = startJob(ws, spec)
  const finished = await waitForJob(ws, job.id, { timeoutMs: timeoutMs + 15000, intervalMs: 500 })
  if (finished.status !== 'passed') {
    return { ok: false, pass: null, fresh: null, job_id: finished.id, sim: null, text: `机器人试跑没成功：${finished.id} ${finished.status}${finished.exit_code === null || finished.exit_code === undefined ? '' : ` · exit=${finished.exit_code}`}。可以运行 game-harness diagnose ${finished.id} 看原因。` }
  }
  let sim = null
  try { sim = readSimResult(ws) } catch (error) { return { ok: false, pass: null, fresh: null, job_id: finished.id, sim: null, text: `机器人试跑结果读不出来：${error.message}` } }
  if (!sim) {
    return { ok: false, pass: null, fresh: null, job_id: finished.id, sim: null, text: `机器人试跑结束了（${finished.id} passed），但没有写出 ${SIM_RESULT_REL}：可能工程里缺少 SurvivorBotSimTests.cs，或测试分类没有匹配到。` }
  }
  // 把本次真实 job id 附在结果文件里方便回查（不参与 results_hash，也不影响 schema 校验）。
  sim.job_id = finished.id
  try { fs.writeFileSync(outFile, JSON.stringify(sim, null, 2) + '\n', 'utf8') } catch { /* 写不回去也不影响已读到的结果 */ }
  const fresh = simIsFresh(sim, ws)
  return { ok: true, pass: sim.verdict.pass === true, fresh, job_id: finished.id, sim, text: formatSimResult(sim, ws) }
}
/**
 * Studio v1：本机 127.0.0.1 上的单页控制台（零第三方依赖，Node 原生 http + 一张静态页）。
 *
 * 面向编程小白：一屏看完「我的游戏 · 第 N 版」、阶段、最新截图（可看上一版）、这一轮改了什么、
 * 三个按钮（试玩 / 回到上一版 / 发给朋友占位）、已确认清单、底部一句话输入框 + 快捷词。
 *
 * 回退后的「过期」规则（第 8 步）：
 *   - 打包记录早于最近一次回退（或缺记录）而 exe 还在 → stale.build，试玩返回 409 要求重新打包；
 *   - 测试记录早于最近一次回退 → stale.tests；
 *   - 截图目录里没有晚于最近一次回退的 PNG → stale.shots；
 *   - 回退成功后若本机有 Unity 且工程完整，后台自动重新打包并尽量截图，页面每 2 秒轮询直到标记消失。
 *
 * HTTP API（全部本机回环）：
 *   GET  /                    单页
 *   GET  /api/state           页面需要的全部状态
 *   GET  /api/snapshots       快照与版本列表
 *   POST /api/snapshots/restore  { seq } 回退到某份快照（文件回到快照时的状态）
 *   POST /api/playtests       { fun, minutes, stuck, bored, wish, note, build_label } 记一次试玩
 *   POST /api/launch          启动打包好的游戏并开始计时（过期包返回 409）
 *   GET  /api/doctor          环境自检（人话）
 *   POST /api/inbox           { text, kind } 底部输入框 / 让 AI 修：写进 .game-harness/studio/inbox.jsonl 交给下一轮
 *   POST /api/round/run       后台启动一轮 AI（同一时间只允许一个；运行中或找不到 CLI 都返回 409）
 *   GET  /api/shot?which=latest|previous  截图原图
 */
import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { resolveWorkspace, readProject, harnessDir } from './harness.mjs'
import { detectEngines, unityProjectPath, buildPresetCommand } from './engines.mjs'
import { listSnapshots, restoreSnapshot, lastRestoreAt, latestSnapshot } from './snapshots.mjs'
import { listVersions, listPlaytests, appendPlaytestRecord, latestVersion } from './playtests.mjs'
import { listJobs, readJob, readJobLog, startJob } from './jobs.mjs'
import { renderStudioPage } from './studio-page.mjs'
import { validateSurvivorContentFile } from './survivor-content.mjs'
import { validateTowerContentFile, towerContentSha256, TOWER_CONTENT_REL } from './tower-content.mjs'
import { readModuleLedger, detectWorkspaceTemplate } from './modules.mjs'
import { readPreviewIndex, captureSurvivorShot, recordPreview, shotCreatedMs } from './previews.mjs'
import { readSimResult, formatSimResult, simIsFresh } from './sim.mjs'
import { countPendingInbox, appendInboxEntry, roundInstruction } from './inbox.mjs'
import { exportBuild, exportStatus, openExportsFolder } from './export.mjs'
import { createRoundManager, readRoundState } from './round-run.mjs'

export const STUDIO_STAGES = ['刚起步', '能玩了', '有内容了', '好玩了', '可以分享了']
export const STUDIO_SHORTCUTS = ['太难了', '太简单了', '加个新东西', '挺好']
export const CONTENT_STAGE_THRESHOLD = 30

// 只把这些预设的运行当作「能编译 / 测试 / 能打包」的依据（编辑器桥的临时动作不算）。
const RUN_PRESETS = ['unity_compile', 'unity_editmode_tests', 'unity_playmode_tests', 'unity_build_windows']

function errText(error) {
  return error && error.message ? error.message : String(error)
}

function jobTime(job) {
  const t = Date.parse(String((job && (job.finished_at || job.started_at)) || '').replace(/\//g, '-'))
  return Number.isFinite(t) ? t : 0
}

export function studioExePath(workspace, project) {
  return path.join(unityProjectPath(project, workspace), 'Builds', 'Windows', 'GameHarness.exe')
}

/** 找所有能当「游戏画面」的 png：先看 .game-harness/previews，再看 docs/screenshots，按修改时间从新到旧。 */
export function collectScreenshots(workspace) {
  const ws = resolveWorkspace(workspace)
  const roots = [
    path.join(harnessDir(ws), 'previews'),
    path.join(ws, 'docs', 'screenshots'),
  ]
  const found = []
  const walk = (dir, depth) => {
    if (depth > 4) return
    let entries = []
    try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const ent of entries) {
      const abs = path.join(dir, ent.name)
      if (ent.isDirectory()) { walk(abs, depth + 1); continue }
      if (!ent.isFile() || !/\.png$/i.test(ent.name)) continue
      let stat
      try { stat = fs.statSync(abs) } catch { continue }
      found.push({ abs, rel: path.relative(ws, abs).replace(/\\/g, '/'), mtime_ms: stat.mtimeMs })
    }
  }
  for (const root of roots) walk(root, 1)
  found.sort((a, b) => (b.mtime_ms - a.mtime_ms) || b.rel.localeCompare(a.rel))
  return found
}

/**
 * 给页面挑最新 / 上一版截图：
 *   - 有 .game-harness/previews/index.json 时，latest 只取 version_seq === 当前版本的最新一张（没有就 null）；
 *     previous 取 version_seq 小于当前且最大的那组里最新的一张；
 *   - index.json 不存在时退回按 mtime 从新到旧。
 */
export function selectStudioShots(workspace, versionNumber) {
  const ws = resolveWorkspace(workspace)
  const all = collectScreenshots(ws)
  const index = readPreviewIndex(ws)
  if (index === null) {
    return { latest: all[0] || null, previous: all[1] || null, all, from_index: false }
  }
  const resolved = []
  for (const entry of index) {
    const rel = String(entry.file || '').replace(/\\/g, '/')
    const abs = path.resolve(ws, ...rel.split('/'))
    if (!fs.existsSync(abs)) continue
    let stat
    try { stat = fs.statSync(abs) } catch { continue }
    resolved.push({
      abs,
      rel,
      mtime_ms: stat.mtimeMs,
      version_seq: Number.isInteger(entry.version_seq) ? entry.version_seq : null,
      snapshot_seq: Number.isInteger(entry.snapshot_seq) ? entry.snapshot_seq : null,
      created_at: entry.created_at || '',
      order: shotCreatedMs(entry),
    })
  }
  resolved.sort((a, b) => (b.order - a.order) || (b.mtime_ms - a.mtime_ms) || b.rel.localeCompare(a.rel))
  const currentVersion = Number.isInteger(versionNumber) && versionNumber > 0 ? versionNumber : 0
  const latest = currentVersion ? (resolved.find(item => item.version_seq === currentVersion) || null) : null
  const olderVersions = resolved.filter(item => Number.isInteger(item.version_seq) && item.version_seq < currentVersion)
  let previous = null
  if (olderVersions.length) {
    const maxSeq = Math.max(...olderVersions.map(item => item.version_seq))
    previous = olderVersions.find(item => item.version_seq === maxSeq) || null
  }
  const flat = resolved.map(item => ({ abs: item.abs, rel: item.rel, mtime_ms: item.mtime_ms }))
  // 未进索引的旧 png 也纳入 all（用于 stale.shots 的 mtime 判定）
  const indexed = new Set(flat.map(item => item.rel))
  for (const item of all) if (!indexed.has(item.rel)) flat.push(item)
  flat.sort((a, b) => (b.mtime_ms - a.mtime_ms) || b.rel.localeCompare(a.rel))
  return { latest, previous, all: flat, from_index: true }
}

function slimPlaytest(pt) {
  if (!pt) return null
  return {
    id: pt.id, seq: pt.seq, created_at: pt.created_at, fun: pt.fun, minutes: pt.minutes,
    stuck: pt.stuck || '', bored: pt.bored || '', wish: pt.wish || '', note: pt.note || '', build_label: pt.build_label || '',
  }
}

function gatePassed(project, id) {
  return Array.isArray(project.gates) && project.gates.some(g => g && g.id === id && g.status === 'passed')
}

/**
 * 阶段固定规则（不再看「内容文件在不在 / 有没有随便一次试玩」）：
 *   1 能玩了   = 能编译（最近一次运行通过且晚于回退）&& 能打包（通过且晚于回退的打包记录）&& 测试通过（通过且晚于回退、总数>0、失败=0、通过数=总数）
 *   2 有内容了 = 阶段 1 && (weapons+enemies+waves+upgrades >= 30 || 已启用模组 >= 1 || G4 passed)
 *   3 好玩了   = 阶段 2 && (最新版本 seq 下已有 >=3 条 fun>=3 的试玩 || G3 passed)
 *   4 可以分享了 = G5 passed
 */
export function computeStage(project, facts = {}) {
  const compileOk = facts.compileOk === true
  const testsOk = facts.testsOk === true
  const buildOk = facts.buildOk === true
  const contentCount = Number(facts.contentCount) || 0
  const enabledModules = Number(facts.enabledModules) || 0
  const goodPlaytests = Number(facts.goodPlaytests) || 0
  let index = 0
  if (compileOk && testsOk && buildOk) index = 1
  const contentRich = facts.template === 'tower' ? facts.towerContentChanged === true : contentCount >= CONTENT_STAGE_THRESHOLD
  if (index >= 1 && (contentRich || enabledModules >= 1 || gatePassed(project, 'G4'))) index = 2
  if (index >= 2 && (goodPlaytests >= 3 || gatePassed(project, 'G3'))) index = 3
  if (gatePassed(project, 'G5')) index = 4
  return { index, label: STUDIO_STAGES[index], stages: [...STUDIO_STAGES] }
}

/** 回到上一版 = 上一个版本摘要对应且确实存在的快照；没有上一版就返回 null（不再用随便第二份快照兜底）。 */
export function computeRestoreTarget(versions, snapshots) {
  if (!Array.isArray(versions) || versions.length < 2) return null
  const prev = versions[versions.length - 2]
  const seq = Number(prev && prev.snapshot_id)
  if (!Number.isInteger(seq) || seq < 1) return null
  const exists = Array.isArray(snapshots) && snapshots.some(item => item.seq === seq)
  if (!exists) return null
  return { seq, label: `第 ${prev.seq} 版` }
}

function contentCounts(ws, project) {
  const unityProject = unityProjectPath(project, ws)
  const survivorFile = path.join(unityProject, 'Assets', 'Game', 'Resources', 'survivor-content.json')
  const towerFile = path.join(unityProject, TOWER_CONTENT_REL)
  const gridFile = path.join(unityProject, 'Assets', 'Resources', 'grid-content.json')
  let template = null
  try { template = detectWorkspaceTemplate(ws, project) } catch { template = null }
  let count = 0
  let towerContentChanged = false
  let contentExists = false
  try {
    if (fs.existsSync(survivorFile)) {
      contentExists = true
      const res = validateSurvivorContentFile(survivorFile)
      if (res.valid && res.summary) {
        count = (Number(res.summary.weaponCount) || 0) + (Number(res.summary.enemyCount) || 0) + (Number(res.summary.waveCount) || 0) + (Number(res.summary.upgradeCount) || 0)
      }
      if (!template) template = 'survivor'
    } else if (fs.existsSync(towerFile)) {
      contentExists = true
      const res = validateTowerContentFile(towerFile)
      if (res.valid && res.summary) {
        count = (Number(res.summary.towerCount) || 0) + (Number(res.summary.enemyCount) || 0) + (Number(res.summary.waveCount) || 0)
      }
      const defaultFile = fileURLToPath(new URL('../templates/tower-slice/Assets/Game/Resources/tower-content.json', import.meta.url))
      try {
        towerContentChanged = fs.existsSync(defaultFile) ? towerContentSha256(towerFile) !== towerContentSha256(defaultFile) : true
      } catch { towerContentChanged = true }
      if (!template) template = 'tower'
    } else if (fs.existsSync(gridFile)) {
      contentExists = true
      if (!template) template = 'grid'
    }
  } catch { count = 0 }
  let enabled = 0
  try {
    const ledger = readModuleLedger(ws)
    enabled = (ledger.modules || []).filter(item => item && item.enabled !== false).length
  } catch { enabled = 0 }
  return { contentCount: count, enabledModules: enabled, template, towerContentChanged, contentExists }
}

function rebuildFile(ws) {
  return path.join(harnessDir(ws), 'studio', 'rebuild.json')
}

export function readRebuildRecord(workspace) {
  try {
    return JSON.parse(fs.readFileSync(rebuildFile(resolveWorkspace(workspace)), 'utf8'))
  } catch {
    return null
  }
}

function writeRebuildRecord(ws, record) {
  const file = rebuildFile(ws)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`, 'utf8')
}

/**
 * 组装 /api/state 的全部内容。每次请求都重新读盘，保证页面永远看到当前真实状态。
 * options: { serviceRebuild?: boolean } 为 true 时顺带推进后台「自动重新打包 → 截图」收尾。
 */
export function buildStudioState(workspace, launcher, options = {}) {
  const ws = resolveWorkspace(workspace)
  const project = readProject(ws)
  const versions = [...listVersions(ws)].sort((a, b) => a.seq - b.seq)
  const version = versions.length ? versions[versions.length - 1] : null
  const versionNumber = version ? version.seq : 0
  const playtests = listPlaytests(ws)
  const snapshots = listSnapshots(ws)
  const jobs = listJobs(ws, 60)
  const restoredAt = lastRestoreAt(ws)
  const shotPick = selectStudioShots(ws, versionNumber)
  const shots = shotPick.all

  const unityProject = unityProjectPath(project, ws)
  const exePath = studioExePath(ws, project)
  const exeExists = fs.existsSync(exePath)
  const counts = contentCounts(ws, project)
  const contentExists = counts.contentExists

  const runJobs = jobs.filter(job => RUN_PRESETS.includes(job.preset)).sort((a, b) => jobTime(b) - jobTime(a))
  const newestRun = runJobs[0] || null
  const latestTestsJob = runJobs.find(job => (job.preset === 'unity_editmode_tests' || job.preset === 'unity_playmode_tests') && job.tests) || null
  const testsPassedJob = runJobs.find(job => (job.preset === 'unity_editmode_tests' || job.preset === 'unity_playmode_tests')
    && job.status === 'passed' && job.tests && Number(job.tests.total) > 0
    && Number(job.tests.failed) === 0 && Number(job.tests.passed) === Number(job.tests.total)
    && jobTime(job) > restoredAt) || null
  const buildPassedJob = runJobs.find(job => job.preset === 'unity_build_windows' && job.status === 'passed' && jobTime(job) > restoredAt) || null

  const tests = latestTestsJob && latestTestsJob.tests
    ? {
        passed: Number(latestTestsJob.tests.passed) || 0,
        failed: Number(latestTestsJob.tests.failed) || 0,
        total: Number(latestTestsJob.tests.total) || 0,
        result: latestTestsJob.tests.result || '',
      }
    : null

  const compileOk = !!newestRun && newestRun.status === 'passed' && jobTime(newestRun) > restoredAt
  const testsOk = !!testsPassedJob
  const buildOk = exeExists && !!buildPassedJob
  const freshShot = shots.some(item => item.mtime_ms > restoredAt)
  // stale.shots 仍按最后回退时间判断；「截图已看」必须和画面区一致：当前版本有绑定截图且未被回退作废。
  const shotOk = freshShot
  const shotConfidenceOk = shotPick.latest !== null && freshShot

  const stale = {
    build: exeExists && !buildOk,
    tests: !testsOk,
    shots: !shotOk,
  }

  const confidence = [
    { key: 'compile', label: '能编译', ok: compileOk },
    { key: 'tests', label: tests ? `测试 ${tests.passed}/${tests.total}` : '测试', ok: testsOk },
    { key: 'build', label: '能打包', ok: buildOk },
    { key: 'shot', label: '截图已看', ok: shotConfidenceOk },
  ]

  const rebuildRecord = readRebuildRecord(ws)
  let rebuild = { running: false, job_id: rebuildRecord ? rebuildRecord.job_id || null : null, status: rebuildRecord ? rebuildRecord.status || 'idle' : 'idle', error: rebuildRecord ? rebuildRecord.error || null : null, shot: rebuildRecord ? rebuildRecord.shot || null : null, reason: rebuildRecord ? rebuildRecord.reason || null : null }

  let error = null
  if (newestRun && (newestRun.status === 'failed' || newestRun.status === 'timed_out')) {
    let tail = ''
    try { tail = readJobLog(ws, newestRun.id, 12) } catch { tail = '' }
    const statusText = newestRun.status === 'timed_out' ? '等太久超时了' : '没跑成功'
    const isRebuild = rebuildRecord && rebuildRecord.job_id === newestRun.id
    const human = isRebuild
      ? '这一版重新打包没成功。可能是代码里有个小错——点“让 AI 修”就行。'
      : `上次运行${statusText}。多半是代码里有个小错，或者电脑上的环境还没准备好——点“让 AI 修”就行。`
    error = {
      human,
      detail: `任务 ${newestRun.id} · ${newestRun.label || newestRun.preset} · ${newestRun.status}${newestRun.exit_code === null || newestRun.exit_code === undefined ? '' : ` · exit=${newestRun.exit_code}`}\n${tail || '(没有日志)'}`,
    }
  }
  if (rebuild.error && !error) {
    error = { human: `这一版重新打包没成功：${rebuild.error}。点“让 AI 修”就行。`, detail: `自动重新打包未完成：${rebuild.error}` }
  }

  const lastPt = playtests.length ? playtests[playtests.length - 1] : null
  const prevPt = playtests.length >= 2 ? playtests[playtests.length - 2] : null
  const goodPlaytests = versionNumber >= 1
    ? playtests.filter(pt => pt && pt.fun >= 3 && pt.seq === versionNumber).length
    : 0
  let sim = null
  try {
    const simData = readSimResult(ws)
    if (simData) sim = { summary: formatSimResult(simData, ws), result: simData, pass: simData.verdict.pass === true, fresh: simIsFresh(simData, ws) }
  } catch { sim = null }

  const stage = computeStage(project, {
    compileOk,
    testsOk,
    buildOk,
    contentCount: counts.contentCount,
    enabledModules: counts.enabledModules,
    goodPlaytests,
    template: counts.template,
    towerContentChanged: counts.towerContentChanged,
  })
  const restore = computeRestoreTarget(versions, snapshots)
  const launch = launcher ? launcher.view() : { active: false, started_ms: null, finished_ms: null, elapsed_ms: 0, minutes: null, exit_code: null, error: null }

  return {
    ok: true,
    workspace: ws,
    game: { name: project.name || '我的游戏', genre: project.genre || '', core_loop: project.core_loop || '' },
    template: counts.template || null,
    version: version ? { seq: version.seq, title: version.title, summary: [...version.summary], created_at: version.created_at, snapshot_id: version.snapshot_id || null } : null,
    version_number: versionNumber,
    changes: version ? version.summary.slice(0, 3) : [],
    stage,
    last_playtest: slimPlaytest(lastPt),
    playtest_delta: lastPt && prevPt ? lastPt.fun - prevPt.fun : null,
    playtest_count: playtests.length,
    confidence,
    stale,
    rebuild,
    sim,
    restores: typeof options.restores === 'number' ? options.restores : undefined,
    last_restore_at: restoredAt,
    shots: {
      latest: shotPick.latest ? `/api/shot?which=latest&v=${Math.round(shotPick.latest.mtime_ms)}` : null,
      previous: shotPick.previous ? `/api/shot?which=previous&v=${Math.round(shotPick.previous.mtime_ms)}` : null,
      count: shots.length,
      from_index: shotPick.from_index === true,
    },
    restore,
    launch,
    error,
    shortcuts: [...STUDIO_SHORTCUTS],
    inbox_count: countPendingInbox(ws),
    ai_instruction: roundInstruction(ws),
    round: options.round || readRoundState(ws, options),
    export: exportStatus(ws),
    facts: { exe_exists: exeExists, content_ready: contentExists, content_count: counts.contentCount, enabled_modules: counts.enabledModules, tests, compile_ok: compileOk, build_ok: buildOk, shot_count: shots.length, last_restore_at: restoredAt },
  }
}

/** 推进「回退后自动重新打包」：跑完后尽量截图并记进截图归属索引；失败把原因写进 rebuild.json。 */
export async function serviceRebuild(workspace, options = {}) {
  const ws = resolveWorkspace(workspace)
  const record = readRebuildRecord(ws)
  if (!record || !record.job_id || record.done) return record
  let job
  try { job = readJob(ws, record.job_id) } catch (error) {
    record.done = true
    record.status = 'failed'
    record.error = `找不到重新打包的记录：${errText(error)}`
    writeRebuildRecord(ws, record)
    return record
  }
  if (job.status === 'queued' || job.status === 'running') return record
  if (job.status === 'passed') {
    record.status = 'passed'
    record.done = true
    record.finished_ms = Date.now()
    try {
      const project = readProject(ws)
      const stamp = new Date().toISOString().replace(/[:.]/g, '-')
      const relOutput = `.game-harness/previews/survivor-rebuild-${stamp}.png`
      const shotRes = await (options.deps && typeof options.deps.captureShot === 'function' ? options.deps.captureShot(relOutput, { ws, project }) : captureSurvivorShot(ws, project, relOutput))
      if (shotRes && shotRes.ok === true) {
        const ver = latestVersion(ws)
        const snap = latestSnapshot(ws)
        recordPreview(ws, { file: relOutput, version_seq: ver ? ver.seq : null, snapshot_seq: snap ? snap.seq : null })
        record.shot = relOutput
      } else {
        record.shot = null
        record.shot_detail = (shotRes && shotRes.detail) || '没截到图'
      }
    } catch (error) {
      record.shot_detail = `截图失败：${errText(error)}`
    }
    writeRebuildRecord(ws, record)
    return record
  }
  record.status = 'failed'
  record.done = true
  record.error = `打包任务${job.status === 'timed_out' ? '超时了' : '没成功'}`
  writeRebuildRecord(ws, record)
  return record
}

function startRebuildAfterRestore(ctx) {
  const ws = ctx.ws
  try {
    const project = readProject(ws)
    const unityProject = unityProjectPath(project, ws)
    if (!fs.existsSync(path.join(unityProject, 'ProjectSettings', 'ProjectVersion.txt'))) {
      const reason = '工程目录不完整，暂时没法自动重新打包；让 AI 重新搭一次工程再打包。'
      writeRebuildRecord(ws, { job_id: null, started_ms: Date.now(), status: 'unavailable', done: true, reason, error: null, shot: null })
      return { job_id: null, reason }
    }
    const detection = detectEngines({ projectEditorPath: project.editor_path })
    if (!detection.unity || !detection.unity.selected) {
      const reason = '没找到 Unity 编辑器，暂时没法自动重新打包；装好 Unity 后让 AI 重新打包。'
      writeRebuildRecord(ws, { job_id: null, started_ms: Date.now(), status: 'unavailable', done: true, reason, error: null, shot: null })
      return { job_id: null, reason }
    }
    const spec = buildPresetCommand(project, ws, 'unity_build_windows')
    const job = startJob(ws, spec)
    const record = { job_id: job.id, started_ms: Date.now(), status: 'running', done: false, error: null, shot: null }
    writeRebuildRecord(ws, record)
    return { job_id: job.id, reason: null }
  } catch (error) {
    return { job_id: null, reason: `自动重新打包没启动起来：${errText(error)}` }
  }
}

function createLauncher(workspace, options = {}) {
  const ws = resolveWorkspace(workspace)
  let current = null

  function target() {
    if (options.launchCommand) {
      return { command: options.launchCommand.command, args: options.launchCommand.args || [], label: '测试程序', cwd: ws, isTest: true }
    }
    const project = readProject(ws)
    const exe = studioExePath(ws, project)
    if (!fs.existsSync(exe)) return null
    return { command: exe, args: [], label: exe, cwd: path.dirname(exe), isTest: false }
  }

  function view() {
    if (!current) return { active: false, started_ms: null, finished_ms: null, elapsed_ms: 0, minutes: null, exit_code: null, error: null, label: null }
    const end = current.finished_ms || Date.now()
    const duration = Math.max(0, end - current.started_ms)
    return {
      active: !current.finished_ms,
      started_ms: current.started_ms,
      finished_ms: current.finished_ms || null,
      elapsed_ms: duration,
      minutes: Math.round(duration / 6000) / 10,
      exit_code: current.exit_code,
      error: current.error,
      label: current.label,
    }
  }

  function start() {
    const info = target()
    if (!info) {
      return { ok: false, message: '还没有打包好的游戏可以试玩。先让 AI 打包一次，再来点“试玩”。' }
    }
    if (current && !current.finished_ms && current.child) {
      return { ok: true, already: true, launch: view() }
    }
    const startedMs = Date.now()
    current = { started_ms: startedMs, label: info.label, child: null, finished_ms: null, exit_code: null, error: null }
    try {
      const child = spawn(info.command, info.args, { cwd: info.cwd, stdio: 'ignore' })
      current.child = child
      child.on('error', error => {
        current.error = errText(error)
        current.child = null
        if (!current.finished_ms) current.finished_ms = Date.now()
      })
      child.on('exit', code => {
        current.child = null
        if (!current.finished_ms) current.finished_ms = Date.now()
        current.exit_code = code === null || code === undefined ? null : code
      })
    } catch (error) {
      current.error = errText(error)
      current.finished_ms = Date.now()
    }
    return { ok: true, already: false, launch: view() }
  }

  function stop() {
    if (current && current.child) {
      try { current.child.kill() } catch { /* 已经退出了 */ }
      current.child = null
    }
  }

  return { start, view, stop }
}

function sendJson(res, status, payload) {
  if (res.headersSent) { try { res.end() } catch { /* ignore */ } return }
  const body = JSON.stringify(payload)
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(body)
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = ''
    req.on('data', chunk => {
      raw += chunk
      if (raw.length > 1_000_000) { reject(new Error('请求内容太大了')); req.destroy() }
    })
    req.on('end', () => {
      if (!raw.trim()) { resolve({}); return }
      try {
        const data = JSON.parse(raw)
        resolve(data && typeof data === 'object' && !Array.isArray(data) ? data : {})
      } catch {
        reject(new Error('请求内容不是合法的 JSON'))
      }
    })
    req.on('error', reject)
  })
}

function doctorReport(workspace) {
  const ws = resolveWorkspace(workspace)
  const project = readProject(ws)
  const detection = detectEngines({ projectEditorPath: project.editor_path })
  const unityProject = unityProjectPath(project, ws)
  const versionFile = path.join(unityProject, 'ProjectSettings', 'ProjectVersion.txt')
  const exe = studioExePath(ws, project)
  const unityOk = !!(detection.unity && detection.unity.selected)
  const items = [
    { key: 'node', label: 'Node 环境', ok: true, hint: `Node ${process.version}` },
    { key: 'editor', label: 'Unity 编辑器', ok: unityOk, hint: unityOk ? `${detection.unity.selected.version} · ${detection.unity.selected.path}` : '没找到。请先安装 Unity Hub，并在里面装好 Unity 编辑器' },
    { key: 'project', label: '游戏工程', ok: fs.existsSync(versionFile), hint: fs.existsSync(versionFile) ? unityProject : '工程目录不完整，让 AI 重新搭一次' },
    { key: 'build', label: '能运行的包', ok: fs.existsSync(exe), hint: fs.existsSync(exe) ? exe : '还没打包过，让 AI 打包一次' },
  ]
  return { ok: items.every(item => item.ok), items }
}

async function handleRequest(ctx, req, res) {
  const url = new URL(req.url || '/', 'http://127.0.0.1')
  const pathname = url.pathname
  const method = (req.method || 'GET').toUpperCase()

  if (method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(renderStudioPage())
    return
  }

  if (method === 'GET' && pathname === '/api/state') {
    await serviceRebuild(ctx.ws)
    const state = buildStudioState(ctx.ws, ctx.launcher, { round: ctx.round.view() })
    state.rebuild = (() => {
      const record = readRebuildRecord(ctx.ws)
      if (!record) return state.rebuild
      if (!record.job_id) return { running: false, job_id: null, status: record.status || 'unavailable', error: record.error || null, shot: record.shot || null, reason: record.reason || null }
      try {
        const job = readJob(ctx.ws, record.job_id)
        return { running: job.status === 'queued' || job.status === 'running', job_id: record.job_id, status: job.status, error: record.error || null, shot: record.shot || null, reason: record.reason || null }
      } catch {
        return { ...state.rebuild, error: record.error || null }
      }
    })()
    sendJson(res, 200, state)
    return
  }

  if (method === 'GET' && pathname === '/api/snapshots') {
    const snapshots = listSnapshots(ctx.ws).map(item => ({
      seq: item.seq, created_at: item.created_at, reason: item.reason, summary: item.summary || '',
      file_count: item.file_count, bytes: item.bytes, parent: item.parent ?? null,
    }))
    const versions = [...listVersions(ctx.ws)].sort((a, b) => a.seq - b.seq).map(v => ({
      seq: v.seq, title: v.title, summary: v.summary, created_at: v.created_at, snapshot_id: v.snapshot_id, playtest_id: v.playtest_id || null,
    }))
    sendJson(res, 200, { ok: true, snapshots, versions })
    return
  }

  if (method === 'POST' && pathname === '/api/snapshots/restore') {
    const body = await readJsonBody(req)
    const seq = Number(body.seq)
    if (!Number.isInteger(seq) || seq < 1) {
      sendJson(res, 400, { ok: false, message: '要回到哪一版？请给一个正整数编号。' })
      return
    }
    const result = restoreSnapshot(ctx.ws, seq)
    const beforeSeq = result && result.before ? result.before.seq : null
    const rebuildStart = startRebuildAfterRestore(ctx)
    sendJson(res, 200, {
      ok: true,
      restored_seq: seq,
      before_seq: beforeSeq,
      file_count: result ? result.file_count : null,
      message: `已经回到第 ${seq} 版。回退前的内容自动存成了第 ${beforeSeq} 份存档，不会丢；刚才的试玩记录也随这一版收进了那份存档里。`,
      rebuild_job_id: rebuildStart.job_id,
      rebuild_reason: rebuildStart.reason,
    })
    return
  }

  if (method === 'POST' && pathname === '/api/playtests') {
    const body = await readJsonBody(req)
    const before = listPlaytests(ctx.ws)
    const record = appendPlaytestRecord(ctx.ws, {
      fun: body.fun,
      minutes: body.minutes,
      stuck: body.stuck,
      bored: body.bored,
      wish: body.wish,
      note: body.note,
      build_label: body.build_label,
    })
    const prev = before.length ? before[before.length - 1] : null
    sendJson(res, 200, {
      ok: true,
      playtest: record,
      compare: {
        fun_before: prev ? prev.fun : null,
        fun_after: record.fun,
        delta: prev ? record.fun - prev.fun : null,
      },
    })
    return
  }

  if (method === 'POST' && pathname === '/api/launch') {
    const state = buildStudioState(ctx.ws, ctx.launcher)
    if (state.stale.build) {
      sendJson(res, 409, {
        ok: false,
        message: state.rebuild && state.rebuild.running
          ? '这一版正在重新打包，打包好才能试玩。请先重新打包。'
          : '这一版还没重新打包，打包好才能试玩。请先重新打包。',
        stale: state.stale,
      })
      return
    }
    const result = ctx.launcher.start()
    sendJson(res, result.ok ? 200 : 409, result)
    return
  }

  if (method === 'GET' && pathname === '/api/doctor') {
    sendJson(res, 200, doctorReport(ctx.ws))
    return
  }

  if (method === 'POST' && pathname === '/api/inbox') {
    const body = await readJsonBody(req)
    const text = String(body.text === undefined || body.text === null ? '' : body.text).trim().slice(0, 2000)
    if (!text) {
      sendJson(res, 400, { ok: false, message: '先说一句想让游戏变成什么样吧。' })
      return
    }
    const kind = body.kind === 'fix' ? 'fix' : 'say'
    let added
    try { added = appendInboxEntry(ctx.ws, text, kind) } catch (error) {
      sendJson(res, 400, { ok: false, message: errText(error) })
      return
    }
    sendJson(res, 200, {
      ok: true,
      count: added.count,
      entry: added.entry,
      instruction: roundInstruction(ctx.ws),
      message: kind === 'fix' ? '已记下：请 AI 先修上次的问题。' : `已记下：${text}`,
    })
    return
  }

  if (method === 'POST' && pathname === '/api/round/run') {
    const result = ctx.round.start()
    if (!result.ok) {
      sendJson(res, result.status || 409, { ok: false, message: result.message, round: result.round })
      return
    }
    sendJson(res, 200, result)
    return
  }

  if (method === 'POST' && pathname === '/api/export') {
    try {
      const result = exportBuild(ctx.ws)
      sendJson(res, 200, result)
    } catch (error) {
      const status = error && error.code === 'EXPORT_NO_BUILD' ? 409 : 400
      sendJson(res, status, { ok: false, message: errText(error) })
    }
    return
  }

  if (method === 'POST' && pathname === '/api/export/open') {
    sendJson(res, 200, openExportsFolder(ctx.ws))
    return
  }

  if (method === 'GET' && pathname === '/api/shot') {
    const which = url.searchParams.get('which') === 'previous' ? 'previous' : 'latest'
    const project = readProject(ctx.ws)
    const versions = [...listVersions(ctx.ws)].sort((a, b) => a.seq - b.seq)
    const versionNumber = versions.length ? versions[versions.length - 1].seq : 0
    const pickSet = selectStudioShots(ctx.ws, versionNumber)
    const pick = pickSet[which]
    const restoredAt = lastRestoreAt(ctx.ws)
    if (!pick || !(pick.mtime_ms > restoredAt)) {
      sendJson(res, 404, { ok: false, message: '还没有这一张截图' })
      return
    }
    let bytes
    try { bytes = fs.readFileSync(pick.abs) } catch {
      sendJson(res, 404, { ok: false, message: '截图文件不见了' })
      return
    }
    res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' })
    res.end(bytes)
    return
  }

  sendJson(res, 404, { ok: false, message: '没有这个地址' })
}

export function openBrowser(url) {
  try {
    if (process.platform === 'win32') {
      spawn('rundll32', ['url.dll,FileProtocolHandler', url], { stdio: 'ignore', detached: true }).unref()
    } else if (process.platform === 'darwin') {
      spawn('open', [url], { stdio: 'ignore', detached: true }).unref()
    } else {
      spawn('xdg-open', [url], { stdio: 'ignore', detached: true }).unref()
    }
  } catch { /* 打不开浏览器不算错：地址会打印在终端里 */ }
}

/**
 * 启动 studio。options: { port=0, host='127.0.0.1', open=true, launchCommand? }
 * 返回 { url, port, server, close() }。
 */
export async function startStudio(workspace, options = {}) {
  const ws = resolveWorkspace(workspace)
  readProject(ws) // 不是 Game Harness 项目就先报错，别起一个空壳页面
  const host = options.host || '127.0.0.1'
  const port = options.port === undefined || options.port === null ? 0 : Number(options.port)
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error(`端口号不对：${JSON.stringify(options.port)}`)
  const launcher = createLauncher(ws, options)
  const round = createRoundManager(ws, { timeoutMs: options.timeoutMs !== undefined ? options.timeoutMs : options.roundTimeoutMs, env: options.env })
  const ctx = { ws, launcher, round }

  const server = http.createServer((req, res) => {
    handleRequest(ctx, req, res).catch(error => {
      sendJson(res, 400, { ok: false, message: errText(error) })
    })
  })

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, () => resolve())
  })
  const actualPort = server.address().port
  const url = `http://${host}:${actualPort}/`
  if (options.open !== false) openBrowser(url)

  let closed = false
  return {
    url,
    port: actualPort,
    server,
    launchView: () => launcher.view(),
    close: () => new Promise(resolve => {
      if (closed) { resolve(); return }
      closed = true
      launcher.stop()
      round.close()
      if (typeof server.closeAllConnections === 'function') server.closeAllConnections()
      server.close(() => resolve())
    }),
  }
}
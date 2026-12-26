/**
 * Studio v1.1：本机 127.0.0.1 上的多项目本地工作台（零第三方依赖，Node 原生 http + 单页静态 HTML）。
 *
 * 启动：
 *   - 不带 --workspace：项目首页（#/），项目发现根目录默认 ~/Documents/GameHarnessGames，可用 --root 覆盖；
 *   - 带 --workspace <dir>：直接打开该项目，并兼容旧 API（不带 ws 的请求落到它）。
 *
 * 安全：
 *   - 只监听 127.0.0.1；
 *   - 项目内 API 通过 ?ws=<绝对路径> 指定项目（绑定模式下可省略）；
 *   - ws 必须等于启动时绑定的项目、位于最近打开列表，或位于 root 下且是有效 Game Harness 项目，否则 403；
 *   - 不提供删除项目目录的接口；最近列表只读写 ~/.game-harness/studio-recent.json。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { spawn, spawnSync } from 'node:child_process'
import { resolveWorkspace, readProject, harnessDir, initProject, updateProject } from './harness.mjs'
import { detectEngines, unityProjectPath, buildPresetCommand } from './engines.mjs'
import { listSnapshots, restoreSnapshot, lastRestoreAt, latestSnapshot } from './snapshots.mjs'
import { listVersions, listPlaytests, appendPlaytestRecord, latestVersion } from './playtests.mjs'
import { listJobs, readJob, readJobLog, startJob } from './jobs.mjs'
import { renderStudioPage } from './studio-page.mjs'
import { validateSurvivorContentFile } from './survivor-content.mjs'
import { validateTowerContentFile, TOWER_CONTENT_REL } from './tower-content.mjs'
import { detectWorkspaceTemplate } from './templates.mjs'
import { readPreviewIndex, captureSurvivorShot, recordPreview, shotCreatedMs } from './previews.mjs'
import { countPendingInbox, appendInboxEntry, roundInstruction, listPendingInbox } from './inbox.mjs'
import { exportBuild, exportStatus, openExportsFolder, exportDir } from './export.mjs'
import {
  createRoundManager, readRoundState, resolveAiCommand, splitCommandLine, findExecutable,
  DEFAULT_AI_COMMAND, AI_UNAVAILABLE_MESSAGE,
} from './round-run.mjs'
import { SCAFFOLD_TEMPLATES, scaffoldUnityProject } from './scaffold.mjs'
import {
  applyMcpConfigs, clientTargets, mcpEntry, inspectMcpConfig, isClientInstalled,
  loadManifest, REPO_ROOT,
} from './setup.mjs'

export const STUDIO_SHORTCUTS = ['太难了', '太简单了', '加个新东西', '挺好']

export const STUDIO_TEMPLATE_CARDS = [
  { id: 'survivor', name: '割草幸存者', description: '俯视角自动攻击 + 波次 + 升级三选一，5 分钟一局。' },
  { id: 'tower', name: '塔防', description: '俯视 2D 网格塔防：固定路径 + 3 种塔 + 5 波敌人，建塔守基地。' },
  { id: 'grid', name: '格子肉鸽', description: '走格子、选升级、打下一层；2D 规则原型。' },
  { id: 'rollball', name: '3D 滚球', description: '3D 物理滚球：控制小球滚动、收集目标并避开障碍。' },
]

const TEMPLATE_LABELS = {
  survivor: '割草幸存者',
  tower: '塔防',
  grid: '格子肉鸽',
  rollball: '3D 滚球',
}

const TEMPLATE_DEFAULTS = {
  survivor: {
    genre: '俯视角割草幸存者',
    core_loop: 'WASD 走位躲怪 → 武器自动攻击最近的敌人 → 捡经验球升级三选一 → 活过 5 分钟',
  },
  tower: {
    genre: '俯视角 2D 网格塔防',
    core_loop: '花金币在路边建塔 → 拦住固定路径上的敌人 → 守过 5 波',
  },
  grid: {
    genre: '格子肉鸽',
    core_loop: '走格子、选升级、打下一层',
  },
  rollball: {
    genre: '3D 物理滚球',
    core_loop: '控制小球滚动、收集目标并避开障碍',
  },
}

const MODE_CHOICES = [
  { value: 'guided', label: '引导模式', description: '按项目检查点推进；一次聚焦一个待办。' },
  { value: 'free', label: '自由模式', description: '放宽流程限制，可自由架构与并行；完成记录仍要可回查。' },
]
const MODE_LABELS = Object.fromEntries(MODE_CHOICES.map(item => [item.value, item.label]))
const MAX_RECENT = 20

// 只把这些预设的运行当作「能编译 / 测试 / 能打包」的依据（编辑器桥的临时动作不算）。
const RUN_PRESETS = ['unity_compile', 'unity_editmode_tests', 'unity_playmode_tests', 'unity_build_windows']
const STUDIO_JOB_PRESETS = ['unity_editmode_tests', 'unity_build_windows']

class StudioHttpError extends Error {
  constructor(status, message, code = 'STUDIO_ERROR') {
    super(message)
    this.name = 'StudioHttpError'
    this.status = status
    this.code = code
  }
}

function errText(error) {
  return error && error.message ? error.message : String(error)
}

function nowIso() {
  return new Date().toISOString()
}

function writeJsonAtomic(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`
  fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
  fs.renameSync(tmp, file)
}

function pathKey(value) {
  const resolved = path.resolve(String(value))
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved
}

function samePath(a, b) {
  if (!a || !b) return false
  return pathKey(a) === pathKey(b)
}

function isInsideDir(root, target) {
  const relative = path.relative(path.resolve(root), path.resolve(target))
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative)
}

function isInsideDirReal(root, target) {
  if (!isInsideDir(root, target)) return false
  try {
    let probe = path.resolve(target)
    const tail = []
    while (!fs.existsSync(probe)) {
      const parent = path.dirname(probe)
      if (parent === probe) break
      tail.unshift(path.basename(probe))
      probe = parent
    }
    const realRoot = fs.existsSync(root) ? fs.realpathSync(root) : path.resolve(root)
    const realTarget = fs.existsSync(probe) ? path.join(fs.realpathSync(probe), ...tail) : path.resolve(target)
    return isInsideDir(realRoot, realTarget)
  } catch {
    return false
  }
}

// ---------- 最近打开（~/.game-harness/studio-recent.json，绝对路径数组） ----------

export function studioRecentFile(home = os.homedir()) {
  return path.join(home, '.game-harness', 'studio-recent.json')
}

export function readRecentProjects(home = os.homedir()) {
  let data
  try { data = JSON.parse(fs.readFileSync(studioRecentFile(home), 'utf8')) } catch { return [] }
  const raw = Array.isArray(data) ? data : (data && Array.isArray(data.recent) ? data.recent : [])
  const seen = new Set()
  const list = []
  for (const item of raw) {
    if (typeof item !== 'string' || !item.trim()) continue
    const abs = item.trim()
    if (!path.isAbsolute(abs)) continue
    const key = pathKey(abs)
    if (seen.has(key)) continue
    seen.add(key)
    list.push(path.resolve(abs))
    if (list.length >= MAX_RECENT) break
  }
  return list
}

function writeRecentProjects(home, list) {
  const seen = new Set()
  const clean = []
  for (const item of Array.isArray(list) ? list : []) {
    if (typeof item !== 'string' || !path.isAbsolute(item)) continue
    const key = pathKey(item)
    if (seen.has(key)) continue
    seen.add(key)
    clean.push(path.resolve(item))
    if (clean.length >= MAX_RECENT) break
  }
  writeJsonAtomic(studioRecentFile(home), clean)
  return clean
}

export function addRecentProject(home, workspace) {
  const abs = path.resolve(workspace)
  const next = [abs, ...readRecentProjects(home).filter(item => !samePath(item, abs))]
  return writeRecentProjects(home, next)
}

export function removeRecentProject(home, workspace) {
  const abs = path.resolve(workspace)
  const next = readRecentProjects(home).filter(item => !samePath(item, abs))
  return writeRecentProjects(home, next)
}

// ---------- 项目发现与元数据 ----------

export function inspectProjectDir(dir, options = {}) {
  const abs = path.resolve(String(dir))
  let stat = null
  try { stat = fs.statSync(abs) } catch { stat = null }
  const exists = !!(stat && stat.isDirectory())
  const projectFile = path.join(abs, '.game-harness', 'project.json')
  let data = null
  let valid = false
  let error = null
  if (!exists) {
    error = '路径不存在'
  } else if (!fs.existsSync(projectFile)) {
    error = '缺少 .game-harness/project.json'
  } else {
    try {
      const parsed = JSON.parse(fs.readFileSync(projectFile, 'utf8'))
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        data = parsed
        valid = true
      } else {
        error = 'project.json 格式无效'
      }
    } catch {
      error = 'project.json 无法解析'
    }
  }
  let template = null
  let versionNumber = 0
  if (valid) {
    try { template = detectWorkspaceTemplate(abs, data) } catch { template = null }
    try {
      versionNumber = listVersions(abs).reduce((max, item) => Math.max(max, Number(item.seq) || 0), 0)
    } catch { versionNumber = 0 }
  }
  let mtimeMs = exists && stat ? stat.mtimeMs : 0
  for (const file of [projectFile, path.join(abs, '.game-harness', 'versions.json')]) {
    try { mtimeMs = Math.max(mtimeMs, fs.statSync(file).mtimeMs) } catch { /* ignore */ }
  }
  return {
    path: abs,
    name: valid && typeof data.name === 'string' && data.name.trim() ? data.name.trim() : path.basename(abs),
    exists,
    valid,
    broken: !valid,
    recent: options.recent === true,
    template,
    template_label: template ? (TEMPLATE_LABELS[template] || template) : (valid ? '未识别模板' : '不可用'),
    version_number: versionNumber,
    mtime_ms: mtimeMs,
    mtime: mtimeMs ? new Date(mtimeMs).toISOString() : null,
    error,
  }
}

export function listProjects(home, root) {
  const recentList = readRecentProjects(home)
  const recentKeys = new Set()
  const ordered = []
  for (const item of recentList) {
    const key = pathKey(item)
    recentKeys.add(key)
    const info = inspectProjectDir(item, { recent: true })
    if (!info.exists) info.error = '路径不存在'
    ordered.push(info)
  }
  const discovered = []
  if (fs.existsSync(root)) {
    let entries = []
    try { entries = fs.readdirSync(root, { withFileTypes: true }) } catch { entries = [] }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      const dir = path.join(root, entry.name)
      if (!fs.existsSync(path.join(dir, '.game-harness', 'project.json'))) continue
      if (recentKeys.has(pathKey(dir))) continue
      discovered.push(inspectProjectDir(dir, { recent: false }))
    }
  }
  discovered.sort((a, b) => (b.mtime_ms - a.mtime_ms) || a.path.localeCompare(b.path))
  return { root, recent: recentList, projects: [...ordered, ...discovered] }
}

function validateProjectName(raw) {
  const name = String(raw === undefined || raw === null ? '' : raw).trim() || '我的游戏'
  if (name.length > 120) throw new StudioHttpError(400, '项目名过长（上限 120 字符）。', 'INVALID_NAME')
  if (/[\u0000-\u001f<>:"/\\|?*]/.test(name)) {
    throw new StudioHttpError(400, '项目名不能包含路径字符：< > : " / \\ | ? * 或控制字符。', 'INVALID_NAME')
  }
  if (name === '.' || name === '..' || /[. ]$/.test(name)) {
    throw new StudioHttpError(400, '项目名不能是 . 或 ..，也不能以点或空格结尾。', 'INVALID_NAME')
  }
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(name)) {
    throw new StudioHttpError(400, '项目名不能使用 Windows 保留设备名。', 'INVALID_NAME')
  }
  return name
}

// ---------- 基础工具与截图 ----------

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
    if (!isInsideDir(ws, abs)) continue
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
    id: pt.id, seq: pt.seq, created_at: pt.created_at, minutes: pt.minutes,
    stuck: pt.stuck || '', bored: pt.bored || '', wish: pt.wish || '', note: pt.note || '', build_label: pt.build_label || '',
  }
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
      if (!template) template = 'tower'
    } else if (fs.existsSync(gridFile)) {
      contentExists = true
      if (!template) template = 'grid'
    }
  } catch { count = 0 }
  return { contentCount: count, template, contentExists }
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

function deriveNextSteps({ exeExists, stale, version, pendingCount }) {
  const steps = []
  if (!exeExists) steps.push({ key: 'no_build', text: '还没有 Windows 构建，去“构建与导出”运行构建。', action: 'builds' })
  else if (stale.build) steps.push({ key: 'stale_build', text: '当前构建早于最近一次回退，需要重新构建。', action: 'builds' })
  if (stale.tests) steps.push({ key: 'stale_tests', text: '测试未通过或早于最近一次回退，需要重新运行测试。', action: 'builds' })
  if (stale.shots) steps.push({ key: 'stale_shots', text: '当前版本还没有有效预览截图，需要重新截图。', action: 'preview' })
  if (!version) steps.push({ key: 'no_version', text: '还没有版本记录。', action: 'ai' })
  if (pendingCount > 0) steps.push({ key: 'inbox_pending', text: `有 ${pendingCount} 条待处理意见。`, action: 'ai' })
  if (!steps.length) steps.push({ key: 'clear', text: '当前没有待处理提示。' })
  return steps
}

/**
 * 组装 /api/state 的全部内容。每次请求都重新读盘，保证页面永远看到当前真实状态。
 * options: { serviceRebuild?: boolean, round?: object, wsParam?: string }。
 */
export function buildStudioState(workspace, launcher, options = {}) {
  const opts = options || {}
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
  const pendingInboxItems = listPendingInbox(ws).map(entry => ({ id: entry.id, at: entry.at, kind: entry.kind, text: entry.text }))
  const pendingCount = pendingInboxItems.length

  const unityProject = unityProjectPath(project, ws)
  const exePath = studioExePath(ws, project)
  const exeExists = fs.existsSync(exePath)
  const counts = contentCounts(ws, project)
  const contentExists = counts.contentExists
  const templateId = counts.template || null

  const runJobs = jobs.filter(job => RUN_PRESETS.includes(job.preset)).sort((a, b) => jobTime(b) - jobTime(a))
  const newestRun = runJobs[0] || null
  const latestTestRun = runJobs.find(job => job.preset === 'unity_editmode_tests' || job.preset === 'unity_playmode_tests') || null
  const latestTestsJob = runJobs.find(job => (job.preset === 'unity_editmode_tests' || job.preset === 'unity_playmode_tests') && job.tests) || null
  const latestBuildRun = runJobs.find(job => job.preset === 'unity_build_windows') || null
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
  const restore = computeRestoreTarget(versions, snapshots)
  const launch = launcher ? launcher.view() : { active: false, started_ms: null, finished_ms: null, elapsed_ms: 0, minutes: null, exit_code: null, error: null }
  const exportInfo = exportStatus(ws)
  const jobTimestamp = job => (job && (job.finished_at || job.started_at)) || null
  const latestTestFact = latestTestRun
    ? {
        job_id: latestTestRun.id,
        status: latestTestRun.status,
        at: jobTimestamp(latestTestRun),
        passed: latestTestRun.tests ? Number(latestTestRun.tests.passed) || 0 : null,
        total: latestTestRun.tests ? Number(latestTestRun.tests.total) || 0 : null,
      }
    : null
  const latestBuildFact = latestBuildRun
    ? { job_id: latestBuildRun.id, status: latestBuildRun.status, at: jobTimestamp(latestBuildRun) }
    : null
  const latestPreviewFact = shotPick.latest
    ? { version_seq: versionNumber || null, file: shotPick.latest.rel, created_at: shotPick.latest.created_at || null }
    : null

  const makeShotUrl = (which, item) => {
    if (!item) return null
    const params = new URLSearchParams()
    params.set('which', which)
    params.set('v', String(Math.round(item.mtime_ms)))
    if (opts.wsParam) params.set('ws', opts.wsParam)
    return `/api/shot?${params.toString()}`
  }
  const shotMeta = (item) => {
    if (!item) return null
    return {
      file: item.rel,
      mtime_ms: item.mtime_ms,
      version_seq: Number.isInteger(item.version_seq) ? item.version_seq : (versionNumber || null),
      snapshot_seq: Number.isInteger(item.snapshot_seq) ? item.snapshot_seq : null,
      created_at: item.created_at || new Date(item.mtime_ms).toISOString(),
    }
  }

  const nextSteps = deriveNextSteps({ exeExists, stale, version, pendingCount })
  const mode = project.mode || 'guided'

  return {
    ok: true,
    workspace: ws,
    game: { name: project.name || '我的游戏', genre: project.genre || '', core_loop: project.core_loop || '' },
    project: {
      name: project.name || '我的游戏',
      genre: project.genre || '',
      core_loop: project.core_loop || '',
      mode,
      mode_label: MODE_LABELS[mode] || '引导模式',
      template: templateId,
      template_label: templateId ? (TEMPLATE_LABELS[templateId] || templateId) : '未识别模板',
      created_at: project.created_at || null,
      updated_at: project.updated_at || null,
    },
    template: templateId,
    template_label: templateId ? (TEMPLATE_LABELS[templateId] || templateId) : '未识别模板',
    mode,
    mode_label: MODE_LABELS[mode] || '引导模式',
    version: version ? { seq: version.seq, title: version.title, summary: [...version.summary], created_at: version.created_at, snapshot_id: version.snapshot_id || null } : null,
    version_number: versionNumber,
    changes: version ? version.summary.slice(0, 3) : [],
    last_playtest: slimPlaytest(lastPt),
    playtest_count: playtests.length,
    playtests: playtests.map(slimPlaytest),
    confidence,
    stale,
    rebuild,
    restores: typeof opts.restores === 'number' ? opts.restores : undefined,
    last_restore_at: restoredAt,
    shots: {
      latest: makeShotUrl('latest', shotPick.latest),
      previous: makeShotUrl('previous', shotPick.previous),
      latest_meta: shotMeta(shotPick.latest),
      previous_meta: shotMeta(shotPick.previous),
      count: shots.length,
      from_index: shotPick.from_index === true,
    },
    restore,
    launch,
    error,
    shortcuts: [...STUDIO_SHORTCUTS],
    inbox_count: pendingCount,
    inbox_pending: pendingInboxItems,
    ai_instruction: roundInstruction(ws),
    round: opts.round || readRoundState(ws, opts),
    export: exportInfo,
    next_steps: nextSteps,
    facts: {
      exe_exists: exeExists,
      content_ready: contentExists,
      content_count: counts.contentCount,
      tests,
      compile_ok: compileOk,
      build_ok: buildOk,
      shot_count: shots.length,
      last_restore_at: restoredAt,
      version_number: versionNumber,
      latest_test: latestTestFact,
      latest_build: latestBuildFact,
      latest_preview: latestPreviewFact,
      exportable: exportInfo.ready === true,
    },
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

function startRebuildAfterRestore(workspace) {
  const ws = resolveWorkspace(workspace)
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

// ---------- 每项目运行时（启动游戏 + AI 回合） ----------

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

function runtimeFor(ctx, ws) {
  const key = pathKey(ws)
  let runtime = ctx.runtimes.get(key)
  if (!runtime) {
    const launchCommand = ctx.boundWorkspace && samePath(ws, ctx.boundWorkspace) ? ctx.options.launchCommand : null
    const launcher = createLauncher(ws, { launchCommand })
    const round = createRoundManager(ws, { timeoutMs: ctx.timeoutMs, env: ctx.env })
    runtime = { ws, launcher, round }
    ctx.runtimes.set(key, runtime)
  }
  return runtime
}

// ---------- 环境与设置 ----------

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

function aiConfigPath(ws) {
  return path.join(harnessDir(ws), 'studio', 'ai.json')
}

function readAiConfig(ws) {
  const file = aiConfigPath(ws)
  if (!fs.existsSync(file)) return { file, exists: false, valid: true, raw: null, command: null, error: null }
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { file, exists: true, valid: false, raw: null, command: null, error: 'ai.json 必须是一个 JSON 对象' }
    }
    let command = null
    if (Object.prototype.hasOwnProperty.call(raw, 'command')) {
      if (typeof raw.command === 'string') command = raw.command.trim()
      else if (Array.isArray(raw.command) && raw.command.every(item => typeof item === 'string')) command = raw.command.map(item => item.trim()).filter(Boolean)
      else return { file, exists: true, valid: false, raw, command: null, error: 'ai.json 的 command 必须是字符串或字符串数组' }
    }
    return { file, exists: true, valid: true, raw, command, error: null }
  } catch (error) {
    return { file, exists: true, valid: false, raw: null, command: null, error: `ai.json 不是合法 JSON（${errText(error)}）` }
  }
}

function buildAiCommandInfo(ws, env) {
  const info = readAiConfig(ws)
  const resolved = resolveAiCommand(ws, { env })
  const commandText = Array.isArray(info.command) ? info.command.join(' ') : (typeof info.command === 'string' ? info.command : '')
  return {
    file: '.game-harness/studio/ai.json',
    exists: info.exists,
    valid: info.valid,
    error: info.error || null,
    command: info.valid ? info.command : null,
    command_text: info.valid ? commandText : '',
    env_name: 'GH_AI_CMD',
    env_override: !!(env && typeof env.GH_AI_CMD === 'string' && env.GH_AI_CMD.trim()),
    default_command: DEFAULT_AI_COMMAND,
    effective_source: resolved.source || 'default',
    effective_command: resolved.raw || '',
    available: resolved.ok === true,
    unavailable_message: resolved.ok ? null : (resolved.message || AI_UNAVAILABLE_MESSAGE),
  }
}

function readConfiguredWorkspace(file, serverName) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'))
    const servers = data && data.mcpServers && typeof data.mcpServers === 'object' && !Array.isArray(data.mcpServers) ? data.mcpServers : {}
    const entry = servers[serverName]
    if (!entry || typeof entry !== 'object') return { has_server: false, workspace: null }
    const args = Array.isArray(entry.args) ? entry.args.map(String) : []
    const idx = args.indexOf('--workspace')
    if (idx >= 0 && typeof args[idx + 1] === 'string' && args[idx + 1].trim()) {
      return { has_server: true, workspace: path.resolve(args[idx + 1]) }
    }
    return { has_server: true, workspace: null }
  } catch {
    return { has_server: false, workspace: null }
  }
}

function inspectSettingsClients(ws, ctx) {
  const manifest = ctx.manifest
  const serverName = (manifest.mcp && manifest.mcp.server_name) || 'game-harness'
  const entry = mcpEntry(ctx.repoRoot, manifest, ws)
  const targets = clientTargets({ home: ctx.home, env: ctx.env, manifest })
  return targets.map(target => {
    const installed = isClientInstalled(target, { home: ctx.home, env: ctx.env, platform: process.platform })
    if (target.kind === 'mcp_json') {
      const inspection = inspectMcpConfig(target.config, serverName, entry)
      const configured = readConfiguredWorkspace(target.config, serverName)
      const points = configured.workspace ? samePath(configured.workspace, ws) : false
      let message = ''
      if (inspection.status === 'current') message = '已指向当前项目'
      else if (inspection.status === 'needs_write') message = points ? '配置需要更新' : (configured.workspace ? `当前指向：${configured.workspace}` : '已有配置，但未指向当前项目')
      else if (inspection.status === 'invalid') message = inspection.message || '配置文件格式无效'
      else message = '还没有配置文件'
      return {
        id: target.id,
        name: target.name,
        kind: target.kind,
        installed,
        config_path: target.config,
        detect_path: target.detect,
        config_status: inspection.status,
        configured_workspace: configured.workspace,
        points_to_current: points,
        message,
      }
    }
    return {
      id: target.id,
      name: target.name,
      kind: target.kind,
      installed,
      config_path: null,
      detect_path: target.detect,
      config_status: 'plugin',
      configured_workspace: null,
      points_to_current: null,
      message: '通过官方插件命令接入；配置文件由 DeepSeek Harness 管理。',
    }
  })
}

export function buildStudioSettings(workspace, ctx) {
  const ws = resolveWorkspace(workspace)
  const project = readProject(ws)
  const mode = project.mode || 'guided'
  let template = null
  try { template = detectWorkspaceTemplate(ws, project) } catch { template = null }
  return {
    ok: true,
    workspace: ws,
    project: {
      name: project.name || '我的游戏',
      path: ws,
      mode,
      mode_label: MODE_LABELS[mode] || '引导模式',
      template,
      template_label: template ? (TEMPLATE_LABELS[template] || template) : '未识别模板',
    },
    doctor: doctorReport(ws),
    ai_clients: inspectSettingsClients(ws, ctx),
    ai_bind: {
      repo_root: ctx.repoRoot,
      server_name: (ctx.manifest.mcp && ctx.manifest.mcp.server_name) || 'game-harness',
      note: '只在点击按钮时写入已检测到客户端的配置；修改前自动备份，已一致时不重复写入。',
    },
    ai_command: buildAiCommandInfo(ws, ctx.env),
    mode: {
      current: mode,
      label: MODE_LABELS[mode] || '引导模式',
      choices: MODE_CHOICES.map(item => ({ ...item })),
    },
  }
}

function saveAiCommand(ws, body) {
  const file = aiConfigPath(ws)
  const existing = readAiConfig(ws)
  if (existing.exists && !existing.valid) {
    throw new StudioHttpError(409, `当前 .game-harness/studio/ai.json 无效（${existing.error}），拒绝保存，原文件未改动。`, 'AI_CONFIG_INVALID')
  }
  if (!body || !Object.prototype.hasOwnProperty.call(body, 'command')) {
    throw new StudioHttpError(400, '请提供 command 字段。', 'INVALID_INPUT')
  }
  let command
  if (typeof body.command === 'string') {
    const trimmed = body.command.trim()
    command = trimmed ? trimmed : null
    if (trimmed.length > 2000) throw new StudioHttpError(400, 'command 过长（上限 2000 字符）。', 'INVALID_INPUT')
  } else if (Array.isArray(body.command) && body.command.every(item => typeof item === 'string')) {
    const list = body.command.map(item => item.trim()).filter(Boolean)
    if (list.join(' ').length > 2000) throw new StudioHttpError(400, 'command 过长（上限 2000 字符）。', 'INVALID_INPUT')
    command = list.length ? list : null
  } else {
    throw new StudioHttpError(400, 'command 必须是字符串或字符串数组。', 'INVALID_INPUT')
  }
  const data = existing.raw && typeof existing.raw === 'object' && !Array.isArray(existing.raw) ? { ...existing.raw } : {}
  if (command === null) delete data.command
  else data.command = command
  data.schema = 1
  data.updated_at = nowIso()
  writeJsonAtomic(file, data)
  return { ok: true, command, message: command ? '已保存 AI 命令。' : '已清空自定义命令，恢复默认命令。' }
}

function quoteShellArg(value) {
  const text = String(value)
  if (/^[A-Za-z0-9_./:\\-]+$/.test(text) && !/\s/.test(text)) return text
  return `"${text.replace(/"/g, '\\"')}"`
}

function testAiCommand(ws, ctx, commandInput) {
  let commandText = ''
  let source = 'draft'
  if (commandInput !== undefined && commandInput !== null) {
    if (typeof commandInput === 'string') commandText = commandInput.trim()
    else if (Array.isArray(commandInput) && commandInput.every(item => typeof item === 'string')) commandText = commandInput.join(' ')
    else throw new StudioHttpError(400, 'command 必须是字符串或字符串数组。', 'INVALID_INPUT')
  }
  if (!commandText) {
    const resolved = resolveAiCommand(ws, { env: ctx.env })
    if (!resolved.ok && !resolved.argv) {
      return { ok: false, exit_code: null, output: '', command: resolved.raw || '', message: resolved.message || AI_UNAVAILABLE_MESSAGE }
    }
    if (resolved.raw && typeof resolved.raw === 'string') commandText = resolved.raw
    else if (Array.isArray(resolved.command)) commandText = resolved.command.join(' ')
    else commandText = resolved.command || ''
    source = resolved.source || 'effective'
  }
  const argv = splitCommandLine(commandText)
  if (!argv.length) {
    return { ok: false, exit_code: null, output: '', command: commandText, message: 'AI 命令为空。' }
  }
  let executable = findExecutable(argv[0], ctx.env)
  if (!executable && argv.length > 1) {
    // 路径里有空格且没加引号时，尝试把前几段拼回一个可执行文件路径。
    for (let i = 2; i <= argv.length; i += 1) {
      const candidate = argv.slice(0, i).join(' ')
      const found = findExecutable(candidate, ctx.env)
      if (found) {
        executable = found
        argv.splice(0, i, candidate)
        break
      }
    }
  }
  if (!executable) {
    return { ok: false, exit_code: null, output: '', command: commandText, message: `找不到命令：${argv[0]}（可以检查拼写或 PATH）。` }
  }
  const fullCommand = [...argv, '--version'].map(quoteShellArg).join(' ')
  const started = Date.now()
  const res = spawnSync(fullCommand, [], {
    cwd: ws,
    env: ctx.env,
    shell: true,
    encoding: 'utf8',
    timeout: 8000,
    windowsHide: true,
  })
  const output = `${res.stdout || ''}${res.stderr || ''}`.trim()
  const exitCode = typeof res.status === 'number' ? res.status : null
  const ok = res.error ? false : exitCode === 0
  const message = res.error
    ? `测试失败：${errText(res.error)}`
    : ok ? '命令可以运行（--version 返回 0）。' : `命令返回退出码 ${exitCode === null ? '未知' : exitCode}。`
  return {
    ok,
    exit_code: exitCode,
    output: output.slice(0, 4000),
    command: commandText,
    source,
    duration_ms: Date.now() - started,
    message,
  }
}

// ---------- 任务 / AI 回合 / 导出 只读列表 ----------

function parseIsoMs(value) {
  const t = Date.parse(String(value || '').replace(/\//g, '-'))
  return Number.isFinite(t) ? t : null
}

function slimJob(job) {
  const startedMs = parseIsoMs(job.started_at)
  const finishedMs = job.finished_at ? parseIsoMs(job.finished_at) : null
  let elapsed = null
  if (startedMs !== null) {
    const end = finishedMs !== null ? finishedMs : (job.status === 'running' || job.status === 'queued' ? Date.now() : startedMs)
    elapsed = Math.max(0, end - startedMs)
  }
  return {
    id: job.id,
    preset: job.preset,
    label: job.label || job.preset,
    status: job.status,
    started_at: job.started_at || null,
    finished_at: job.finished_at || null,
    elapsed_ms: elapsed,
    exit_code: job.exit_code === undefined ? null : job.exit_code,
    error: job.error || '',
    tests: job.tests
      ? { passed: Number(job.tests.passed) || 0, failed: Number(job.tests.failed) || 0, total: Number(job.tests.total) || 0, result: job.tests.result || '' }
      : null,
  }
}

function listExportHistory(ws) {
  const dir = exportDir(ws)
  const entries = []
  if (fs.existsSync(dir)) {
    let names = []
    try { names = fs.readdirSync(dir) } catch { names = [] }
    for (const name of names) {
      if (!/\.zip$/i.test(name)) continue
      const abs = path.join(dir, name)
      try {
        const stat = fs.statSync(abs)
        if (!stat.isFile()) continue
        entries.push({
          name,
          relative: `exports/${name}`,
          bytes: stat.size,
          mtime_ms: stat.mtimeMs,
          mtime: new Date(stat.mtimeMs).toISOString(),
          path: abs,
        })
      } catch { /* ignore */ }
    }
  }
  entries.sort((a, b) => (b.mtime_ms - a.mtime_ms) || b.name.localeCompare(a.name))
  return entries
}

function tailText(file, maxLines = 40) {
  try {
    const text = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')
    const lines = text.split('\n')
    return lines.slice(-maxLines).join('\n')
  } catch {
    return ''
  }
}

function parseRoundLog(text) {
  const value = (name) => {
    const matches = [...text.matchAll(new RegExp(`^${name}:\\s*(.*)$`, 'gm'))]
    return matches.length ? matches[matches.length - 1][1].trim() : null
  }
  const numberOrNull = (name) => {
    const raw = value(name)
    if (raw === null || raw === '' || raw === '(null)' || raw === 'null') return null
    const n = Number(raw)
    return Number.isFinite(n) ? n : null
  }
  const missingRaw = value('missing_steps')
  let missing = []
  if (missingRaw && missingRaw !== '(none)') {
    missing = missingRaw.split('|').map(item => item.trim()).filter(Boolean)
  }
  return {
    started_at: value('started_at'),
    finished_at: value('finished_at'),
    elapsed_ms: numberOrNull('elapsed_ms'),
    exit_code: numberOrNull('exit_code'),
    timed_out: value('timed_out') === 'true',
    ok: value('ok') === 'true',
    has_ok_field: value('ok') !== null,
    missing_steps: missing,
    version_plus_one: value('version_plus_one') === 'true' ? true : (value('version_plus_one') === 'false' ? false : null),
    before_version: numberOrNull('before_version'),
    after_version: numberOrNull('after_version'),
    inbox_cleared: value('inbox_cleared') === 'true' ? true : (value('inbox_cleared') === 'false' ? false : null),
  }
}

export function listRoundHistory(workspace, roundView = null) {
  const ws = resolveWorkspace(workspace)
  const dir = path.join(harnessDir(ws), 'studio', 'rounds')
  if (!fs.existsSync(dir)) return []
  let entries = []
  try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { entries = [] }
  const rounds = []
  const runningId = roundView && roundView.running ? roundView.id : null
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const id = entry.name
    const roundDir = path.join(dir, id)
    const logFile = path.join(roundDir, 'run.log')
    const promptFile = path.join(roundDir, 'prompt.md')
    let logText = ''
    try { logText = fs.readFileSync(logFile, 'utf8') } catch { logText = '' }
    let promptText = ''
    try { promptText = fs.readFileSync(promptFile, 'utf8') } catch { promptText = '' }
    let stat = null
    try { stat = fs.statSync(roundDir) } catch { stat = null }
    const parsed = parseRoundLog(logText)
    const isRunning = !!(runningId && id === runningId)
    let status
    if (isRunning) status = 'running'
    else if (!parsed.finished_at) status = 'incomplete'
    else if (parsed.timed_out) status = 'timed_out'
    else if (parsed.has_ok_field ? parsed.ok : parsed.missing_steps.length === 0) status = 'passed'
    else status = 'failed'
    const statusLabel = { running: '运行中', passed: '已完成', failed: '失败', timed_out: '超时', incomplete: '未完成' }[status] || status
    const startedAt = parsed.started_at || (stat ? new Date(stat.mtimeMs).toISOString() : '')
    const startedMs = parseIsoMs(startedAt)
    let elapsedMs = parsed.elapsed_ms
    if (elapsedMs === null && startedMs !== null) {
      const endMs = parsed.finished_at ? parseIsoMs(parsed.finished_at) : (isRunning ? Date.now() : null)
      if (endMs !== null) elapsedMs = Math.max(0, endMs - startedMs)
    }
    let versionIncremented = parsed.version_plus_one
    if (versionIncremented === null && parsed.before_version !== null && parsed.after_version !== null) {
      versionIncremented = parsed.after_version === parsed.before_version + 1
    }
    if (versionIncremented === null) versionIncremented = false
    const logPath = `.game-harness/studio/rounds/${id}/run.log`
    const promptPath = `.game-harness/studio/rounds/${id}/prompt.md`
    rounds.push({
      id,
      started_at: startedAt,
      finished_at: parsed.finished_at || null,
      elapsed_ms: elapsedMs,
      status,
      status_label: statusLabel,
      ok: parsed.has_ok_field ? parsed.ok : status === 'passed',
      timed_out: parsed.timed_out,
      exit_code: parsed.exit_code,
      missing_steps: parsed.missing_steps,
      has_missing_steps: parsed.missing_steps.length > 0,
      version_incremented: versionIncremented,
      before_version: parsed.before_version,
      after_version: parsed.after_version,
      prompt_path: promptPath,
      log_path: logPath,
      prompt_excerpt: promptText ? (promptText.length > 1600 ? `${promptText.slice(0, 1600)}\n…` : promptText) : '',
      prompt_chars: promptText.length,
      log_tail: tailText(logFile, 40),
      _sortMs: startedMs || (stat ? stat.mtimeMs : 0),
    })
  }
  rounds.sort((a, b) => b._sortMs - a._sortMs)
  return rounds.map(({ _sortMs, ...rest }) => rest)
}

function versionShotUrl(ws, versionSeq) {
  const params = new URLSearchParams()
  params.set('which', 'version')
  params.set('version', String(versionSeq))
  params.set('ws', ws)
  return `/api/shot?${params.toString()}`
}

function listPreviewFiles(ws) {
  const index = readPreviewIndex(ws)
  const out = []
  if (Array.isArray(index)) {
    for (const entry of index) {
      const rel = String(entry.file || '').replace(/\\/g, '/')
      if (!rel) continue
      const abs = path.resolve(ws, ...rel.split('/'))
      if (!isInsideDir(ws, abs) || !fs.existsSync(abs)) continue
      out.push({
        file: rel,
        abs,
        version_seq: Number.isInteger(entry.version_seq) ? entry.version_seq : null,
        snapshot_seq: Number.isInteger(entry.snapshot_seq) ? entry.snapshot_seq : null,
        created_at: entry.created_at || '',
        order: shotCreatedMs(entry),
      })
    }
  }
  for (const shot of collectScreenshots(ws)) {
    if (!out.some(item => item.file === shot.rel)) {
      out.push({ file: shot.rel, abs: shot.abs, version_seq: null, snapshot_seq: null, created_at: '', order: shot.mtime_ms })
    }
  }
  out.sort((a, b) => (b.order - a.order) || a.file.localeCompare(b.file))
  return out
}

// ---------- HTTP 请求处理 ----------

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
      if (raw.length > 1_000_000) {
        reject(new StudioHttpError(413, '请求内容太大了', 'BODY_TOO_LARGE'))
        req.destroy()
      }
    })
    req.on('end', () => {
      if (!raw.trim()) { resolve({}); return }
      try {
        const data = JSON.parse(raw)
        resolve(data && typeof data === 'object' && !Array.isArray(data) ? data : {})
      } catch {
        reject(new StudioHttpError(400, '请求内容不是合法的 JSON', 'INVALID_JSON'))
      }
    })
    req.on('error', reject)
  })
}

function resolveRequestWorkspace(ctx, url) {
  const raw = url.searchParams.get('ws')
  if (raw !== null && String(raw).trim()) {
    const value = String(raw).trim()
    if (!path.isAbsolute(value)) {
      throw new StudioHttpError(403, '工作区路径必须是绝对路径。', 'WS_FORBIDDEN')
    }
    const ws = path.resolve(value)
    if (ctx.boundWorkspace && samePath(ws, ctx.boundWorkspace)) return ws
    const recent = readRecentProjects(ctx.home)
    if (recent.some(item => samePath(item, ws))) return ws
    if (isInsideDirReal(ctx.root, ws) && fs.existsSync(path.join(ws, '.game-harness', 'project.json'))) return ws
    throw new StudioHttpError(403, '无权访问这个工作区：只能打开最近列表中的项目，或项目根目录下的项目。', 'WS_FORBIDDEN')
  }
  if (ctx.boundWorkspace) return ctx.boundWorkspace
  throw new StudioHttpError(400, '缺少 ws 参数；请从项目首页选择项目。', 'WS_REQUIRED')
}

function errorStatus(error) {
  if (error instanceof StudioHttpError) return error.status
  if (error && error.code === 'NOT_FOUND') return 404
  if (error && error.code === 'JOB_LOCKED') return 409
  return 400
}

function createProject(ctx, body) {
  const name = validateProjectName(body && body.name)
  const template = typeof body.template === 'string' ? body.template : ''
  if (!STUDIO_TEMPLATE_CARDS.some(item => item.id === template) || !SCAFFOLD_TEMPLATES[template]) {
    throw new StudioHttpError(400, `模板必须是 ${STUDIO_TEMPLATE_CARDS.map(item => item.id).join(' / ')} 之一。`, 'INVALID_TEMPLATE')
  }
  let dirInput = body && typeof body.dir === 'string' ? body.dir.trim() : ''
  let target
  if (dirInput) {
    target = path.isAbsolute(dirInput) ? path.resolve(dirInput) : path.resolve(ctx.root, dirInput)
  } else {
    target = path.join(ctx.root, name)
  }
  if (samePath(target, ctx.root) || !isInsideDir(ctx.root, target)) {
    throw new StudioHttpError(400, `存放目录必须位于项目根目录内：${ctx.root}`, 'DIR_OUTSIDE_ROOT')
  }
  if (fs.existsSync(target)) {
    throw new StudioHttpError(409, `目标目录已存在：${target}。请换一个项目名或存放目录（不会覆盖任何文件）。`, 'DIR_EXISTS')
  }
  try { fs.mkdirSync(ctx.root, { recursive: true }) } catch (error) {
    throw new StudioHttpError(400, `无法创建项目根目录：${errText(error)}`, 'ROOT_CREATE_FAILED')
  }
  if (!isInsideDirReal(ctx.root, target)) {
    throw new StudioHttpError(400, `存放目录必须位于项目根目录内：${ctx.root}`, 'DIR_OUTSIDE_ROOT')
  }
  const defaults = TEMPLATE_DEFAULTS[template] || { genre: '', core_loop: '' }
  try {
    initProject(target, {
      name,
      genre: defaults.genre,
      core_loop: defaults.core_loop,
      target_slice_minutes: 10,
    })
    scaffoldUnityProject(target, { template })
  } catch (error) {
    try { fs.rmSync(target, { recursive: true, force: true }) } catch { /* ignore cleanup failure */ }
    throw error
  }
  addRecentProject(ctx.home, target)
  return { ok: true, workspace: target, project: inspectProjectDir(target, { recent: true }), message: `已创建项目「${name}」。` }
}

function openExistingProject(ctx, body) {
  const raw = body && typeof body.path === 'string' ? body.path.trim() : (body && typeof body.workspace === 'string' ? body.workspace.trim() : '')
  if (!raw) throw new StudioHttpError(400, '请提供项目目录路径。', 'INVALID_INPUT')
  const candidate = path.isAbsolute(raw) ? path.resolve(raw) : path.resolve(ctx.root, raw)
  if (!fs.existsSync(candidate)) throw new StudioHttpError(400, `目录不存在：${candidate}`, 'NOT_FOUND')
  let stat = null
  try { stat = fs.statSync(candidate) } catch { stat = null }
  if (!stat || !stat.isDirectory()) throw new StudioHttpError(400, `不是目录：${candidate}`, 'NOT_FOUND')
  if (!fs.existsSync(path.join(candidate, '.game-harness', 'project.json'))) {
    throw new StudioHttpError(400, '不是 Game Harness 项目：缺少 .game-harness/project.json。', 'NOT_A_PROJECT')
  }
  try {
    readProject(candidate)
  } catch (error) {
    throw new StudioHttpError(400, `不是有效的 Game Harness 项目：${errText(error)}`, 'NOT_A_PROJECT')
  }
  addRecentProject(ctx.home, candidate)
  return { ok: true, workspace: candidate, project: inspectProjectDir(candidate, { recent: true }), message: '已打开项目。' }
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

  // ---- 全局：项目首页 / 新建 / 打开 / 移除最近 ----
  if (method === 'GET' && pathname === '/api/projects') {
    const info = listProjects(ctx.home, ctx.root)
    sendJson(res, 200, {
      ok: true,
      root: ctx.root,
      root_exists: fs.existsSync(ctx.root),
      recent: info.recent,
      projects: info.projects,
      templates: STUDIO_TEMPLATE_CARDS,
      bound_workspace: ctx.boundWorkspace || null,
    })
    return
  }

  if (method === 'POST' && pathname === '/api/projects') {
    const body = await readJsonBody(req)
    const result = createProject(ctx, body)
    sendJson(res, 201, result)
    return
  }

  if (method === 'POST' && pathname === '/api/projects/open') {
    const body = await readJsonBody(req)
    const result = openExistingProject(ctx, body)
    sendJson(res, 200, result)
    return
  }

  if (method === 'POST' && pathname === '/api/projects/recent/remove') {
    const body = await readJsonBody(req)
    if (!body || typeof body.path !== 'string' || !body.path.trim()) {
      throw new StudioHttpError(400, '请提供要移除的项目路径。', 'INVALID_INPUT')
    }
    removeRecentProject(ctx.home, body.path)
    const info = listProjects(ctx.home, ctx.root)
    sendJson(res, 200, { ok: true, recent: info.recent, projects: info.projects })
    return
  }

  // ---- 项目内 API：统一校验 ws ----
  const ws = resolveRequestWorkspace(ctx, url)

  if (method === 'GET' && pathname === '/api/state') {
    const runtime = runtimeFor(ctx, ws)
    await serviceRebuild(ws)
    const state = buildStudioState(ws, runtime.launcher, { round: runtime.round.view(), wsParam: ws })
    state.rebuild = (() => {
      const record = readRebuildRecord(ws)
      if (!record) return state.rebuild
      if (!record.job_id) return { running: false, job_id: null, status: record.status || 'unavailable', error: record.error || null, shot: record.shot || null, reason: record.reason || null }
      try {
        const job = readJob(ws, record.job_id)
        return { running: job.status === 'queued' || job.status === 'running', job_id: record.job_id, status: job.status, error: record.error || null, shot: record.shot || null, reason: record.reason || null }
      } catch {
        return { ...state.rebuild, error: record.error || null }
      }
    })()
    sendJson(res, 200, state)
    return
  }

  if (method === 'GET' && pathname === '/api/snapshots') {
    const snapshots = listSnapshots(ws).map(item => ({
      seq: item.seq, created_at: item.created_at, reason: item.reason, summary: item.summary || '',
      file_count: item.file_count, bytes: item.bytes, parent: item.parent ?? null,
    }))
    const playtests = listPlaytests(ws).map(slimPlaytest)
    const previews = listPreviewFiles(ws)
    const versions = [...listVersions(ws)].sort((a, b) => a.seq - b.seq).map(v => ({
      seq: v.seq, title: v.title, summary: v.summary, created_at: v.created_at, snapshot_id: v.snapshot_id, playtest_id: v.playtest_id || null,
      screenshots: previews.filter(item => item.version_seq === v.seq).map(item => ({
        file: item.file, url: versionShotUrl(ws, v.seq), version_seq: item.version_seq, snapshot_seq: item.snapshot_seq, created_at: item.created_at,
      })),
      playtests: playtests.filter(item => item.seq === v.seq),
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
    const result = restoreSnapshot(ws, seq)
    const beforeSeq = result && result.before ? result.before.seq : null
    const rebuildStart = startRebuildAfterRestore(ws)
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
    const record = appendPlaytestRecord(ws, {
      minutes: body.minutes,
      stuck: body.stuck,
      bored: body.bored,
      wish: body.wish,
      note: body.note,
      build_label: body.build_label,
    })
    sendJson(res, 200, { ok: true, playtest: record })
    return
  }

  if (method === 'POST' && pathname === '/api/launch') {
    const runtime = runtimeFor(ctx, ws)
    const state = buildStudioState(ws, runtime.launcher, { round: runtime.round.view() })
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
    const result = runtime.launcher.start()
    sendJson(res, result.ok ? 200 : 409, result)
    return
  }

  if (method === 'GET' && pathname === '/api/doctor') {
    sendJson(res, 200, doctorReport(ws))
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
    try { added = appendInboxEntry(ws, text, kind) } catch (error) {
      sendJson(res, 400, { ok: false, message: errText(error) })
      return
    }
    sendJson(res, 200, {
      ok: true,
      count: added.count,
      entry: added.entry,
      instruction: roundInstruction(ws),
      message: kind === 'fix' ? '已记下：请 AI 先修上次的问题。' : `已记下：${text}`,
    })
    return
  }

  if (method === 'GET' && pathname === '/api/rounds') {
    const runtime = runtimeFor(ctx, ws)
    const view = runtime.round.view()
    const rounds = listRoundHistory(ws, view)
    sendJson(res, 200, {
      ok: true,
      running: view.running === true,
      current_id: view.running ? view.id : null,
      rounds,
    })
    return
  }

  if (method === 'POST' && pathname === '/api/round/run') {
    const runtime = runtimeFor(ctx, ws)
    const result = runtime.round.start()
    if (!result.ok) {
      sendJson(res, result.status || 409, { ok: false, message: result.message, round: result.round })
      return
    }
    sendJson(res, 200, result)
    return
  }

  if (method === 'POST' && pathname === '/api/export') {
    try {
      const result = exportBuild(ws)
      sendJson(res, 200, result)
    } catch (error) {
      const status = error && error.code === 'EXPORT_NO_BUILD' ? 409 : 400
      sendJson(res, status, { ok: false, message: errText(error) })
    }
    return
  }

  if (method === 'POST' && pathname === '/api/export/open') {
    sendJson(res, 200, openExportsFolder(ws))
    return
  }

  if (method === 'GET' && pathname === '/api/exports') {
    const info = exportStatus(ws)
    sendJson(res, 200, { ok: true, ready: info.ready, dir: info.dir, last: info.last, exports: listExportHistory(ws) })
    return
  }

  if (method === 'GET' && pathname === '/api/jobs') {
    const jobs = listJobs(ws, 20).map(slimJob)
    sendJson(res, 200, { ok: true, jobs, running: jobs.filter(job => job.status === 'running' || job.status === 'queued').length })
    return
  }

  if (method === 'POST' && pathname === '/api/jobs/run') {
    const body = await readJsonBody(req)
    const preset = typeof body.preset === 'string' ? body.preset : ''
    if (!STUDIO_JOB_PRESETS.includes(preset)) {
      throw new StudioHttpError(400, `preset 必须是 ${STUDIO_JOB_PRESETS.join(' / ')} 之一。`, 'INVALID_PRESET')
    }
    const project = readProject(ws)
    const spec = buildPresetCommand(project, ws, preset)
    const job = startJob(ws, spec)
    if (job.status === 'failed' && job.error) {
      throw new StudioHttpError(500, `任务启动失败：${job.error}`, 'JOB_START_FAILED')
    }
    sendJson(res, 200, { ok: true, job_id: job.id, job: slimJob(job), message: `已启动任务：${job.label || preset}` })
    return
  }

  if (method === 'GET' && pathname === '/api/shot') {
    const which = url.searchParams.get('which') || 'latest'
    if (which === 'version') {
      const seq = Number(url.searchParams.get('version'))
      if (!Number.isInteger(seq) || seq < 1) {
        sendJson(res, 404, { ok: false, message: '找不到这一版截图' })
        return
      }
      const pick = listPreviewFiles(ws).find(item => item.version_seq === seq && fs.existsSync(item.abs))
      if (!pick) {
        sendJson(res, 404, { ok: false, message: '还没有这一版截图' })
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
    const pickName = which === 'previous' ? 'previous' : 'latest'
    const versions = [...listVersions(ws)].sort((a, b) => a.seq - b.seq)
    const versionNumber = versions.length ? versions[versions.length - 1].seq : 0
    const pickSet = selectStudioShots(ws, versionNumber)
    const pick = pickSet[pickName]
    const restoredAt = lastRestoreAt(ws)
    if (!pick || !(pick.mtime_ms > restoredAt)) {
      sendJson(res, 404, { ok: false, message: '还没有这一张截图' })
      return
    }
    if (!isInsideDir(ws, pick.abs)) {
      sendJson(res, 404, { ok: false, message: '截图文件不在项目目录内' })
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

  if (method === 'GET' && pathname === '/api/settings') {
    sendJson(res, 200, buildStudioSettings(ws, ctx))
    return
  }

  if (method === 'POST' && pathname === '/api/settings/ai') {
    const body = await readJsonBody(req)
    const saved = saveAiCommand(ws, body)
    sendJson(res, 200, { ...saved, ai_command: buildAiCommandInfo(ws, ctx.env) })
    return
  }

  if (method === 'POST' && pathname === '/api/settings/ai/test') {
    const body = await readJsonBody(req)
    const result = testAiCommand(ws, ctx, body && Object.prototype.hasOwnProperty.call(body, 'command') ? body.command : undefined)
    sendJson(res, 200, result)
    return
  }

  if (method === 'POST' && pathname === '/api/settings/mode') {
    const body = await readJsonBody(req)
    const mode = typeof body.mode === 'string' ? body.mode : ''
    if (!MODE_CHOICES.some(item => item.value === mode)) {
      throw new StudioHttpError(400, `mode 必须是 ${MODE_CHOICES.map(item => item.value).join(' / ')} 之一。`, 'INVALID_MODE')
    }
    updateProject(ws, { mode }, { actor: 'user' })
    sendJson(res, 200, {
      ok: true,
      mode,
      label: MODE_LABELS[mode] || mode,
      message: `已切换为${MODE_LABELS[mode] || mode}。`,
    })
    return
  }

  if (method === 'POST' && pathname === '/api/ai/bind') {
    let results
    try {
      results = applyMcpConfigs({
        repoRoot: ctx.repoRoot,
        workspace: ws,
        home: ctx.home,
        env: ctx.env,
        manifest: ctx.manifest,
        yes: true,
      })
    } catch (error) {
      throw new StudioHttpError(400, `写入 MCP 配置失败：${errText(error)}`, 'AI_BIND_FAILED')
    }
    sendJson(res, 200, {
      ok: true,
      results,
      clients: inspectSettingsClients(ws, ctx),
      message: '已处理检测到的 AI 客户端配置；已在界面结果里列出备份与状态。',
    })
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
 * 启动 studio。options: { port=0, open=true, workspace?, root?, home?, launchCommand?, timeoutMs?, env?, repoRoot?, manifest? }
 * 不传 workspace 时启动项目首页；传 workspace 时绑定该项目并兼容旧 API。
 */
export async function startStudio(workspace = null, options = {}) {
  const boundWorkspace = workspace === null || workspace === undefined || String(workspace).trim() === ''
    ? null
    : resolveWorkspace(workspace)
  if (boundWorkspace) readProject(boundWorkspace) // 绑定项目模式下，不是 Game Harness 项目先报错
  const home = options.home || os.homedir()
  const root = path.resolve(options.root || path.join(home, 'Documents', 'GameHarnessGames'))
  const port = options.port === undefined || options.port === null ? 0 : Number(options.port)
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error(`端口号不对：${JSON.stringify(options.port)}`)
  const repoRoot = options.repoRoot || REPO_ROOT
  const manifest = options.manifest || loadManifest(repoRoot)
  const ctx = {
    boundWorkspace,
    root,
    home,
    repoRoot,
    manifest,
    env: options.env || process.env,
    timeoutMs: options.timeoutMs !== undefined ? options.timeoutMs : options.roundTimeoutMs,
    options,
    runtimes: new Map(),
  }

  const server = http.createServer((req, res) => {
    handleRequest(ctx, req, res).catch(error => {
      sendJson(res, errorStatus(error), { ok: false, code: error && error.code ? error.code : undefined, message: errText(error) })
    })
  })

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => resolve())
  })
  const actualPort = server.address().port
  const url = `http://127.0.0.1:${actualPort}/`
  if (options.open !== false) openBrowser(url)

  let closed = false
  return {
    url,
    port: actualPort,
    server,
    root,
    workspace: boundWorkspace,
    launchView: () => {
      if (!boundWorkspace) return { active: false, started_ms: null, finished_ms: null, elapsed_ms: 0, minutes: null, exit_code: null, error: null, label: null }
      return runtimeFor(ctx, boundWorkspace).launcher.view()
    },
    close: () => new Promise(resolve => {
      if (closed) { resolve(); return }
      closed = true
      for (const runtime of ctx.runtimes.values()) {
        try { runtime.launcher.stop() } catch { /* ignore */ }
        try { runtime.round.close() } catch { /* ignore */ }
      }
      if (typeof server.closeAllConnections === 'function') server.closeAllConnections()
      server.close(() => resolve())
    }),
  }
}
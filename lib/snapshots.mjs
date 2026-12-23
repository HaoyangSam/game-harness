/**
 * 工作区快照（存档）与回退 —— 零第三方依赖，Node 22+。
 *
 * 存储：.game-harness/snapshots/<seq>/（只存项目源与账本）
 * 索引：.game-harness/snapshots.json  { schema, next_seq, snapshots: [{seq, created_at, reason, summary, parent, digest, path, file_count, bytes}], restores: [] }
 *
 * 排除大目录与生成物：Library、Temp、Logs、obj、Builds、node_modules、.git、UserSettings 等；
 * .game-harness 下只保留账本（project/tasks/playtests/versions 等），不存 snapshots 自身、jobs、test-results、previews、context、snapshots.json。
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { GameHarnessError, resolveWorkspace, harnessDir } from './harness.mjs'

export const SNAPSHOT_SCHEMA = 1

/** 任意层级遇到这些目录名就整棵跳过（Unity / Node 的大目录与生成物）。 */
export const SNAPSHOT_EXCLUDED_DIRS = new Set([
  'Library', 'Temp', 'Logs', 'obj', 'Builds', 'node_modules', '.git', 'UserSettings',
  'MemoryCaptures', 'Recordings', '.vs', '.idea', '__pycache__', '.gradle', '.pytest_cache',
])

/** .game-harness 下属于“索引/生成物/日志”而不是项目账本的目录。 */
const EXCLUDED_HARNESS_DIRS = new Set(['snapshots', 'previews', 'jobs', 'test-results', 'context', 'studio', 'sim'])
const EXCLUDED_HARNESS_FILES = new Set(['snapshots.json'])

function nowIso() {
  return new Date().toISOString()
}

function padSeq(seq) {
  return String(seq).padStart(4, '0')
}

export function snapshotsRoot(ws) {
  return path.join(harnessDir(ws), 'snapshots')
}

export function snapshotsIndexFile(ws) {
  return path.join(harnessDir(ws), 'snapshots.json')
}

function isExcluded(rel, isDirectory) {
  const segments = rel.split('/')
  const name = segments[segments.length - 1]
  if (isDirectory && SNAPSHOT_EXCLUDED_DIRS.has(name)) return true
  if (segments[0] === '.game-harness' && segments.length >= 2) {
    if (isDirectory && EXCLUDED_HARNESS_DIRS.has(segments[1])) return true
    if (!isDirectory && segments.length === 2 && EXCLUDED_HARNESS_FILES.has(segments[1])) return true
  }
  return false
}

/** 收集工作区里应进快照的文件（相对 posix 路径，已排序）。 */
export function collectSnapshotFiles(rootDir) {
  const out = []
  const walk = (dir, rel) => {
    let entries
    try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
    entries.sort((a, b) => a.name.localeCompare(b.name))
    for (const entry of entries) {
      const childRel = rel ? `${rel}/${entry.name}` : entry.name
      if (isExcluded(childRel, entry.isDirectory())) continue
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full, childRel)
      else if (entry.isFile()) out.push(childRel)
    }
  }
  walk(rootDir, '')
  return out
}

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
}

/** 目录内容摘要：按相对路径排序，对（路径 + 文件 sha256）做 sha256；同时返回文件数与字节数。 */
export function hashTree(rootDir, files = null) {
  const list = files || collectSnapshotFiles(rootDir)
  const hash = crypto.createHash('sha256')
  let bytes = 0
  for (const rel of [...list].sort()) {
    const full = path.join(rootDir, ...rel.split('/'))
    const stat = fs.statSync(full)
    bytes += stat.size
    hash.update(`${rel}\0${sha256File(full)}\n`)
  }
  return { digest: hash.digest('hex'), file_count: list.length, bytes }
}

function readIndex(ws) {
  const file = snapshotsIndexFile(ws)
  if (!fs.existsSync(file)) return { schema: SNAPSHOT_SCHEMA, next_seq: 1, snapshots: [], restores: [] }
  let data
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (error) {
    throw new GameHarnessError(`快照索引损坏：${file}（${error.message}）`, 'SNAPSHOT_INDEX_CORRUPT')
  }
  if (!data || typeof data !== 'object' || !Array.isArray(data.snapshots)) {
    throw new GameHarnessError(`快照索引格式无效：${file}`, 'SNAPSHOT_INDEX_CORRUPT')
  }
  if (!Number.isInteger(data.next_seq) || data.next_seq < 1) {
    data.next_seq = data.snapshots.reduce((max, item) => Math.max(max, Number(item?.seq) || 0), 0) + 1
  }
  if (!Array.isArray(data.restores)) data.restores = []
  data.schema = SNAPSHOT_SCHEMA
  return data
}

function writeIndex(ws, data) {
  const file = snapshotsIndexFile(ws)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`
  fs.writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
  fs.renameSync(tmp, file)
}

function requireWorkspaceProject(ws) {
  const projectFile = path.join(harnessDir(ws), 'project.json')
  if (!fs.existsSync(projectFile)) {
    throw new GameHarnessError('当前 workspace 不是 Game Harness 项目（缺少 .game-harness/project.json）；先调用 game_project_init', 'NOT_FOUND')
  }
}

/** 最近一次回退的毫秒时间戳（旧数据没有 at_ms 时退回解析 at；从未回退返回 0）。 */
export function lastRestoreAt(workspace) {
  const ws = resolveWorkspace(workspace)
  let index
  try { index = readIndex(ws) } catch { return 0 }
  let max = 0
  for (const item of index.restores || []) {
    if (!item) continue
    const ms = Number.isFinite(Number(item.at_ms)) && Number(item.at_ms) > 0
      ? Number(item.at_ms)
      : (Date.parse(String(item.at || '').replace(/\//g, '-')) || 0)
    if (ms > max) max = ms
  }
  return max
}

export function listSnapshots(workspace) {
  const ws = resolveWorkspace(workspace)
  const index = readIndex(ws)
  return [...index.snapshots].sort((a, b) => a.seq - b.seq)
}

export function latestSnapshot(workspace) {
  const list = listSnapshots(workspace)
  return list.length ? list[list.length - 1] : null
}

export function getSnapshot(workspace, seq) {
  const ws = resolveWorkspace(workspace)
  const wanted = Number(seq)
  if (!Number.isInteger(wanted) || wanted < 1) {
    throw new GameHarnessError(`快照编号必须是正整数（收到 ${JSON.stringify(seq)}）`, 'INVALID_INPUT')
  }
  const record = readIndex(ws).snapshots.find(item => item.seq === wanted)
  if (!record) {
    const all = listSnapshots(ws).map(item => item.seq)
    throw new GameHarnessError(
      `找不到第 ${wanted} 版快照${all.length ? `（已有：${all.join(', ')}）` : '（还没有任何快照）'}`,
      'SNAPSHOT_NOT_FOUND',
    )
  }
  return record
}

/**
 * 创建快照。返回 {seq, created_at, reason, summary, parent, digest, path, file_count, bytes}。
 */
export function createSnapshot(workspace, options = {}) {
  const ws = resolveWorkspace(workspace)
  requireWorkspaceProject(ws)
  const index = readIndex(ws)
  const seq = index.next_seq
  const dirName = padSeq(seq)
  const snapshotDir = path.join(snapshotsRoot(ws), dirName)
  const relPath = `.game-harness/snapshots/${dirName}`
  if (fs.existsSync(snapshotDir)) {
    throw new GameHarnessError(`快照目录已存在但索引里没有记录：${snapshotDir}`, 'SNAPSHOT_DIR_CONFLICT')
  }
  const files = collectSnapshotFiles(ws)
  fs.mkdirSync(snapshotDir, { recursive: true })
  let bytes = 0
  for (const rel of files) {
    const from = path.join(ws, ...rel.split('/'))
    const to = path.join(snapshotDir, ...rel.split('/'))
    fs.mkdirSync(path.dirname(to), { recursive: true })
    fs.copyFileSync(from, to)
    bytes += fs.statSync(from).size
  }
  const { digest, file_count: fileCount } = hashTree(snapshotDir, files)
  const previous = [...index.snapshots].sort((a, b) => a.seq - b.seq).pop()
  const record = {
    seq,
    created_at: nowIso(),
    reason: typeof options.reason === 'string' && options.reason.trim() ? options.reason.trim().slice(0, 120) : 'manual',
    summary: typeof options.summary === 'string' ? options.summary.trim().slice(0, 400) : '',
    parent: previous ? previous.seq : null,
    digest,
    path: relPath,
    file_count: fileCount,
    bytes,
  }
  index.snapshots.push(record)
  index.next_seq = seq + 1
  writeIndex(ws, index)
  return record
}

/** 便捷封装：失败不抛错（用于工具/AI 轮次开始前的自动快照，不阻断主流程）。 */
export function autoSnapshot(workspace, options = {}) {
  try {
    return createSnapshot(workspace, options)
  } catch {
    return null
  }
}

function removeFileIfExists(file) {
  try {
    if (fs.existsSync(file)) fs.rmSync(file, { force: true })
  } catch { /* 删除失败会在后续摘要校验里暴露 */ }
}

function pruneEmptyDirs(rootDir, startDir) {
  const root = path.resolve(rootDir)
  const walk = (dir) => {
    let entries
    try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue
      const full = path.join(dir, entry.name)
      walk(full)
    }
    if (path.resolve(dir) === root) return
    try {
      if (fs.readdirSync(dir).length === 0) fs.rmdirSync(dir)
    } catch { /* ignore */ }
  }
  if (fs.existsSync(startDir)) walk(startDir)
}

/**
 * 回退到第 seq 版快照。
 * 顺序：校验目标快照完整性 → 先给当前状态留一份「回退前」快照 → 用快照文件覆盖项目源与账本 → 复算摘要确认一致。
 */
export function restoreSnapshot(workspace, seq, options = {}) {
  const ws = resolveWorkspace(workspace)
  const record = getSnapshot(ws, seq)
  const snapshotDir = path.join(ws, ...record.path.split('/'))
  if (!fs.existsSync(snapshotDir)) {
    throw new GameHarnessError(`第 ${record.seq} 版快照目录丢失：${snapshotDir}`, 'SNAPSHOT_CORRUPT')
  }
  const snapshotFiles = collectSnapshotFiles(snapshotDir)
  const currentDigest = hashTree(snapshotDir, snapshotFiles)
  if (currentDigest.digest !== record.digest) {
    throw new GameHarnessError(
      `第 ${record.seq} 版快照已损坏：内容摘要 ${currentDigest.digest.slice(0, 12)}… 与记录的 ${String(record.digest).slice(0, 12)}… 不一致，已中止回退（当前项目未被改动）`,
      'SNAPSHOT_CORRUPT',
    )
  }

  // 回退前先把当前状态存一份，之后随时可以再退回来。
  const before = createSnapshot(ws, {
    reason: options.reason || `restore:before:${record.seq}`,
    summary: `回退到第 ${record.seq} 版之前自动保存的备份`,
  })

  const currentFiles = collectSnapshotFiles(ws)
  const targetSet = new Set(snapshotFiles)
  for (const rel of currentFiles) {
    if (!targetSet.has(rel)) removeFileIfExists(path.join(ws, ...rel.split('/')))
  }
  for (const rel of snapshotFiles) {
    const from = path.join(snapshotDir, ...rel.split('/'))
    const to = path.join(ws, ...rel.split('/'))
    fs.mkdirSync(path.dirname(to), { recursive: true })
    fs.copyFileSync(from, to)
  }
  pruneEmptyDirs(ws, ws)

  const after = hashTree(ws)
  if (after.digest !== record.digest) {
    throw new GameHarnessError(
      `回退后校验不一致：项目摘要 ${after.digest.slice(0, 12)}… ≠ 第 ${record.seq} 版 ${record.digest.slice(0, 12)}…；回退前状态已保存为第 ${before.seq} 版快照，可手动检查`,
      'SNAPSHOT_RESTORE_MISMATCH',
    )
  }
  const index = readIndex(ws)
  index.restores.push({ seq: record.seq, at: nowIso(), at_ms: Date.now(), before_seq: before.seq })
  writeIndex(ws, index)

  return { restored: record, before, digest: after.digest, file_count: after.file_count, verified: true }
}

export function formatSnapshotList(records) {
  if (!records.length) return '还没有快照。'
  return records.map(item => {
    const stamp = String(item.created_at || '').replace('T', ' ').slice(0, 19)
    const kb = `${Math.max(1, Math.round((item.bytes || 0) / 1024))} KB`
    const parent = item.parent === null || item.parent === undefined ? '—' : `第 ${item.parent} 版`
    return `第 ${item.seq} 版 · ${stamp} · ${item.reason}${item.summary ? ` · ${item.summary}` : ''} · ${item.file_count} 个文件 ${kb} · 上一版 ${parent} · 摘要 ${String(item.digest).slice(0, 12)}`
  }).join('\n')
}

export function formatSnapshotRecord(record) {
  return `第 ${record.seq} 版快照已保存 · ${record.file_count} 个文件 · ${Math.max(1, Math.round((record.bytes || 0) / 1024))} KB · 摘要 ${record.digest.slice(0, 12)}…${record.summary ? ` · ${record.summary}` : ''}`
}
/**
 * 截图绑定：每张自动截图写入 .game-harness/previews/index.json，记录它属于哪一版（version_seq）与哪份快照（snapshot_seq）。
 * 没有 index.json 的老项目仍按文件修改时间兜底。
 */
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { resolveWorkspace, harnessDir } from './harness.mjs'
import { unityProjectPath } from './engines.mjs'

export const PREVIEWS_INDEX_REL = '.game-harness/previews/index.json'

export function previewsIndexFile(workspace) {
  return path.join(harnessDir(resolveWorkspace(workspace)), 'previews', 'index.json')
}

/** 读取索引；文件不存在或损坏时返回 null（调用方退回按 mtime 找图）。 */
export function readPreviewIndex(workspace) {
  const file = previewsIndexFile(workspace)
  if (!fs.existsSync(file)) return null
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (Array.isArray(data)) return data.filter(item => item && typeof item.file === 'string')
    if (data && Array.isArray(data.entries)) return data.entries.filter(item => item && typeof item.file === 'string')
    return null
  } catch {
    return null
  }
}

/** 追加一条截图归属记录：{ file, version_seq, snapshot_seq, created_at }。 */
export function recordPreview(workspace, entry) {
  const ws = resolveWorkspace(workspace)
  const file = previewsIndexFile(ws)
  let list = readPreviewIndex(ws) || []
  const rel = String(entry.file || '').replace(/\\/g, '/')
  if (!rel) return null
  list = list.filter(item => item.file !== rel)
  const record = {
    file: rel,
    version_seq: Number.isInteger(entry.version_seq) ? entry.version_seq : null,
    snapshot_seq: Number.isInteger(entry.snapshot_seq) ? entry.snapshot_seq : null,
    created_at: entry.created_at || new Date().toISOString(),
  }
  list.push(record)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`
  fs.writeFileSync(tmp, `${JSON.stringify(list, null, 2)}\n`, 'utf8')
  fs.renameSync(tmp, file)
  return record
}

/**
 * 直接跑刚打包出来的 GameHarness.exe `-gh-shot <png>`（模板 SurvivorGameApp 支持）。
 * 固定种子绕场跑 15 秒（升级总选第 1 个）后截当前画面并退出，不依赖 Unity 编辑器、不依赖桌面状态。
 */
export async function captureSurvivorShot(workspace, project, relOutput, options = {}) {
  const ws = resolveWorkspace(workspace)
  const exe = path.join(unityProjectPath(project, ws), 'Builds', 'Windows', 'GameHarness.exe')
  if (!fs.existsSync(exe)) return { ok: false, detail: '还没打包出 GameHarness.exe，没东西可截' }
  const absOut = path.resolve(ws, ...relOutput.split('/'))
  fs.mkdirSync(path.dirname(absOut), { recursive: true })
  const logPath = absOut.replace(/\.png$/i, '.log')
  try { if (fs.existsSync(absOut)) fs.rmSync(absOut, { force: true }) } catch { /* 下面用文件是否存在判断 */ }
  try { if (fs.existsSync(logPath)) fs.rmSync(logPath, { force: true }) } catch { /* ignore */ }
  const timeout = options.shot_timeout_ms || 90000
  const result = spawnSync(exe, ['-gh-shot', absOut, '-screen-fullscreen', '0', '-screen-width', '1280', '-screen-height', '720', '-logFile', logPath], {
    timeout,
    encoding: 'utf8',
    windowsHide: false,
  })
  const exists = fs.existsSync(absOut) && fs.statSync(absOut).size > 0
  let logTail = ''
  try {
    if (fs.existsSync(logPath)) {
      const lines = fs.readFileSync(logPath, 'utf8').split(/\r?\n/).map(line => line.trim()).filter(Boolean)
      const hit = lines.filter(line => line.includes('survivor-shot') || line.includes('Exception') || line.includes('Error'))
      logTail = (hit.length ? hit : lines).slice(-2).join(' | ').slice(0, 300)
    }
  } catch { /* ignore */ }
  if (exists) {
    try { if (fs.existsSync(logPath)) fs.rmSync(logPath, { force: true }) } catch { /* ignore */ }
    const kb = Math.max(1, Math.round(fs.statSync(absOut).size / 1024))
    return { ok: true, detail: `截图已存到 ${relOutput}（${kb} KB，游戏自己绕场跑了 15 秒后截的）`, file: relOutput }
  }
  const reason = result.error ? result.error.message : (logTail || `游戏退出码 ${result.status}`)
  return { ok: false, detail: `自动截图没成功：${reason}` }
}

/**
 * 塔防截图：跑刚打包出来的 GameHarness.exe `-gh-shot <png> -gh-shot-mode battle`（模板 TowerGameApp 支持）。
 * 成功由调用方 recordPreview 到 .game-harness/previews/；失败只当跳过，不算这一版失败。
 */
export async function captureTowerShot(workspace, project, relOutput, options = {}) {
  const ws = resolveWorkspace(workspace)
  const exe = path.join(unityProjectPath(project, ws), 'Builds', 'Windows', 'GameHarness.exe')
  if (!fs.existsSync(exe)) return { ok: false, detail: '还没打包出 GameHarness.exe，没东西可截' }
  const absOut = path.resolve(ws, ...relOutput.split('/'))
  fs.mkdirSync(path.dirname(absOut), { recursive: true })
  const logPath = absOut.replace(/\.png$/i, '.log')
  try { if (fs.existsSync(absOut)) fs.rmSync(absOut, { force: true }) } catch { /* 下面用文件是否存在判断 */ }
  try { if (fs.existsSync(logPath)) fs.rmSync(logPath, { force: true }) } catch { /* ignore */ }
  const mode = options.mode || 'battle'
  const timeout = options.shot_timeout_ms || 90000
  const result = spawnSync(exe, ['-gh-shot', absOut, '-gh-shot-mode', mode, '-screen-fullscreen', '0', '-screen-width', '1280', '-screen-height', '720', '-logFile', logPath], {
    timeout,
    encoding: 'utf8',
    windowsHide: false,
  })
  const exists = fs.existsSync(absOut) && fs.statSync(absOut).size > 0
  let logTail = ''
  try {
    if (fs.existsSync(logPath)) {
      const lines = fs.readFileSync(logPath, 'utf8').split(/\r?\n/).map(line => line.trim()).filter(Boolean)
      const hit = lines.filter(line => line.includes('tower-shot') || line.includes('Exception') || line.includes('Error'))
      logTail = (hit.length ? hit : lines).slice(-2).join(' | ').slice(0, 300)
    }
  } catch { /* ignore */ }
  if (exists) {
    try { if (fs.existsSync(logPath)) fs.rmSync(logPath, { force: true }) } catch { /* ignore */ }
    const kb = Math.max(1, Math.round(fs.statSync(absOut).size / 1024))
    return { ok: true, detail: `截图已存到 ${relOutput}（${kb} KB，塔防战斗画面自动截取）`, file: relOutput }
  }
  const reason = result.error ? result.error.message : (logTail || `游戏退出码 ${result.status}`)
  return { ok: false, detail: `自动截图没成功：${reason}` }
}

/** 时间排序键：created_at 解析失败用 0。 */
export function shotCreatedMs(entry) {
  const t = Date.parse(String(entry && entry.created_at || '').replace(/\//g, '-'))
  return Number.isFinite(t) ? t : 0
}

/**
 * 版本收尾时把「上一版期间（晚于上一版 version.created_at）拍的截图」改绑到新版本。
 * 只改 version_seq，snapshot_seq / created_at 保持不变；返回改动条数。
 */
export function rebindPreviewsForVersion(workspace, options = {}) {
  const ws = resolveWorkspace(workspace)
  const file = previewsIndexFile(ws)
  if (!fs.existsSync(file)) return 0
  const fromSeq = Number(options.fromSeq)
  const toSeq = Number(options.toSeq)
  const afterMs = Date.parse(String(options.afterIso || ''))
  if (!Number.isInteger(fromSeq) || !Number.isInteger(toSeq) || !Number.isFinite(afterMs)) return 0
  let raw
  try { raw = JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return 0 }
  const list = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.entries) ? raw.entries : null)
  if (!list) return 0
  let changed = 0
  for (const entry of list) {
    if (!entry || typeof entry.file !== 'string') continue
    if (entry.version_seq !== fromSeq) continue
    if (!(shotCreatedMs(entry) > afterMs)) continue
    entry.version_seq = toSeq
    changed += 1
  }
  if (!changed) return 0
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`
  fs.writeFileSync(tmp, `${JSON.stringify(raw, null, 2)}\n`, 'utf8')
  fs.renameSync(tmp, file)
  return changed
}
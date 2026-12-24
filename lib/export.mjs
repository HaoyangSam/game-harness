/**
 * 「发给朋友」导出（v4）：把 Builds/Windows 整个目录零依赖打成标准 zip，
 * 写到 <workspace>/exports/<游戏名>-第N版.zip，并在压缩包根目录放一份「怎么运行.txt」。
 * 不依赖系统 zip 命令或第三方 npm 包：手写 zip 容器（deflateRawSync + CRC32 + 中央目录 + EOCD）。
 */
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { spawn } from 'node:child_process'
import { resolveWorkspace, readProject, harnessDir } from './harness.mjs'
import { unityProjectPath } from './engines.mjs'
import { listVersions } from './playtests.mjs'

export const EXPORT_SCHEMA = 1

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
    table[n] = c >>> 0
  }
  return table
})()

export function crc32(buffer) {
  let crc = 0xffffffff
  for (let i = 0; i < buffer.length; i++) crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

function dosDateTime(date) {
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date()
  const year = Math.max(1980, d.getFullYear())
  return {
    time: ((d.getHours() & 0x1f) << 11) | ((d.getMinutes() & 0x3f) << 5) | Math.floor(d.getSeconds() / 2),
    date: (((year - 1980) & 0x7f) << 9) | (((d.getMonth() + 1) & 0x0f) << 5) | (d.getDate() & 0x1f),
  }
}

/**
 * 把 [{ name, data, mtime? }] 编码成标准 zip Buffer。文件名强制 UTF-8（通用标志位 bit 11）。
 * 支持 store/deflate 自动选更小者；要求单文件与总大小 < 4GB、条目数 < 65535。
 */
export function buildZip(entries) {
  if (!Array.isArray(entries) || !entries.length) throw new Error('没有可打包的文件')
  if (entries.length > 65535) throw new Error('文件太多，装不进一个 zip')
  const chunks = []
  const central = []
  let offset = 0
  const seen = new Set()
  for (const item of entries) {
    const name = String(item.name || '').replace(/\\/g, '/').replace(/^\/+/, '')
    if (!name || name.split('/').some(part => part === '..' || part === '')) throw new Error(`压缩包里的文件路径不合法：${item.name}`)
    if (seen.has(name)) throw new Error(`压缩包里有重名文件：${name}`)
    seen.add(name)
    const data = Buffer.isBuffer(item.data) ? item.data : Buffer.from(item.data || '')
    if (data.length > 0xffffffff) throw new Error(`文件太大：${name}`)
    const crc = crc32(data)
    let method = 8
    let payload = zlib.deflateRawSync(data, { level: 9 })
    if (payload.length >= data.length) {
      method = 0
      payload = data
    }
    const { time, date } = dosDateTime(item.mtime instanceof Date ? item.mtime : new Date())
    const nameBuf = Buffer.from(name, 'utf8')
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6)
    local.writeUInt16LE(method, 8)
    local.writeUInt16LE(time, 10)
    local.writeUInt16LE(date, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(payload.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    local.writeUInt16LE(0, 28)
    chunks.push(local, nameBuf, payload)
    central.push({ nameBuf, method, time, date, crc, compSize: payload.length, size: data.length, offset })
    offset += local.length + nameBuf.length + payload.length
    if (offset > 0xffffffff) throw new Error('压缩包太大了（超过 4GB）')
  }
  const centralStart = offset
  for (const entry of central) {
    const header = Buffer.alloc(46)
    header.writeUInt32LE(0x02014b50, 0)
    header.writeUInt16LE(20, 4)
    header.writeUInt16LE(20, 6)
    header.writeUInt16LE(0x0800, 8)
    header.writeUInt16LE(entry.method, 10)
    header.writeUInt16LE(entry.time, 12)
    header.writeUInt16LE(entry.date, 14)
    header.writeUInt32LE(entry.crc, 16)
    header.writeUInt32LE(entry.compSize, 20)
    header.writeUInt32LE(entry.size, 24)
    header.writeUInt16LE(entry.nameBuf.length, 28)
    header.writeUInt16LE(0, 30)
    header.writeUInt16LE(0, 32)
    header.writeUInt16LE(0, 34)
    header.writeUInt16LE(0, 36)
    header.writeUInt32LE(0, 38)
    header.writeUInt32LE(entry.offset, 42)
    chunks.push(header, entry.nameBuf)
    offset += header.length + entry.nameBuf.length
  }
  const centralSize = offset - centralStart
  if (offset > 0xffffffff) throw new Error('压缩包太大了（超过 4GB）')
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(0, 4)
  eocd.writeUInt16LE(0, 6)
  eocd.writeUInt16LE(central.length, 8)
  eocd.writeUInt16LE(central.length, 10)
  eocd.writeUInt32LE(centralSize, 12)
  eocd.writeUInt32LE(centralStart, 16)
  eocd.writeUInt16LE(0, 20)
  chunks.push(eocd)
  return Buffer.concat(chunks)
}

export function safeGameName(name) {
  const cleaned = String(name || '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/[. ]+/g, ' ').trim().slice(0, 80)
  return cleaned || '我的游戏'
}

export function exportDir(workspace) {
  return path.join(resolveWorkspace(workspace), 'exports')
}

export function exportRecordFile(workspace) {
  return path.join(harnessDir(resolveWorkspace(workspace)), 'studio', 'export.json')
}

export function readLastExport(workspace) {
  try {
    const data = JSON.parse(fs.readFileSync(exportRecordFile(workspace), 'utf8'))
    if (!data || typeof data !== 'object' || !data.path) return null
    return data
  } catch {
    return null
  }
}

export function buildDirOf(workspace) {
  const ws = resolveWorkspace(workspace)
  try {
    const project = readProject(ws)
    return path.join(unityProjectPath(project, ws), 'Builds', 'Windows')
  } catch {
    return null
  }
}

/** Studio 状态里的导出摘要：ready 看当前有没有打包好的 exe；last 是最近一次导出的 zip。 */
export function exportStatus(workspace) {
  const ws = resolveWorkspace(workspace)
  const buildDir = buildDirOf(ws)
  const ready = !!buildDir && fs.existsSync(path.join(buildDir, 'GameHarness.exe'))
  let last = readLastExport(ws)
  if (last && !fs.existsSync(last.path)) last = null
  return {
    ready,
    dir: exportDir(ws),
    last: last ? { path: last.path, relative: last.relative, name: last.name, seq: last.seq, bytes: last.bytes, created_at: last.created_at } : null,
  }
}

function walkFiles(root) {
  const out = []
  const walk = (dir, rel) => {
    const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))
    for (const entry of entries) {
      const abs = path.join(dir, entry.name)
      const next = rel ? `${rel}/${entry.name}` : entry.name
      if (entry.isDirectory()) walk(abs, next)
      else if (entry.isFile()) out.push({ abs, rel: next })
    }
  }
  walk(root, '')
  return out
}

export function readmeForExport(project, seq) {
  const gameName = project.name || '我的游戏'
  return [
    `怎么运行 · ${gameName}（第 ${seq} 版）`,
    '',
    '1. 先把整个压缩包解压到一个普通文件夹里（不要在压缩包里直接双击）。',
    '2. 双击 GameHarness.exe 就能开始玩。',
    '3. 如果 Windows 弹出蓝色提示，点“更多信息”，再点“仍要运行”。',
    '4. 游戏依赖同目录的 GameHarness_Data 文件夹、UnityPlayer.dll 和 MonoBleedingEdge 等文件，请不要只把 exe 单独拖走。',
    '',
  ].join('\r\n')
}

/** 打包当前 Builds/Windows 到 exports/<游戏名>-第N版.zip。没有打包好的 exe 时抛出 EXPORT_NO_BUILD。 */
export function exportBuild(workspace) {
  const ws = resolveWorkspace(workspace)
  const project = readProject(ws)
  const buildDir = buildDirOf(ws)
  const exe = buildDir ? path.join(buildDir, 'GameHarness.exe') : null
  if (!buildDir || !exe || !fs.existsSync(exe)) {
    const error = new Error('还没有打包好的游戏可以发给朋友。先让 AI 打包一次，再来点“发给朋友”。')
    error.code = 'EXPORT_NO_BUILD'
    throw error
  }
  const versions = listVersions(ws)
  const seq = versions.length ? Math.max(...versions.map(item => item.seq)) : 0
  const files = walkFiles(buildDir)
  const entries = files.map(file => ({
    name: file.rel,
    data: fs.readFileSync(file.abs),
    mtime: fs.statSync(file.abs).mtime,
  }))
  entries.push({ name: '怎么运行.txt', data: Buffer.from(readmeForExport(project, seq), 'utf8'), mtime: new Date() })
  const zip = buildZip(entries)
  const dir = exportDir(ws)
  fs.mkdirSync(dir, { recursive: true })
  const safe = safeGameName(project.name)
  const name = `${safe}-第${seq}版.zip`
  const target = path.join(dir, name)
  const tmp = `${target}.${process.pid}.${Date.now()}.tmp`
  fs.writeFileSync(tmp, zip)
  fs.renameSync(tmp, target)
  const record = {
    schema: EXPORT_SCHEMA,
    path: target,
    relative: `exports/${name}`,
    name,
    game: project.name || '我的游戏',
    seq,
    bytes: zip.length,
    file_count: entries.length,
    created_at: new Date().toISOString(),
  }
  const recordFile = exportRecordFile(ws)
  fs.mkdirSync(path.dirname(recordFile), { recursive: true })
  fs.writeFileSync(recordFile, `${JSON.stringify(record, null, 2)}\n`, 'utf8')
  return {
    ok: true,
    ...record,
    dir,
    message: `已经打包好：exports/${name}（${(zip.length / 1024 / 1024).toFixed(1)} MB，${entries.length} 个文件）。把整个 zip 发给朋友，解压后双击 GameHarness.exe 就能玩。`,
  }
}

/** 打开 exports 文件夹（Windows 资源管理器 / macOS Finder / Linux 文件管理器）。 */
export function openExportsFolder(workspace) {
  const dir = exportDir(workspace)
  fs.mkdirSync(dir, { recursive: true })
  try {
    if (process.platform === 'win32') {
      spawn('explorer.exe', [dir], { stdio: 'ignore', detached: true }).unref()
    } else if (process.platform === 'darwin') {
      spawn('open', [dir], { stdio: 'ignore', detached: true }).unref()
    } else {
      spawn('xdg-open', [dir], { stdio: 'ignore', detached: true }).unref()
    }
  } catch { /* 打不开文件夹不算失败：路径已返回 */ }
  return { ok: true, path: dir, message: `导出文件夹：${dir}` }
}
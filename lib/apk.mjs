/**
 * Read-only APK static inventory (no decompilation, no unpacking of protected
 * resources, no extraction of game assets or code).
 *
 * Supports:
 * - APK/ZIP central directory listing (including Zip64)
 * - Android binary AndroidManifest.xml basics (package, version, SDK, permissions)
 * - Engine fingerprints (Unity IL2CPP/Mono, Cocos2d-x, Flutter, React Native, Unreal, Godot)
 * - Unity ScriptingAssemblies.json names, global-metadata.dat header version
 * - Asset/native-library size statistics
 *
 * It never extracts bundled game assets, never calls il2cpp dumpers, and never
 * bypasses licensing/ads/DRM.
 */
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import crypto from 'node:crypto'
import { Readable } from 'node:stream'
import { GameHarnessError } from './harness.mjs'

const EOCD_SIG = 0x06054b50
const ZIP64_LOCATOR_SIG = 0x07064b50
const ZIP64_EOCD_SIG = 0x06064b50
const CD_SIG = 0x02014b50
const LOCAL_SIG = 0x04034b50

const MAX_CENTRAL_DIRECTORY_BYTES = 64 * 1024 * 1024
const MAX_ENTRY_COUNT = 200000
const DEFAULT_MAX_ENTRY_BYTES = 64 * 1024 * 1024
const HARD_MAX_ENTRY_BYTES = 128 * 1024 * 1024
const STREAM_CHUNK_BYTES = 64 * 1024

function normalizeMaxBytes(maxBytes) {
  if (maxBytes === undefined || maxBytes === null || maxBytes === Infinity) return DEFAULT_MAX_ENTRY_BYTES
  if (typeof maxBytes !== 'number' || !Number.isFinite(maxBytes) || maxBytes <= 0) return DEFAULT_MAX_ENTRY_BYTES
  return Math.min(Math.floor(maxBytes), HARD_MAX_ENTRY_BYTES)
}

function apkError(message, code) {
  return new GameHarnessError(message, code)
}

function readExact(fd, length, position) {
  if (length <= 0) return Buffer.alloc(0)
  const buffer = Buffer.allocUnsafe(length)
  let read = 0
  while (read < length) {
    const n = fs.readSync(fd, buffer, read, length - read, position + read)
    if (n <= 0) throw apkError(`APK 读取意外结束（需要 ${length} 字节，位置 ${position}）`, 'APK_TRUNCATED')
    read += n
  }
  return buffer
}

function parseZip64Extra(extra) {
  let p = 0
  while (p + 4 <= extra.length) {
    const id = extra.readUInt16LE(p)
    const size = extra.readUInt16LE(p + 2)
    const start = p + 4
    const end = start + size
    if (end > extra.length) break
    if (id === 0x0001) {
      const out = {}
      let q = start
      if (q + 8 <= end) { out.uncompressedSize = Number(extra.readBigUInt64LE(q)); q += 8 }
      if (q + 8 <= end) { out.compressedSize = Number(extra.readBigUInt64LE(q)); q += 8 }
      if (q + 8 <= end) { out.localOffset = Number(extra.readBigUInt64LE(q)); q += 8 }
      return out
    }
    p = end
  }
  return {}
}

function openApkArchive(filePath) {
  const fd = fs.openSync(filePath, 'r')
  try {
    const stat = fs.fstatSync(fd)
    const tailLength = Math.min(stat.size, 65557)
    const tailPos = stat.size - tailLength
    const tail = readExact(fd, tailLength, tailPos)
    let eocdRel = -1
    for (let i = tail.length - 22; i >= 0; i--) {
      if (tail.readUInt32LE(i) !== EOCD_SIG) continue
      const commentLen = tail.readUInt16LE(i + 20)
      if (i + 22 + commentLen <= tail.length) { eocdRel = i; break }
    }
    if (eocdRel < 0) throw apkError('不是有效的 APK/ZIP：找不到 ZIP 目录结尾（EOCD）', 'APK_INVALID_ZIP')
    const eocdPos = tailPos + eocdRel
    let entryCount = tail.readUInt16LE(eocdRel + 10)
    let cdSize = tail.readUInt32LE(eocdRel + 12)
    let cdOffset = tail.readUInt32LE(eocdRel + 16)
    if ((entryCount === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) && eocdPos >= 20) {
      const locator = readExact(fd, 20, eocdPos - 20)
      if (locator.readUInt32LE(0) === ZIP64_LOCATOR_SIG) {
        const z64OffsetBig = locator.readBigUInt64LE(8)
        if (z64OffsetBig > BigInt(Number.MAX_SAFE_INTEGER)) throw apkError('ZIP64 目录偏移超出安全整数范围', 'APK_INVALID_ZIP')
        const z64Offset = Number(z64OffsetBig)
        if (z64Offset + 56 > stat.size) throw apkError('ZIP64 目录结尾越界', 'APK_TRUNCATED')
        const z64 = readExact(fd, 56, z64Offset)
        if (z64.readUInt32LE(0) === ZIP64_EOCD_SIG) {
          const countBig = z64.readBigUInt64LE(32)
          const sizeBig = z64.readBigUInt64LE(40)
          const offsetBig = z64.readBigUInt64LE(48)
          if (countBig > BigInt(MAX_ENTRY_COUNT) || sizeBig > BigInt(MAX_CENTRAL_DIRECTORY_BYTES) || offsetBig > BigInt(Number.MAX_SAFE_INTEGER)) {
            throw apkError('ZIP64 中央目录声明超出安全上限', 'APK_LIMIT_EXCEEDED')
          }
          entryCount = Number(countBig)
          cdSize = Number(sizeBig)
          cdOffset = Number(offsetBig)
        }
      }
    }
    if (!Number.isSafeInteger(entryCount) || entryCount < 0 || entryCount > MAX_ENTRY_COUNT) {
      throw apkError(`APK 条目数超出安全上限（${MAX_ENTRY_COUNT}）`, 'APK_LIMIT_EXCEEDED')
    }
    if (!Number.isSafeInteger(cdSize) || !Number.isSafeInteger(cdOffset) || cdSize < 0 || cdOffset < 0 || cdOffset + cdSize > stat.size) {
      throw apkError('APK 中央目录越界或损坏', 'APK_INVALID_ZIP')
    }
    if (cdSize > MAX_CENTRAL_DIRECTORY_BYTES) {
      throw apkError(`APK 中央目录超过安全上限（${MAX_CENTRAL_DIRECTORY_BYTES} 字节）`, 'APK_LIMIT_EXCEEDED')
    }
    const cd = readExact(fd, cdSize, cdOffset)
    const entries = []
    const entryMap = new Map()
    let p = 0
    while (p + 46 <= cd.length && entries.length < entryCount) {
      if (cd.readUInt32LE(p) !== CD_SIG) break
      const flags = cd.readUInt16LE(p + 8)
      const method = cd.readUInt16LE(p + 10)
      const comp32 = cd.readUInt32LE(p + 20)
      const uncomp32 = cd.readUInt32LE(p + 24)
      const nameLen = cd.readUInt16LE(p + 28)
      const extraLen = cd.readUInt16LE(p + 30)
      const commentLen = cd.readUInt16LE(p + 32)
      const local32 = cd.readUInt32LE(p + 42)
      const name = cd.subarray(p + 46, p + 46 + nameLen).toString('utf8').replace(/\\/g, '/')
      const extra = cd.subarray(p + 46 + nameLen, p + 46 + nameLen + extraLen)
      let compSize = comp32
      let uncompSize = uncomp32
      let localOffset = local32
      if (comp32 === 0xffffffff || uncomp32 === 0xffffffff || local32 === 0xffffffff) {
        const z = parseZip64Extra(extra)
        if (uncomp32 === 0xffffffff && z.uncompressedSize != null) uncompSize = z.uncompressedSize
        if (comp32 === 0xffffffff && z.compressedSize != null) compSize = z.compressedSize
        if (local32 === 0xffffffff && z.localOffset != null) localOffset = z.localOffset
      }
      const entry = { name, flags, method, compSize, uncompSize, localOffset }
      entries.push(entry)
      if (!entryMap.has(name)) entryMap.set(name, entry)
      p += 46 + nameLen + extraLen + commentLen
    }
    const fileSize = stat.size

    function validateEntryForRead(entry, maxBytes) {
      if (entry.flags & 0x1) throw apkError(`APK 条目已加密，工具不解密：${entry.name}`, 'APK_ENCRYPTED_ENTRY')
      if (!Number.isSafeInteger(entry.localOffset) || entry.localOffset < 0 || entry.localOffset + 30 > fileSize) {
        throw apkError(`APK 条目本地头越界：${entry.name}`, 'APK_CORRUPT_ENTRY')
      }
      if (!Number.isSafeInteger(entry.compSize) || entry.compSize < 0 || !Number.isSafeInteger(entry.uncompSize) || entry.uncompSize < 0) {
        throw apkError(`APK 条目大小字段非法：${entry.name}`, 'APK_CORRUPT_ENTRY')
      }
      if (entry.uncompSize > maxBytes) return null
      const local = readExact(fd, 30, entry.localOffset)
      if (local.readUInt32LE(0) !== LOCAL_SIG) throw apkError(`APK 本地文件头无效：${entry.name}`, 'APK_CORRUPT_ENTRY')
      const nameLen = local.readUInt16LE(26)
      const extraLen = local.readUInt16LE(28)
      const dataPos = entry.localOffset + 30 + nameLen + extraLen
      if (dataPos < 0 || dataPos > fileSize || entry.compSize > fileSize - dataPos) {
        throw apkError(`APK 条目压缩数据越界：${entry.name}`, 'APK_CORRUPT_ENTRY')
      }
      return { dataPos }
    }

    async function* rawCompressedChunks(entry, dataPos) {
      let remaining = entry.compSize
      let position = dataPos
      while (remaining > 0) {
        const take = Math.min(STREAM_CHUNK_BYTES, remaining)
        const chunk = readExact(fd, take, position)
        position += take
        remaining -= take
        yield chunk
      }
    }

    async function* entryChunks(entry, maxBytes) {
      if (![0, 8].includes(entry.method)) {
        throw apkError(`不支持的 ZIP 压缩方式 ${entry.method}：${entry.name}`, 'APK_UNSUPPORTED_COMPRESSION')
      }
      const location = validateEntryForRead(entry, maxBytes)
      if (!location) return
      const source = Readable.from(rawCompressedChunks(entry, location.dataPos))
      let total = 0
      if (entry.method === 0) {
        for await (const chunk of source) {
          total += chunk.length
          if (total > maxBytes) {
            throw apkError(`APK 条目解压后超过上限 ${maxBytes} 字节：${entry.name}`, 'APK_ENTRY_TOO_LARGE')
          }
          yield chunk
        }
        return
      }
      const inflater = zlib.createInflateRaw({ chunkSize: STREAM_CHUNK_BYTES })
      source.on('error', error => inflater.destroy(error))
      source.pipe(inflater)
      try {
        for await (const chunk of inflater) {
          total += chunk.length
          if (total > maxBytes) {
            throw apkError(`APK 条目解压后超过上限 ${maxBytes} 字节：${entry.name}`, 'APK_ENTRY_TOO_LARGE')
          }
          yield chunk
        }
      } finally {
        source.destroy()
        inflater.destroy()
      }
    }

    return {
      fileSize,
      entries,
      entryMap,
      async readEntry(name, maxBytes = DEFAULT_MAX_ENTRY_BYTES) {
        const entry = entryMap.get(name)
        if (!entry) return null
        const cap = normalizeMaxBytes(maxBytes)
        if (entry.uncompSize > cap) return null
        const chunks = []
        let total = 0
        for await (const chunk of entryChunks(entry, cap)) {
          total += chunk.length
          chunks.push(chunk)
        }
        return Buffer.concat(chunks, total)
      },
      async scanEntry(name, maxBytes, onChunk) {
        const entry = entryMap.get(name)
        if (!entry) return false
        const cap = normalizeMaxBytes(maxBytes)
        if (entry.uncompSize > cap) return false
        for await (const chunk of entryChunks(entry, cap)) onChunk(chunk)
        return true
      },
      close() { fs.closeSync(fd) },
    }
  } catch (error) {
    fs.closeSync(fd)
    throw error
  }
}

function readStringPool(buffer, chunkOffset) {
  const headerSize = buffer.readUInt16LE(chunkOffset + 2)
  const chunkSize = buffer.readUInt32LE(chunkOffset + 4)
  const stringCount = buffer.readUInt32LE(chunkOffset + 8)
  const flags = buffer.readUInt32LE(chunkOffset + 16)
  const stringsStart = buffer.readUInt32LE(chunkOffset + 20)
  const utf8 = (flags & 0x100) !== 0
  const offsetsBase = chunkOffset + headerSize
  const dataBase = chunkOffset + stringsStart
  const chunkEnd = Math.min(buffer.length, chunkOffset + chunkSize)
  const strings = []
  for (let i = 0; i < stringCount; i++) {
    const offPos = offsetsBase + i * 4
    if (offPos + 4 > chunkEnd) break
    const stringPos = dataBase + buffer.readUInt32LE(offPos)
    if (stringPos >= chunkEnd) { strings.push(''); continue }
    try {
      if (utf8) {
        let p = stringPos
        let charLen = buffer[p++]
        if (charLen & 0x80) charLen = ((charLen & 0x7f) << 8) | buffer[p++]
        let byteLen = buffer[p++]
        if (byteLen & 0x80) byteLen = ((byteLen & 0x7f) << 8) | buffer[p++]
        const end = Math.min(chunkEnd, p + byteLen)
        strings.push(buffer.subarray(p, end).toString('utf8'))
      } else {
        let p = stringPos
        let charLen = buffer.readUInt16LE(p); p += 2
        if (charLen & 0x8000) {
          charLen = ((charLen & 0x7fff) << 16) | buffer.readUInt16LE(p)
          p += 2
        }
        const byteLen = Math.min(charLen * 2, Math.max(0, chunkEnd - p))
        strings.push(buffer.subarray(p, p + byteLen).toString('utf16le'))
      }
    } catch {
      strings.push('')
    }
  }
  return strings
}

function typedAttributeValue(buffer, strings, attrPos) {
  const rawIndex = buffer.readUInt32LE(attrPos + 8)
  const dataType = buffer[attrPos + 15]
  const data = buffer.readUInt32LE(attrPos + 16)
  if (rawIndex !== 0xffffffff) {
    const s = strings[rawIndex]
    if (s !== undefined) return s
  }
  if (dataType === 0x03) return strings[data] ?? null
  if (dataType === 0x10) return data
  if (dataType === 0x11) return `0x${data.toString(16)}`
  if (dataType === 0x12) return data !== 0
  if (dataType === 0x01) return `@0x${data.toString(16)}`
  return data
}

/**
 * Parse enough of Android's binary XML manifest to extract package/SDK/permission
 * metadata. It is intentionally small and defensive; failures return parse_ok=false.
 */
export function parseAndroidManifest(buffer) {
  const result = {
    parse_ok: false,
    package_name: '',
    version_name: '',
    version_code: null,
    min_sdk: null,
    target_sdk: null,
    label: '',
    main_activity: '',
    permissions_count: 0,
    permissions: [],
    activities_count: 0,
  }
  if (!Buffer.isBuffer(buffer) || buffer.length < 8) return result
  try {
    const rootType = buffer.readUInt16LE(0)
    const rootHeaderSize = buffer.readUInt16LE(2)
    const rootSize = Math.min(buffer.length, buffer.readUInt32LE(4))
    if (rootType !== 0x0003) return result
    let strings = []
    const permissions = []
    const stack = []
    let manifestSeen = false
    let offset = Math.max(8, rootHeaderSize)
    while (offset + 8 <= rootSize) {
      const type = buffer.readUInt16LE(offset)
      const headerSize = buffer.readUInt16LE(offset + 2)
      const size = buffer.readUInt32LE(offset + 4)
      if (size < 8 || offset + size > rootSize) break
      if (type === 0x0001) {
        strings = readStringPool(buffer, offset)
      } else if (type === 0x0102) {
        const nameIdx = buffer.readUInt32LE(offset + 20)
        const attrStart = buffer.readUInt16LE(offset + 24) || 20
        const attrSize = buffer.readUInt16LE(offset + 26) || 20
        const attrCount = buffer.readUInt16LE(offset + 28)
        const elementName = strings[nameIdx] || ''
        const attrs = new Map()
        const attrBase = offset + 16 + attrStart
        for (let i = 0; i < attrCount; i++) {
          const p = attrBase + i * attrSize
          if (p + 20 > offset + size) break
          const aName = strings[buffer.readUInt32LE(p + 4)] || ''
          if (!aName) continue
          attrs.set(aName, typedAttributeValue(buffer, strings, p))
        }
        const frame = { name: elementName, attrs, main: false, launcher: false, activityName: '' }
        stack.push(frame)
        if (elementName === 'manifest' && !manifestSeen) {
          manifestSeen = true
          result.package_name = typeof attrs.get('package') === 'string' ? attrs.get('package') : ''
          result.version_name = attrs.get('versionName') != null ? String(attrs.get('versionName')) : ''
          result.version_code = attrs.get('versionCode') != null ? Number(attrs.get('versionCode')) : null
        } else if (elementName === 'uses-sdk') {
          if (attrs.get('minSdkVersion') != null) result.min_sdk = Number(attrs.get('minSdkVersion'))
          if (attrs.get('targetSdkVersion') != null) result.target_sdk = Number(attrs.get('targetSdkVersion'))
        } else if (elementName === 'uses-permission' || elementName === 'uses-permission-sdk-23') {
          const pName = attrs.get('name')
          if (typeof pName === 'string' && pName) permissions.push(pName)
        } else if (elementName === 'application') {
          const label = attrs.get('label')
          if (typeof label === 'string' && label && !label.startsWith('@')) result.label = label
        } else if (elementName === 'activity' || elementName === 'activity-alias') {
          result.activities_count += 1
          const aName = attrs.get('name')
          if (typeof aName === 'string') frame.activityName = aName
        } else if (elementName === 'action') {
          const aName = attrs.get('name')
          if (aName === 'android.intent.action.MAIN') {
            for (let i = stack.length - 1; i >= 0; i--) {
              if (stack[i].activityName) { stack[i].main = true; break }
            }
          }
        } else if (elementName === 'category') {
          const cName = attrs.get('name')
          if (cName === 'android.intent.category.LAUNCHER') {
            for (let i = stack.length - 1; i >= 0; i--) {
              if (stack[i].activityName) { stack[i].launcher = true; break }
            }
          }
        }
      } else if (type === 0x0103) {
        const frame = stack.pop()
        if (frame && frame.activityName && frame.main && frame.launcher && !result.main_activity) {
          result.main_activity = frame.activityName
        }
      }
      offset += size
    }
    result.permissions = [...new Set(permissions)].sort()
    result.permissions_count = result.permissions.length
    result.parse_ok = manifestSeen
    return result
  } catch {
    return result
  }
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256')
  const fd = fs.openSync(filePath, 'r')
  try {
    const buffer = Buffer.allocUnsafe(1024 * 1024)
    let position = 0
    while (true) {
      const n = fs.readSync(fd, buffer, 0, buffer.length, position)
      if (n <= 0) break
      hash.update(buffer.subarray(0, n))
      position += n
    }
  } finally {
    fs.closeSync(fd)
  }
  return hash.digest('hex')
}

function compareVersions(a, b) {
  const parse = v => {
    const m = /^(\d+)\.(\d+)\.(\d+)([abfp])(\d+)$/.exec(v)
    if (!m) return [0, 0, 0, 0, 0]
    return [Number(m[1]), Number(m[2]), Number(m[3]), 'abfp'.indexOf(m[4]), Number(m[5])]
  }
  const pa = parse(a)
  const pb = parse(b)
  for (let i = 0; i < pa.length; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i]
  return 0
}

async function detectUnityVersion(archive, entries) {
  const candidates = entries
    .filter(e => /^lib\/[^/]+\/libunity\.so$/i.test(e.name))
    .sort((a, b) => (a.name.includes('arm64') ? -1 : 0) - (b.name.includes('arm64') ? -1 : 0) || a.name.localeCompare(b.name))
  const versions = []
  for (const entry of candidates) {
    const found = new Set()
    let tail = ''
    try {
      const scanned = await archive.scanEntry(entry.name, 120 * 1024 * 1024, chunk => {
        // Scan each 64 KB chunk as latin1 plus a short tail so versions split across chunk boundaries still match.
        const text = tail + chunk.toString('latin1')
        const re = /\b((?:20\d{2}|6000)\.\d+\.\d+[abfp]\d+)\b/g
        let m
        while ((m = re.exec(text))) found.add(m[1])
        tail = text.slice(-96)
      })
      if (!scanned) continue
    } catch { continue }
    for (const version of found) {
      if (!versions.includes(version)) versions.push(version)
    }
    if (versions.length) break
  }
  if (!versions.length) return { version: '', candidates: [] }
  const filtered = versions.filter(v => v !== '2018.3.0a1')
  const pool = filtered.length ? filtered : versions
  pool.sort(compareVersions)
  return { version: pool[pool.length - 1], candidates: pool }
}

function summarizeApkEntries(entries, archive) {
  const totalUncompressed = entries.reduce((sum, e) => sum + (e.uncompSize || 0), 0)
  const groups = new Map()
  for (const e of entries) {
    const top = e.name.includes('/') ? e.name.split('/')[0] : '(root)'
    const g = groups.get(top) || { name: top, count: 0, bytes: 0 }
    g.count += 1
    g.bytes += e.uncompSize || 0
    groups.set(top, g)
  }
  const topGroups = [...groups.values()].sort((a, b) => b.bytes - a.bytes || b.count - a.count).slice(0, 12)

  const assetsEntries = entries.filter(e => e.name.startsWith('assets/') && !e.name.endsWith('/'))
  const assetsBytes = assetsEntries.reduce((sum, e) => sum + (e.uncompSize || 0), 0)
  const extMap = new Map()
  for (const e of assetsEntries) {
    const m = /\.([a-zA-Z0-9]{1,10})$/.exec(e.name)
    const ext = m ? `.${m[1].toLowerCase()}` : '(none)'
    extMap.set(ext, (extMap.get(ext) || 0) + 1)
  }
  const assetTopDirs = new Map()
  for (const e of assetsEntries) {
    const parts = e.name.split('/')
    const dir = parts.length > 2 ? `assets/${parts[1]}` : 'assets'
    const row = assetTopDirs.get(dir) || { dir, count: 0, bytes: 0 }
    row.count += 1
    row.bytes += e.uncompSize || 0
    assetTopDirs.set(dir, row)
  }

  const abiMap = new Map()
  const libMap = new Map()
  for (const e of entries) {
    const m = /^lib\/([^/]+)\/([^/]+\.so)$/i.exec(e.name)
    if (!m) continue
    const abi = abiMap.get(m[1]) || { abi: m[1], lib_count: 0, lib_bytes: 0 }
    abi.lib_count += 1
    abi.lib_bytes += e.uncompSize || 0
    abiMap.set(m[1], abi)
    const lib = libMap.get(m[2]) || { name: m[2], bytes: 0, abis: [] }
    lib.bytes += e.uncompSize || 0
    if (!lib.abis.includes(m[1])) lib.abis.push(m[1])
    libMap.set(m[2], lib)
  }

  const largeEntries = [...entries]
    .filter(e => !e.name.endsWith('/'))
    .sort((a, b) => (b.uncompSize || 0) - (a.uncompSize || 0))
    .slice(0, 12)
    .map(e => ({ path: e.name, bytes: e.uncompSize || 0 }))

  return {
    totalUncompressed,
    topGroups,
    assets: {
      file_count: assetsEntries.length,
      total_bytes: assetsBytes,
      by_ext: Object.fromEntries([...extMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14)),
      top_dirs: [...assetTopDirs.values()].sort((a, b) => b.bytes - a.bytes).slice(0, 12),
    },
    abis: [...abiMap.values()].sort((a, b) => b.lib_bytes - a.lib_bytes),
    native_libs: [...libMap.values()].sort((a, b) => b.bytes - a.bytes).slice(0, 20),
    largeEntries,
  }
}

async function detectEngine(entries, archive) {
  const names = new Set(entries.map(e => e.name))
  const has = re => entries.some(e => re.test(e.name))
  const unityMarkers = []
  if (names.has('assets/bin/Data')) unityMarkers.push('assets/bin/Data')
  if (has(/^lib\/[^/]+\/libunity\.so$/i)) unityMarkers.push('libunity.so')
  if (has(/^lib\/[^/]+\/libil2cpp\.so$/i)) unityMarkers.push('libil2cpp.so')
  if (has(/^lib\/[^/]+\/libmono\.so$/i)) unityMarkers.push('libmono.so')
  if (names.has('assets/bin/Data/ScriptingAssemblies.json')) unityMarkers.push('ScriptingAssemblies.json')
  if (names.has('assets/bin/Data/Managed/Metadata/global-metadata.dat')) unityMarkers.push('global-metadata.dat')

  if (unityMarkers.length) {
    const hasIl2cpp = unityMarkers.includes('libil2cpp.so') || unityMarkers.includes('global-metadata.dat')
    const hasMono = unityMarkers.includes('libmono.so') || [...names].some(n => /^assets\/bin\/Data\/Managed\/Assembly-CSharp\.dll$/i.test(n))
    const backend = hasIl2cpp && !hasMono ? 'il2cpp' : (hasMono && !hasIl2cpp ? 'mono' : (hasIl2cpp && hasMono ? 'il2cpp+mono' : 'unknown'))
    const versions = await detectUnityVersion(archive, entries)
    const metaEntry = archive.entryMap.get('assets/bin/Data/Managed/Metadata/global-metadata.dat')
    let metadataVersion = null
    if (metaEntry) {
      try {
        const head = await archive.readEntry(metaEntry.name, 64 * 1024 * 1024)
        if (head && head.length >= 8) {
          const magic = head.readUInt32LE(0)
          if (magic === 0xfab11baf) metadataVersion = head.readUInt32LE(4)
        }
      } catch { metadataVersion = null }
    }
    return {
      id: 'unity',
      name: 'Unity',
      backend,
      unity_version: versions.version,
      unity_version_candidates: versions.candidates,
      metadata_version: metadataVersion,
      evidence: unityMarkers,
    }
  }
  const cocos = entries.find(e => /^lib\/[^/]+\/libcocos2d(cpp|js|lua)?\.so$/i.test(e.name) || /cocos2d/i.test(e.name))
  if (cocos) {
    const base = path.basename(cocos.name).toLowerCase()
    const backend = base.includes('cpp') ? 'c++' : base.includes('lua') ? 'lua' : base.includes('js') ? 'js' : 'unknown'
    return { id: 'cocos2d-x', name: 'Cocos2d-x', backend, unity_version: '', unity_version_candidates: [], metadata_version: null, evidence: [cocos.name] }
  }
  if (has(/^lib\/[^/]+\/libflutter\.so$/i) || names.has('assets/flutter_assets')) {
    return { id: 'flutter', name: 'Flutter', backend: '', unity_version: '', unity_version_candidates: [], metadata_version: null, evidence: ['libflutter.so'] }
  }
  if (has(/^lib\/[^/]+\/libhermes\.so$/i) || names.has('assets/index.android.bundle')) {
    return { id: 'react-native', name: 'React Native', backend: '', unity_version: '', unity_version_candidates: [], metadata_version: null, evidence: ['libhermes.so/index.android.bundle'] }
  }
  if (has(/^lib\/[^/]+\/lib(?:UE4|Unreal)\.so$/i)) {
    return { id: 'unreal', name: 'Unreal Engine', backend: '', unity_version: '', unity_version_candidates: [], metadata_version: null, evidence: ['libUE4/libUnreal.so'] }
  }
  if (has(/^lib\/[^/]+\/libgodot[^/]*\.so$/i)) {
    return { id: 'godot', name: 'Godot', backend: '', unity_version: '', unity_version_candidates: [], metadata_version: null, evidence: ['libgodot*.so'] }
  }
  return { id: 'unknown', name: '未识别引擎', backend: '', unity_version: '', unity_version_candidates: [], metadata_version: null, evidence: [] }
}

async function readScriptingAssemblies(archive) {
  const entry = archive.entryMap.get('assets/bin/Data/ScriptingAssemblies.json')
  if (!entry) return { count: 0, names: [] }
  try {
    const bytes = await archive.readEntry(entry.name, 2 * 1024 * 1024)
    if (!bytes) return { count: 0, names: [] }
    const parsed = JSON.parse(bytes.toString('utf8'))
    const names = Array.isArray(parsed?.names) ? parsed.names.filter(n => typeof n === 'string' && n) : []
    return { count: names.length, names: [...new Set(names)].slice(0, 300) }
  } catch {
    return { count: 0, names: [] }
  }
}

export async function scanApk(apkPath) {
  let stat
  try { stat = fs.statSync(apkPath) } catch { throw apkError(`APK 不存在：${apkPath}`, 'APK_NOT_FOUND') }
  if (!stat.isFile()) throw apkError(`不是 APK 文件：${apkPath}`, 'APK_NOT_FILE')
  const archive = openApkArchive(apkPath)
  try {
    const entries = archive.entries
    const manifestEntry = archive.entryMap.get('AndroidManifest.xml')
    const manifestBytes = manifestEntry ? await archive.readEntry('AndroidManifest.xml', 4 * 1024 * 1024) : null
    let android = parseAndroidManifest(manifestBytes)
    const engine = await detectEngine(entries, archive)
    const summary = summarizeApkEntries(entries, archive)
    const scriptAssemblies = engine.id === 'unity' ? await readScriptingAssemblies(archive) : { count: 0, names: [] }
    const warnings = []
    if (!manifestEntry) warnings.push('APK 中没有 AndroidManifest.xml')
    else if (!android.parse_ok) warnings.push('AndroidManifest.xml 解析失败：仅使用压缩包清单与引擎标记，包名/版本等信息可能缺失')
    if (engine.id === 'unity') {
      if (!engine.unity_version) warnings.push('无法从 libunity.so 读取 Unity 版本；仅报告引擎与打包结构')
      if (engine.unity_version_candidates.length > 1) warnings.push(`libunity.so 中检测到多个版本候选（${engine.unity_version_candidates.join('、')}），已选最高版本；请结合工程/发布信息核对`)
      if (engine.backend === 'il2cpp' || engine.backend === 'il2cpp+mono') warnings.push('检测到 Unity IL2CPP：只读取容器/清单/程序集名称与 global-metadata 头；不反编译、不脱壳、不提取资源。程序集名称来自 ScriptingAssemblies.json，不能代表代码逻辑。')
      if (!scriptAssemblies.count) warnings.push('未找到可解析的 assets/bin/Data/ScriptingAssemblies.json；无法列出脚本程序集名称')
    } else if (engine.id === 'unknown') {
      warnings.push('未识别到已知游戏引擎标记；仅做压缩包/清单清点')
    }
    if (android.parse_ok && !android.package_name) warnings.push('AndroidManifest.xml 中未解析到 package 属性')
    return {
      file_name: path.basename(apkPath),
      size_bytes: stat.size,
      sha256: sha256File(apkPath),
      zip: {
        entries: entries.length,
        total_uncompressed_bytes: summary.totalUncompressed,
        top_groups: summary.topGroups,
      },
      android,
      engine,
      abis: summary.abis,
      native_libs: summary.native_libs,
      script_assemblies: scriptAssemblies,
      assets: summary.assets,
      large_entries: summary.largeEntries,
      warnings,
    }
  } finally {
    archive.close()
  }
}
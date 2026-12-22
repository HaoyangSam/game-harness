/**
 * Art pipeline inspection for Unity projects.
 *
 * Read-only scanner for models / textures / audio / generated mesh assets,
 * plus an optional incoming folder (ArtIncoming/) for user-supplied art before
 * it is moved into Assets/. Solves the "what art do we have and what needs
 * attention" question without needing a modeling tool. Procedural meshes are
 * created by the Unity Editor bridge (create_procedural_mesh).
 */
import fs from 'node:fs'
import path from 'node:path'
import { readProject, resolveWorkspace } from './harness.mjs'
import { unityProjectPath } from './engines.mjs'

const EXT_CLASS = {
  '.fbx': 'model', '.obj': 'model', '.glb': 'model', '.gltf': 'model', '.dae': 'model', '.blend': 'model', '.ply': 'model', '.3ds': 'model',
  '.png': 'texture', '.jpg': 'texture', '.jpeg': 'texture', '.tga': 'texture', '.psd': 'texture', '.bmp': 'texture', '.tif': 'texture', '.tiff': 'texture', '.exr': 'texture', '.hdr': 'texture', '.webp': 'texture',
  '.wav': 'audio', '.mp3': 'audio', '.ogg': 'audio', '.aiff': 'audio', '.flac': 'audio', '.m4a': 'audio',
  '.mat': 'material', '.anim': 'animation', '.controller': 'controller', '.shader': 'shader',
  '.ttf': 'font', '.otf': 'font', '.mp4': 'video', '.mov': 'video', '.webm': 'video',
  '.cs': 'script', '.asmdef': 'asmdef', '.unity': 'scene', '.prefab': 'prefab', '.asset': 'asset',
}

const INCOMING_SUPPORTED = new Set(['.fbx', '.obj', '.glb', '.gltf', '.dae', '.blend', '.png', '.jpg', '.jpeg', '.tga', '.psd', '.tif', '.tiff', '.exr', '.hdr', '.wav', '.mp3', '.ogg', '.aiff', '.flac', '.ttf', '.otf', '.anim'])

function extClass(ext) {
  return EXT_CLASS[ext] || 'other'
}

function walk(root) {
  const out = []
  const visit = (dir) => {
    let entries = []
    try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const entry of entries) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) visit(full)
      else if (entry.isFile() && !entry.name.endsWith('.meta')) out.push(full)
    }
  }
  visit(root)
  return out.sort()
}

function readText(file, maxBytes = 64 * 1024) {
  try {
    const buf = fs.readFileSync(file)
    return buf.subarray(0, maxBytes).toString('utf8')
  } catch {
    return ''
  }
}

function metaValue(metaText, key) {
  const match = new RegExp(`^[ \\t]*${key}:[ \\t]*([^\\r\\n]+)`, 'm').exec(metaText)
  return match ? match[1].trim() : null
}

function imageDimensions(file) {
  let buf
  try {
    const fd = fs.openSync(file, 'r')
    buf = Buffer.alloc(64 * 1024)
    const bytes = fs.readSync(fd, buf, 0, buf.length, 0)
    fs.closeSync(fd)
    buf = buf.subarray(0, bytes)
  } catch {
    return null
  }
  if (buf.length >= 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47) {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), format: 'png' }
  }
  if (buf.length >= 4 && buf[0] === 0xFF && buf[1] === 0xD8) {
    let pos = 2
    while (pos + 4 <= buf.length) {
      if (buf[pos] !== 0xFF) { pos += 1; continue }
      const marker = buf[pos + 1]
      if (marker === 0xD8 || marker === 0x01 || (marker >= 0xD0 && marker <= 0xD7)) { pos += 2; continue }
      if (pos + 4 > buf.length) break
      const len = buf.readUInt16BE(pos + 2)
      const isSof = (marker >= 0xC0 && marker <= 0xC3) || (marker >= 0xC5 && marker <= 0xC7) || (marker >= 0xC9 && marker <= 0xCB) || (marker >= 0xCD && marker <= 0xCF)
      if (isSof && pos + 9 <= buf.length) {
        return { width: buf.readUInt16BE(pos + 7), height: buf.readUInt16BE(pos + 5), format: 'jpeg' }
      }
      if (len < 2) break
      pos += 2 + len
    }
  }
  return null
}

function looksLikeMeshAsset(file) {
  const head = readText(file, 4096)
  return /m_VertexCount:|m_VertexData:|m_LocalAABB:/.test(head)
}

function summarizeMeta(metaText, kind) {
  if (!metaText) return null
  if (kind === 'model') {
    return {
      scale_factor: metaValue(metaText, 'scaleFactor'),
      use_file_scale: metaValue(metaText, 'useFileScale'),
      mesh_compression: metaValue(metaText, 'meshCompression'),
      is_readable: metaValue(metaText, 'isReadable'),
      import_animation: metaValue(metaText, 'importAnimation'),
      animation_type: metaValue(metaText, 'animationType'),
      material_import_mode: metaValue(metaText, 'materialImportMode'),
    }
  }
  if (kind === 'texture') {
    return {
      max_texture_size: metaValue(metaText, 'maxTextureSize'),
      texture_type: metaValue(metaText, 'textureType'),
      srgb: metaValue(metaText, 'sRGBTexture'),
      mipmaps: metaValue(metaText, 'mipmapEnabled'),
    }
  }
  return null
}

function isPowerOfTwo(n) {
  return Number.isInteger(n) && n > 0 && (n & (n - 1)) === 0
}

function scanIncoming(ws, incomingDirOption) {
  const dir = path.resolve(ws, incomingDirOption || 'ArtIncoming')
  if (!fs.existsSync(dir)) return { dir, exists: false, files: [], unsupported: [], large: [] }
  const all = walk(dir)
  const files = []
  const unsupported = []
  const large = []
  for (const file of all) {
    const base = path.basename(file)
    if (base.startsWith('.') || /^readme(?:\.|$)/i.test(base)) continue
    const ext = path.extname(file).toLowerCase()
    const stat = fs.statSync(file)
    const rel = path.relative(dir, file).split(path.sep).join('/')
    const row = { path: rel, ext, bytes: stat.size, kind: extClass(ext), supported: INCOMING_SUPPORTED.has(ext) }
    if (ext === '.blend') row.note = 'Unity 不能直接读取 .blend；请先在 Blender 导出 FBX/GLB'
    if (!INCOMING_SUPPORTED.has(ext)) unsupported.push(row)
    if (stat.size > 50 * 1024 * 1024) large.push(row)
    files.push(row)
  }
  return { dir, exists: true, files, unsupported, large }
}

export function inspectArtAssets(options = {}) {
  const ws = resolveWorkspace(options.workspace)
  let project = null
  try { project = readProject(ws) } catch { project = null }
  let unityRoot = ''
  if (project && project.engine === 'unity') unityRoot = unityProjectPath(project, ws)
  else if (fs.existsSync(path.join(ws, 'UnityProject', 'Assets'))) unityRoot = path.join(ws, 'UnityProject')
  const assetsRoot = unityRoot ? path.join(unityRoot, 'Assets') : ''
  const projectExists = Boolean(assetsRoot && fs.existsSync(assetsRoot))
  const files = projectExists ? walk(assetsRoot) : []
  const counts = { files: 0, models: 0, generated_meshes: 0, textures: 0, audio: 0, materials: 0, animations: 0, shaders: 0, fonts: 0, videos: 0 }
  const models = []
  const generatedMeshes = []
  const textures = []
  const warnings = []
  const rawTextures = []
  for (const file of files) {
    const ext = path.extname(file).toLowerCase()
    const kind = extClass(ext)
    counts.files += 1
    if (kind === 'model') {
      counts.models += 1
      const rel = path.relative(unityRoot, file).split(path.sep).join('/')
      models.push({ path: rel, ext, bytes: fs.statSync(file).size, import: summarizeMeta(readText(`${file}.meta`, 128 * 1024), 'model') })
    } else if (kind === 'texture') {
      counts.textures += 1
      const rel = path.relative(unityRoot, file).split(path.sep).join('/')
      const dim = imageDimensions(file)
      const importInfo = summarizeMeta(readText(`${file}.meta`, 128 * 1024), 'texture')
      const row = { path: rel, bytes: fs.statSync(file).size, dimensions: dim, import: importInfo, power_of_two: dim ? isPowerOfTwo(dim.width) && isPowerOfTwo(dim.height) : null }
      textures.push(row)
      if (dim && (dim.width > 2048 || dim.height > 2048)) rawTextures.push(row)
      else if (importInfo?.max_texture_size && Number(importInfo.max_texture_size) > 2048) rawTextures.push(row)
    } else if (kind === 'audio') counts.audio += 1
    else if (kind === 'material') counts.materials += 1
    else if (kind === 'animation') counts.animations += 1
    else if (kind === 'shader') counts.shaders += 1
    else if (kind === 'font') counts.fonts += 1
    else if (kind === 'video') counts.videos += 1
    else if (kind === 'asset' && looksLikeMeshAsset(file)) {
      counts.generated_meshes += 1
      const rel = path.relative(unityRoot, file).split(path.sep).join('/')
      generatedMeshes.push({ path: rel, bytes: fs.statSync(file).size })
    }
  }
  const incoming = scanIncoming(ws, options.incoming_dir)
  const licenseFile = path.join(ws, 'docs', 'assets', 'ASSETS.md')

  if (!projectExists) warnings.push('未找到 Unity 工程（UnityProject/Assets）；只检查了导入目录。')
  if (projectExists && counts.models === 0 && counts.generated_meshes === 0) {
    warnings.push('工程中还没有 3D 模型或程序化网格：可用 game_unity_editor(create_procedural_mesh) 生成低模，用 game_sculta_generate（可选外部 Sculta）生成硬表面低模，或把 FBX/GLB 放入 ArtIncoming/ 后导入。')
  }
  if (rawTextures.length) warnings.push(`${rawTextures.length} 张贴图超过 2048 像素或 maxTextureSize > 2048；原型期建议压到 512–1024，最终再按需要提高。`)
  if (incoming.unsupported.length) warnings.push(`ArtIncoming 中有 ${incoming.unsupported.length} 个不支持的类型：${incoming.unsupported.slice(0, 6).map(f => f.path).join('、')}`)
  if (incoming.large.length) warnings.push(`ArtIncoming 中有 ${incoming.large.length} 个文件超过 50 MB；注意导入耗时、LOD 与版本库大小。`)
  if (!fs.existsSync(licenseFile)) warnings.push('未找到素材台账 docs/assets/ASSETS.md；外部素材导入前请记录来源/作者/许可。')

  return {
    workspace: ws,
    unity_project: unityRoot || null,
    assets_root: assetsRoot || null,
    project_exists: projectExists,
    counts,
    models: models.slice(0, 60),
    generated_meshes: generatedMeshes.slice(0, 80),
    textures: textures.slice(0, 80),
    incoming,
    license_file: fs.existsSync(licenseFile) ? licenseFile : null,
    warnings,
    pipeline: [
      '0 外部依赖：用 game_unity_editor(create_procedural_mesh) 生成 ramp / stairs / arch / column / disc / rock 低模，再 add_object(mesh_path) 放进场景。',
      '1 用户导入：把 FBX/GLB 与贴图放进 ArtIncoming/，用 game_art_inspect 检查尺寸/类型，再移到 Assets/Art/... 并记录 docs/assets/ASSETS.md。',
      '2 免费 CC0 素材包：Kenney / Quaternius / Poly Haven / ambientCG 等，先核验许可再下载。',
      '3 Blender 脚本建模（需本机安装 Blender）：脚本生成并导出 FBX/GLB，再回到 Unity 导入。',
      '4 Sculta 可选硬表面脚本建模（外部 GPL-3.0-or-later 工具，不随 Game Harness 分发）：先 game_sculta_status 检查，再用 game_sculta_generate 生成 OBJ/PNG 到 SourceArt/Sculta 并复制到 Assets/Art/Sculta；OBJ 无 UV/法线，适合纯色低模原型。',
    ],
  }
}

export function formatArtInspection(info) {
  const lines = []
  lines.push('美术资产检查')
  lines.push(`Unity 工程：${info.unity_project || '（未找到）'}`)
  if (info.project_exists) {
    lines.push(`资源统计：模型 ${info.counts.models} · 程序化网格 ${info.counts.generated_meshes} · 贴图 ${info.counts.textures} · 材质 ${info.counts.materials} · 音频 ${info.counts.audio} · 动画 ${info.counts.animations} · 视频 ${info.counts.videos}`)
  }
  if (info.generated_meshes.length) {
    lines.push('程序化网格：')
    for (const m of info.generated_meshes.slice(0, 20)) lines.push(`- ${m.path} (${(m.bytes / 1024).toFixed(1)} KB)`)
  }
  if (info.models.length) {
    lines.push('导入的模型：')
    for (const m of info.models.slice(0, 20)) {
      const imp = m.import ? ` · scale=${m.import.scale_factor ?? '?'} anim=${m.import.animation_type ?? '?'}` : ''
      lines.push(`- ${m.path} (${(m.bytes / 1024).toFixed(1)} KB)${imp}`)
    }
  }
  if (info.textures.length) {
    const issues = info.textures.filter(t => (t.dimensions && (t.dimensions.width > 2048 || t.dimensions.height > 2048)) || (t.import?.max_texture_size && Number(t.import.max_texture_size) > 2048))
    lines.push(`贴图：${info.textures.length} 张${issues.length ? `，其中 ${issues.length} 张超过 2048 预算` : '，尺寸预算正常'}`)
    for (const t of info.textures.slice(0, 8)) {
      const dim = t.dimensions ? `${t.dimensions.width}×${t.dimensions.height}` : '未知尺寸'
      const max = t.import?.max_texture_size ? ` max=${t.import.max_texture_size}` : ''
      lines.push(`- ${t.path} · ${dim}${max}`)
    }
  }
  if (info.incoming.exists) {
    lines.push(`导入目录：${info.incoming.dir}（${info.incoming.files.length} 个文件）`)
    for (const f of info.incoming.files.slice(0, 20)) {
      const note = f.note ? ` · ${f.note}` : (f.supported ? '' : ' · 不支持')
      lines.push(`- ${f.path} · ${f.kind} · ${(f.bytes / 1024).toFixed(1)} KB${note}`)
    }
  } else {
    lines.push(`导入目录：${info.incoming.dir}（尚未创建；可放入 FBX/GLB/贴图/音频后再运行 art-inspect）`)
  }
  lines.push(`素材台账：${info.license_file ? '已找到 docs/assets/ASSETS.md' : '缺少 docs/assets/ASSETS.md'}`)
  if (info.warnings.length) {
    lines.push('提醒：')
    for (const w of info.warnings) lines.push(`- ${w}`)
  }
  lines.push('可用路线：')
  for (const p of info.pipeline) lines.push(`- ${p}`)
  return lines.join('\n')
}

export { EXT_CLASS, imageDimensions, INCOMING_SUPPORTED }
/**
 * Unity tool layer: read-only project inspection and a controlled Editor bridge.
 * The bridge runs a single Editor batchmode method with a JSON request/response pair,
 * so models can inspect scenes/assets and perform small authoring operations without
 * driving the Unity GUI or hand-editing scene YAML.
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { GameHarnessError, readProject, resolveWorkspace, harnessDir } from './harness.mjs'
import { unityProjectPath, buildEditorBridgeCommand } from './engines.mjs'
import { startJob, waitForJob, readJobLog } from './jobs.mjs'
import { diagnoseUnityJob, formatDiagnosis } from './unity-diagnostics.mjs'

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const BRIDGE_SOURCE_CANDIDATES = [
  path.join(PACKAGE_ROOT, 'templates', 'unity-slice', 'Assets', 'GameHarness', 'Editor'),
  path.join(PACKAGE_ROOT, 'templates', 'rollball-3d', 'Assets', 'GameHarness', 'Editor'),
]
const BRIDGE_FILES = ['HarnessBridge.cs', 'GameHarness.Bridge.Editor.asmdef']
const BUILD_SCRIPT_FILENAME = 'BuildGame.cs'
const BUILD_SCRIPT_DEST_DIR = path.join('Assets', 'GameHarness', 'Editor')
const BUILD_SCRIPT_SOURCE_CANDIDATES = [
  path.join(PACKAGE_ROOT, 'templates', 'unity-slice', 'Assets', 'Game', 'Editor', BUILD_SCRIPT_FILENAME),
  path.join(PACKAGE_ROOT, 'templates', 'rollball-3d', 'Assets', 'Game', 'Editor', BUILD_SCRIPT_FILENAME),
]
const BUILD_GAME_NAMESPACE_RE = /namespace\s+GameHarness\.EditorTools\b/
const BUILD_GAME_CLASS_RE = /\bclass\s+BuildGame\b/
const BUILD_GAME_METHOD_RE = /\bBuildWindows\s*\(/

export const EDITOR_ACTIONS = [
  'project_info',
  'list_assets',
  'get_hierarchy',
  'create_scene',
  'add_object',
  'add_objects',
  'set_object',
  'delete_object',
  'instantiate_prefab',
  'get_component',
  'add_component',
  'set_component',
  'remove_component',
  'create_material',
  'get_material',
  'set_material',
  'get_mesh',
  'set_mesh',
  'set_mesh_attributes',
  'set_mesh_vertices',
  'set_mesh_topology',
  'copy_mesh_to_asset',
  'sync_mesh_references',
  'get_prefab',
  'edit_prefab',
  'get_animation_clip',
  'set_animation_clip',
  'capture_preview',
  'capture_runtime_preview',
  'create_ui_canvas',
  'add_ui_element',
  'get_ui_layout',
  'create_prefab',
  'get_renderer_materials',
  'assign_material',
  'set_build_scenes',
  'create_procedural_mesh',
]

export const PROCEDURAL_MESH_SHAPES = ['ramp', 'stairs', 'arch', 'column', 'disc', 'rock']

function readTextIfExists(file) {
  try { return fs.readFileSync(file, 'utf8') } catch { return '' }
}

function classifyAsset(ext) {
  const map = {
    '.cs': 'script',
    '.asmdef': 'asmdef',
    '.unity': 'scene',
    '.prefab': 'prefab',
    '.mat': 'material',
    '.shader': 'shader',
    '.asset': 'asset',
    '.png': 'texture', '.jpg': 'texture', '.jpeg': 'texture', '.webp': 'texture', '.tga': 'texture', '.psd': 'texture',
    '.exr': 'texture', '.hdr': 'texture',
    '.wav': 'audio', '.mp3': 'audio', '.ogg': 'audio', '.aiff': 'audio',
    '.anim': 'animation', '.controller': 'controller',
    '.fbx': 'model', '.obj': 'model', '.blend': 'model', '.glb': 'model', '.gltf': 'model',
    '.ttf': 'font', '.otf': 'font',
    '.uxml': 'ui', '.uss': 'ui',
    '.json': 'text', '.txt': 'text', '.csv': 'text', '.md': 'text',
  }
  return map[ext.toLowerCase()] || 'other'
}

function walkAssets(root) {
  const files = []
  const visit = (dir) => {
    let entries = []
    try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const entry of entries) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) visit(full)
      else if (entry.isFile() && !entry.name.endsWith('.meta')) files.push(full)
    }
  }
  visit(root)
  return files.sort()
}

function toAssetPath(projectRoot, file) {
  return path.relative(projectRoot, file).split(path.sep).join('/')
}

function parseBuildScenes(projectRoot) {
  const file = path.join(projectRoot, 'ProjectSettings', 'EditorBuildSettings.asset')
  if (!fs.existsSync(file)) return { scenes: [], format: 'missing', binary: false }
  const head = readFileHeadBuffer(file, 512)
  if (isUnityBinarySerialized(head)) return { scenes: [], format: 'binary', binary: true }
  const text = readTextIfExists(file)
  const scenes = []
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  let pendingEnabled = null
  for (const line of lines) {
    const enabled = /^\s*-\s*enabled:\s*([01])\s*$/.exec(line)
    if (enabled) { pendingEnabled = enabled[1] === '1'; continue }
    const scenePath = /^\s*path:\s*(Assets\/.+\.unity)\s*$/.exec(line)
    if (scenePath) {
      scenes.push({ path: scenePath[1].trim(), enabled: pendingEnabled === null ? true : pendingEnabled })
      pendingEnabled = null
    }
  }
  return { scenes, format: 'yaml', binary: false }
}

const ALL_ZERO_GUID = '0'.repeat(32)
const BUILTIN_GUID_RE = /^0{16}/
const STRUCTURE_EXTENSIONS = new Set(['.unity', '.prefab'])
const REFERENCE_EXTENSIONS = new Set(['.asset', '.mat', '.controller'])
const MAX_DIAGNOSTIC_FILE_BYTES = 8 * 1024 * 1024
const MAX_DIAGNOSTIC_TOTAL_BYTES = 96 * 1024 * 1024
const MAX_GUID_META_FILES = 80000

function readFileHeadBuffer(file, maxBytes = 4096) {
  let fd
  try {
    fd = fs.openSync(file, 'r')
    const buffer = Buffer.alloc(maxBytes)
    const read = fs.readSync(fd, buffer, 0, maxBytes, 0)
    return buffer.subarray(0, read)
  } catch {
    return Buffer.alloc(0)
  } finally {
    if (fd !== undefined) { try { fs.closeSync(fd) } catch { /* ignore */ } }
  }
}

function readFileHead(file, maxBytes = 4096) {
  return readFileHeadBuffer(file, maxBytes).toString('utf8')
}

// Unity 的 Mixed/Force Binary 序列化资源以二进制头开始（常见前 64 字节含 NUL），
// 而 Force Text 资源以 %YAML 开头。只做字节级判断，不尝试解析二进制层级。
function isUnityBinarySerialized(buffer) {
  if (!buffer || buffer.length === 0) return false
  const headText = buffer.subarray(0, Math.min(buffer.length, 256)).toString('utf8').replace(/^\uFEFF/, '')
  if (/^\s*%YAML\b/.test(headText)) return false
  const probe = buffer.subarray(0, Math.min(buffer.length, 64))
  return probe.includes(0)
}

function collectMetaGuids(projectRoot, assetsRoot) {
  const map = new Map()
  const dirs = [
    { dir: assetsRoot, label: 'assets' },
    { dir: path.join(projectRoot, 'Packages'), label: 'packages' },
    { dir: path.join(projectRoot, 'Library', 'PackageCache'), label: 'package-cache' },
  ]
  let filesRead = 0
  let truncated = false
  let packageCacheIndexed = false
  const visit = (dir) => {
    if (truncated) return
    let entries = []
    try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const entry of entries) {
      if (truncated) return
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) { visit(full); continue }
      if (!entry.isFile() || !entry.name.endsWith('.meta')) continue
      if (filesRead >= MAX_GUID_META_FILES) { truncated = true; return }
      filesRead += 1
      const text = readFileHead(full, 2048)
      const match = /^guid:\s*([0-9a-fA-F]{32})\s*$/m.exec(text)
      if (!match) continue
      const guid = match[1].toLowerCase()
      if (!map.has(guid)) map.set(guid, toAssetPath(projectRoot, full.slice(0, -5)))
    }
  }
  for (const item of dirs) {
    if (!fs.existsSync(item.dir)) continue
    if (item.label === 'package-cache') packageCacheIndexed = true
    visit(item.dir)
  }
  return { map, filesRead, truncated, packageCacheIndexed }
}

function cleanYamlScalar(raw) {
  let value = String(raw || '').trim()
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    value = value.slice(1, -1).replace(/''/g, "'").replace(/\\"/g, '"')
  }
  return value
}

function analyzeUnityYamlText(text, relPath, guidIndex) {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const docs = []
  let current = null
  for (let i = 0; i < lines.length; i++) {
    const header = /^--- !u!(\d+) &(-?\d+)(.*)$/.exec(lines[i])
    if (header) {
      if (current) docs.push(current)
      current = { classId: Number(header[1]), fileId: header[2], stripped: /\bstripped\b/.test(header[3] || ''), lines: [], startLine: i + 1 }
    } else if (current) {
      current.lines.push(lines[i])
    }
  }
  if (current) docs.push(current)

  const gameObjectNames = new Map()
  const transforms = []
  const missingScripts = []
  const unresolved = new Map()
  const structure = {
    path: relPath,
    gameobjects: 0,
    transforms: 0,
    monobehaviours: 0,
    prefab_instances: 0,
    root_objects: [],
    missing_scripts_count: 0,
    unresolved_script_guids_count: 0,
    unresolved_reference_guids_count: 0,
  }

  for (const doc of docs) {
    if (doc.classId !== 1 || doc.stripped) continue
    structure.gameobjects += 1
    const nameLine = doc.lines.find(line => /^\s+m_Name:/.test(line))
    if (nameLine) {
      const match = /^\s+m_Name:\s*(.*)$/.exec(nameLine)
      if (match) gameObjectNames.set(doc.fileId, cleanYamlScalar(match[1]))
    }
  }

  const noteUnresolved = (guid, kind) => {
    const key = `${relPath}:${kind}:${guid}`
    if (!unresolved.has(key)) unresolved.set(key, { file: relPath, guid, kind, occurrences: 0 })
    unresolved.get(key).occurrences += 1
  }

  for (const doc of docs) {
    if (doc.stripped) continue
    const docText = doc.lines.join('\n')
    if (doc.classId === 4 || doc.classId === 224) {
      structure.transforms += 1
      const go = /m_GameObject:\s*\{[^}]*fileID:\s*(-?\d+)/.exec(docText)
      const father = /m_Father:\s*\{[^}]*fileID:\s*(-?\d+)/.exec(docText)
      transforms.push({ goId: go ? go[1] : '', fatherId: father ? father[1] : '' })
    } else if (doc.classId === 114) {
      structure.monobehaviours += 1
      const go = /m_GameObject:\s*\{[^}]*fileID:\s*(-?\d+)/.exec(docText)
      const script = /m_Script:\s*\{([^}]*)\}/.exec(docText)
      if (script) {
        const inner = script[1]
        const guidMatch = /guid:\s*([0-9a-fA-F]{32})/.exec(inner)
        const fileIdMatch = /fileID:\s*(-?\d+)/.exec(inner)
        const guid = guidMatch ? guidMatch[1].toLowerCase() : ''
        const missing = (!guid && fileIdMatch && fileIdMatch[1] === '0') || guid === ALL_ZERO_GUID
        if (missing) {
          structure.missing_scripts_count += 1
          const goId = go ? go[1] : ''
          const scriptLine = doc.lines.findIndex(line => /m_Script:/.test(line))
          missingScripts.push({
            file: relPath,
            object_name: gameObjectNames.get(goId) || '',
            object_id: goId,
            guid: guid || ALL_ZERO_GUID,
            line: scriptLine >= 0 ? doc.startLine + scriptLine + 1 : null,
          })
        } else if (guid && !BUILTIN_GUID_RE.test(guid) && !guidIndex.map.has(guid)) {
          noteUnresolved(guid, 'script')
        }
      }
    } else if (doc.classId === 1001) {
      structure.prefab_instances += 1
    }

    for (const line of doc.lines) {
      if (/m_Script:/.test(line)) continue
      const match = /guid:\s*([0-9a-fA-F]{32})/.exec(line)
      if (!match) continue
      const guid = match[1].toLowerCase()
      if (guid === ALL_ZERO_GUID || BUILTIN_GUID_RE.test(guid)) continue
      if (guidIndex.map.has(guid)) continue
      noteUnresolved(guid, /m_SourcePrefab:/.test(line) ? 'prefab' : 'asset')
    }
  }

  structure.root_objects = transforms
    .filter(t => t.fatherId === '0' && gameObjectNames.has(t.goId))
    .map(t => gameObjectNames.get(t.goId))
    .filter((name, index, arr) => name && arr.indexOf(name) === index)
    .slice(0, 12)

  const unresolvedRows = [...unresolved.values()]
  structure.unresolved_script_guids_count = unresolvedRows.filter(row => row.kind === 'script').length
  structure.unresolved_reference_guids_count = unresolvedRows.filter(row => row.kind !== 'script').length
  return { structure, missingScripts, unresolvedRows }
}

function buildDiagnostics(projectRoot, files, assetsRoot, warnings, options = {}) {
  const guidIndex = collectMetaGuids(projectRoot, assetsRoot)
  const sceneStructures = []
  const prefabStructures = []
  const missingScripts = []
  const unresolvedRows = []
  const issues = []
  const pushIssue = (severity, code, message, extra = {}) => issues.push({ severity, code, message, ...extra })
  let bytesScanned = 0
  let filesScanned = 0
  let scanTruncated = false
  let referenceOnlyCount = 0
  const binarySerializedFiles = []
  let binaryScenes = 0
  let binaryPrefabs = 0
  let binaryOther = 0

  for (const rel of files) {
    const ext = path.extname(rel).toLowerCase()
    if (!STRUCTURE_EXTENSIONS.has(ext) && !REFERENCE_EXTENSIONS.has(ext)) continue
    const full = path.join(projectRoot, rel)
    let stat
    try { stat = fs.statSync(full) } catch { continue }
    if (bytesScanned + Math.min(stat.size, MAX_DIAGNOSTIC_FILE_BYTES) > MAX_DIAGNOSTIC_TOTAL_BYTES) {
      scanTruncated = true
      break
    }
    const truncated = stat.size > MAX_DIAGNOSTIC_FILE_BYTES
    if (truncated) scanTruncated = true
    const headBuffer = readFileHeadBuffer(full, Math.min(stat.size, MAX_DIAGNOSTIC_FILE_BYTES))
    bytesScanned += Math.min(stat.size, MAX_DIAGNOSTIC_FILE_BYTES)
    filesScanned += 1
    if (isUnityBinarySerialized(headBuffer)) {
      binarySerializedFiles.push(rel)
      if (STRUCTURE_EXTENSIONS.has(ext)) {
        if (ext === '.unity') binaryScenes += 1
        else binaryPrefabs += 1
        const structure = {
          path: rel,
          binary_serialized: true,
          parsed: false,
          gameobjects: 0,
          transforms: 0,
          monobehaviours: 0,
          prefab_instances: 0,
          root_objects: [],
          missing_scripts_count: 0,
          unresolved_script_guids_count: 0,
          unresolved_reference_guids_count: 0,
          truncated: false,
          bytes: stat.size,
        }
        if (ext === '.unity') sceneStructures.push(structure)
        else prefabStructures.push(structure)
      } else {
        binaryOther += 1
        referenceOnlyCount += 1
      }
      continue
    }
    const text = headBuffer.toString('utf8')
    const parsed = analyzeUnityYamlText(text, rel, guidIndex)
    missingScripts.push(...parsed.missingScripts)
    unresolvedRows.push(...parsed.unresolvedRows)
    if (STRUCTURE_EXTENSIONS.has(ext)) {
      parsed.structure.truncated = truncated
      parsed.structure.bytes = stat.size
      if (ext === '.unity') sceneStructures.push(parsed.structure)
      else prefabStructures.push(parsed.structure)
    } else {
      referenceOnlyCount += 1
    }
  }

  const issueRank = row => row.missing_scripts_count + row.unresolved_script_guids_count + row.unresolved_reference_guids_count
  sceneStructures.sort((a, b) => issueRank(b) - issueRank(a) || b.gameobjects - a.gameobjects || a.path.localeCompare(b.path))
  prefabStructures.sort((a, b) => issueRank(b) - issueRank(a) || b.gameobjects - a.gameobjects || a.path.localeCompare(b.path))

  const unresolvedScripts = unresolvedRows.filter(row => row.kind === 'script')
  const unresolvedReferences = unresolvedRows.filter(row => row.kind !== 'script')
  const packageCacheNote = guidIndex.packageCacheIndexed ? '' : '（未发现 Library/PackageCache；若工程尚未被 Unity 导入，包内脚本/资源可能被误报）'

  if (missingScripts.length) {
    pushIssue('error', 'MISSING_SCRIPT', `${missingScripts.length} 个 MonoBehaviour 的 m_Script GUID 全为 0（Unity 中通常显示 Missing Script）`, {
      files: [...new Set(missingScripts.map(item => item.file))].slice(0, 8),
    })
  }
  if (unresolvedScripts.length) {
    pushIssue('warning', 'UNRESOLVED_SCRIPT_GUID', `${unresolvedScripts.length} 个脚本引用 GUID 未在 .meta 索引中找到${packageCacheNote}`, {
      files: [...new Set(unresolvedScripts.map(item => item.file))].slice(0, 8),
    })
  }
  if (unresolvedReferences.length) {
    pushIssue('warning', 'UNRESOLVED_ASSET_REFERENCE', `${unresolvedReferences.length} 个资源/预制体引用 GUID 未在 .meta 索引中找到${packageCacheNote}`, {
      files: [...new Set(unresolvedReferences.map(item => item.file))].slice(0, 8),
    })
  }

  const buildScenes = options.buildScenes || []
  const scenePathSet = new Set(files.filter(rel => /\.unity$/i.test(rel)))
  const missingSceneFiles = buildScenes
    .filter(scene => !scenePathSet.has(scene.path) && !fs.existsSync(path.join(projectRoot, scene.path)))
    .map(scene => scene.path)
  const sceneCounts = new Map()
  for (const scene of buildScenes) sceneCounts.set(scene.path, (sceneCounts.get(scene.path) || 0) + 1)
  const duplicateScenes = [...sceneCounts.entries()].filter(([, count]) => count > 1).map(([scenePath]) => scenePath)
  const enabledScenes = buildScenes.filter(scene => scene.enabled).length
  const buildScriptFiles = files.filter(rel => path.basename(rel) === BUILD_SCRIPT_FILENAME)
  const buildScriptHasBuildWindows = buildScriptFiles.some(rel => BUILD_GAME_METHOD_RE.test(readTextIfExists(path.join(projectRoot, rel))))

  const unresolvedAsmdefRefs = []
  for (const asm of options.assemblies || []) {
    for (const ref of asm.references) {
      const match = /^GUID:([0-9a-fA-F]{32})$/i.exec(String(ref))
      if (match && !guidIndex.map.has(match[1].toLowerCase())) unresolvedAsmdefRefs.push({ path: asm.path, reference: ref })
    }
  }
  if (unresolvedAsmdefRefs.length) {
    pushIssue('warning', 'ASMDEF_REFERENCE_UNRESOLVED', `${unresolvedAsmdefRefs.length} 个 asmdef GUID 引用未找到对应 .meta${packageCacheNote}`, {
      files: [...new Set(unresolvedAsmdefRefs.map(item => item.path))].slice(0, 8),
    })
  }

  if (missingSceneFiles.length) {
    pushIssue('error', 'BUILD_SCENE_MISSING', `EditorBuildSettings 引用了 ${missingSceneFiles.length} 个不存在的场景文件`, { files: missingSceneFiles.slice(0, 8) })
  }
  if (duplicateScenes.length) {
    pushIssue('warning', 'BUILD_SCENE_DUPLICATE', `EditorBuildSettings 中有 ${duplicateScenes.length} 个重复场景路径`, { files: duplicateScenes.slice(0, 8) })
  }
  if (buildScriptFiles.length && !buildScriptHasBuildWindows) {
    pushIssue('warning', 'BUILD_SCRIPT_MISSING_METHOD', `已存在 ${BUILD_SCRIPT_FILENAME}，但未找到 BuildWindows( 方法；unity_build_windows 可能无法执行（或由自定义构建方法替代）`, {
      files: buildScriptFiles.slice(0, 4),
    })
  }
  if (options.manifestParseError) {
    pushIssue('warning', 'MANIFEST_PARSE_ERROR', 'Packages/manifest.json 不是有效 JSON，依赖与 Test Framework 判断可能不准确')
  }
  if (options.invalidAsmdefs && options.invalidAsmdefs.length) {
    pushIssue('warning', 'ASMDEF_PARSE_ERROR', `${options.invalidAsmdefs.length} 个 asmdef 不是有效 JSON`, { files: options.invalidAsmdefs.slice(0, 8) })
  }
  if (binarySerializedFiles.length) {
    pushIssue('warning', 'BINARY_SERIALIZED_ASSET', `${binarySerializedFiles.length} 个 Unity 资源为二进制序列化（场景 ${binaryScenes} / 预制体 ${binaryPrefabs} / 其他 ${binaryOther}），静态 inspect 不解析其层级与引用；请用 game_unity_editor 的 get_hierarchy / project_info 读取`, {
      files: binarySerializedFiles.slice(0, 8),
    })
  }
  if (scanTruncated) {
    pushIssue('warning', 'SCAN_TRUNCATED', '部分场景/预制体超过单文件 8 MB 或总扫描 96 MB 上限，结构/引用统计可能不完整')
  }

  const summary = {
    errors: issues.filter(issue => issue.severity === 'error').length,
    warnings: issues.filter(issue => issue.severity === 'warning').length,
    missing_scripts: missingScripts.length,
    unresolved_scripts: unresolvedScripts.length,
    unresolved_references: unresolvedReferences.length,
    unresolved_asmdef_references: unresolvedAsmdefRefs.length,
    scenes_scanned: sceneStructures.length,
    prefabs_scanned: prefabStructures.length,
    assets_scanned: referenceOnlyCount,
    binary_serialized_files: binarySerializedFiles.length,
    binary_serialized_scenes: binaryScenes,
    binary_serialized_prefabs: binaryPrefabs,
    binary_serialized_other: binaryOther,
  }

  return {
    summary,
    issues: issues.slice(0, 40),
    issues_count: issues.length,
    missing_scripts: missingScripts.slice(0, 40),
    missing_scripts_count: missingScripts.length,
    missing_references: unresolvedRows.slice(0, 60),
    missing_references_count: unresolvedRows.length,
    scenes: sceneStructures.slice(0, 40),
    scenes_count: sceneStructures.length,
    prefabs: prefabStructures.slice(0, 60),
    prefabs_count: prefabStructures.length,
    build_config: {
      settings_present: options.buildSettingsPresent === true,
      settings_format: options.buildSettingsFormat || (options.buildSettingsPresent === true ? 'yaml' : 'missing'),
      settings_binary: options.buildSettingsFormat === 'binary',
      total_scenes: buildScenes.length,
      enabled_scenes: enabledScenes,
      scenes_on_disk: files.filter(rel => /\.unity$/i.test(rel)).length,
      missing_scene_files: missingSceneFiles,
      duplicate_scenes: duplicateScenes,
      active_build_scenes: buildScenes.filter(scene => scene.enabled).map(scene => scene.path),
      build_script_installed: buildScriptFiles.length > 0,
      build_script_has_build_windows: buildScriptHasBuildWindows,
      build_script_files: buildScriptFiles,
    },
    guid_index: {
      meta_files: guidIndex.filesRead,
      package_cache_indexed: guidIndex.packageCacheIndexed,
      truncated: guidIndex.truncated,
    },
    scan: {
      files_scanned: filesScanned,
      bytes_scanned: bytesScanned,
      truncated: scanTruncated,
    },
  }
}

export function inspectUnityProject(project, workspace) {
  const ws = resolveWorkspace(workspace)
  if (!project || project.engine !== 'unity') {
    throw new GameHarnessError('当前项目不是 Unity 项目', 'UNSUPPORTED_ENGINE')
  }
  const projectRoot = unityProjectPath(project, ws)
  if (!fs.existsSync(projectRoot)) {
    throw new GameHarnessError(`Unity 工程目录不存在：${projectRoot}`, 'UNITY_PROJECT_MISSING')
  }
  const assetsRoot = path.join(projectRoot, 'Assets')
  const files = fs.existsSync(assetsRoot) ? walkAssets(assetsRoot) : []
  const byType = {}
  const scenes = []
  const prefabs = []
  const materials = []
  const scripts = []
  const assemblies = []
  const bridgeFiles = []
  const buildScriptFiles = []
  const invalidAsmdefs = []

  for (const file of files) {
    const rel = toAssetPath(projectRoot, file)
    const ext = path.extname(file).toLowerCase()
    const type = classifyAsset(ext)
    byType[type] = (byType[type] || 0) + 1
    if (type === 'scene') scenes.push(rel)
    else if (type === 'prefab') prefabs.push(rel)
    else if (type === 'material') materials.push(rel)
    else if (type === 'script') {
      scripts.push(rel)
      if (path.basename(file) === 'HarnessBridge.cs') bridgeFiles.push(rel)
      if (path.basename(file) === BUILD_SCRIPT_FILENAME) buildScriptFiles.push(rel)
    } else if (type === 'asmdef') {
      let def = {}
      try { def = JSON.parse(fs.readFileSync(file, 'utf8')) } catch { def = {}; invalidAsmdefs.push(rel) }
      assemblies.push({
        path: rel,
        name: typeof def.name === 'string' ? def.name : path.basename(file, '.asmdef'),
        rootNamespace: typeof def.rootNamespace === 'string' ? def.rootNamespace : '',
        references: Array.isArray(def.references) ? def.references : [],
        includePlatforms: Array.isArray(def.includePlatforms) ? def.includePlatforms : [],
      })
    }
  }

  const versionText = readTextIfExists(path.join(projectRoot, 'ProjectSettings', 'ProjectVersion.txt'))
  const unityVersion = (/m_EditorVersion:\s*(\S+)/.exec(versionText) || [])[1] || ''
  const manifestText = readTextIfExists(path.join(projectRoot, 'Packages', 'manifest.json'))
  let manifestDependencies = {}
  let manifestParseError = false
  if (manifestText) {
    try {
      const manifest = JSON.parse(manifestText)
      manifestDependencies = manifest.dependencies && typeof manifest.dependencies === 'object' ? manifest.dependencies : {}
    } catch { manifestDependencies = {}; manifestParseError = true }
  }
  const lockText = readTextIfExists(path.join(projectRoot, 'Packages', 'packages-lock.json'))
  let lockTestFramework = null
  if (lockText) {
    try {
      const lock = JSON.parse(lockText)
      const entry = lock.dependencies && lock.dependencies['com.unity.test-framework']
      if (entry && typeof entry === 'object' && typeof entry.version === 'string' && entry.version.trim()) {
        lockTestFramework = {
          version: entry.version.trim(),
          source: typeof entry.source === 'string' ? entry.source : '',
        }
      }
    } catch { lockTestFramework = null }
  }
  const manifestTestFramework = typeof manifestDependencies['com.unity.test-framework'] === 'string'
    ? manifestDependencies['com.unity.test-framework'].trim()
    : ''
  const testFrameworkVersion = manifestTestFramework || lockTestFramework?.version || ''
  const testFrameworkSource = manifestTestFramework ? 'manifest' : (lockTestFramework ? (lockTestFramework.source || 'packages-lock') : '')
  const buildSettings = parseBuildScenes(projectRoot)
  const buildScenes = buildSettings.scenes
  const warnings = []
  if (!unityVersion) warnings.push('未找到 ProjectSettings/ProjectVersion.txt（工程可能还没被 Unity 打开过）')
  if (!manifestText) warnings.push('未找到 Packages/manifest.json（首次导入会自动生成或需要 scaffold 补齐）')
  if (!testFrameworkVersion) warnings.push('未在 Packages/manifest.json 或 packages-lock.json 找到 com.unity.test-framework；若 Unity 未解析到内置/传递测试框架，EditMode 测试可能无法运行')
  if (buildSettings.binary) warnings.push('ProjectSettings/EditorBuildSettings.asset 为二进制序列化，inspect 不静态解析构建场景（请用 game_unity_editor project_info 查看实际 Build Settings）')
  else if (scenes.length && !buildScenes.some(scene => scene.enabled)) warnings.push('EditorBuildSettings 中没有启用的场景')
  if (!bridgeFiles.length) warnings.push('尚未安装 HarnessBridge（首次调用 game_unity_editor 会自动补装）')
  if (!buildScriptFiles.length) warnings.push('尚未安装 BuildGame.cs（首次运行 unity_build_windows 会自动补装通用构建脚本）')

  const buildSettingsPresent = buildSettings.format !== 'missing'
  const diagnostics = buildDiagnostics(projectRoot, files.map(file => toAssetPath(projectRoot, file)), assetsRoot, warnings, {
    assemblies,
    buildScenes,
    buildSettingsPresent,
    buildSettingsFormat: buildSettings.format,
    manifestParseError,
    invalidAsmdefs,
  })

  return {
    projectRoot,
    unityVersion,
    packageCount: Object.keys(manifestDependencies).length,
    testFrameworkVersion,
    testFrameworkSource,
    buildScenes,
    bridgeInstalled: bridgeFiles.length > 0,
    bridgeFiles,
    buildScriptInstalled: buildScriptFiles.length > 0,
    buildScriptFiles,
    counts: {
      files: files.length,
      scripts: scripts.length,
      assemblies: assemblies.length,
      scenes: scenes.length,
      prefabs: prefabs.length,
      materials: materials.length,
    },
    byType,
    scenes,
    prefabs,
    materials,
    scripts,
    assemblies,
    warnings,
    diagnostics,
  }
}

export function formatInspection(info) {
  const lines = []
  lines.push(`Unity 工程：${info.projectRoot}`)
  const tfSource = info.testFrameworkSource && info.testFrameworkSource !== 'manifest' ? `（${info.testFrameworkSource}）` : ''
  lines.push(`版本：${info.unityVersion || '未知'} · 包 ${info.packageCount} 个 · Test Framework ${info.testFrameworkVersion ? `${info.testFrameworkVersion}${tfSource}` : '未配置'}`)
  lines.push(`资源：场景 ${info.counts.scenes} · 预制体 ${info.counts.prefabs} · 材质 ${info.counts.materials} · 脚本 ${info.counts.scripts} · asmdef ${info.counts.assemblies}`)
  if (info.assemblies.length) {
    lines.push('程序集：')
    for (const asm of info.assemblies) {
      const refs = asm.references.length ? ` → ${asm.references.join(', ')}` : ''
      const platforms = asm.includePlatforms.length ? ` [${asm.includePlatforms.join(',')}]` : ''
      lines.push(`- ${asm.name}${platforms}${refs} (${asm.path})`)
    }
  }
  if (info.scenes.length) lines.push(`场景列表：${info.scenes.join(' | ')}`)
  if (info.buildScenes.length) {
    lines.push(`构建场景：${info.buildScenes.map(s => `${s.path}${s.enabled ? '' : '(disabled)'}`).join(' | ')}`)
  }
  lines.push(`编辑器桥：${info.bridgeInstalled ? '已安装' : '未安装'}`)
  if (info.diagnostics) {
    const d = info.diagnostics
    const s = d.summary
    lines.push(`诊断：错误 ${s.errors} · 提醒 ${s.warnings} · 缺失脚本 ${s.missing_scripts} · 未解析脚本 GUID ${s.unresolved_scripts} · 未解析资源引用 ${s.unresolved_references}${s.binary_serialized_files ? ` · 二进制资源 ${s.binary_serialized_files}` : ''}`)
    const bc = d.build_config
    const buildScriptState = bc.build_script_installed
      ? (bc.build_script_has_build_windows ? '已安装（含 BuildWindows）' : '已安装（缺少 BuildWindows）')
      : '未安装'
    const missingScenes = bc.missing_scene_files.length ? `（缺失：${bc.missing_scene_files.slice(0, 4).join('、')}${bc.missing_scene_files.length > 4 ? '…' : ''}）` : ''
    if (bc.settings_binary) {
      lines.push(`构建配置：Build Settings 为二进制序列化（静态 inspect 未解析，请用 game_unity_editor project_info 读取） · 磁盘场景 ${bc.scenes_on_disk} · BuildGame.cs ${buildScriptState}`)
    } else {
      lines.push(`构建配置：启用场景 ${bc.enabled_scenes}/${bc.total_scenes} · 磁盘场景 ${bc.scenes_on_disk} · 缺失场景文件 ${bc.missing_scene_files.length}${missingScenes} · BuildGame.cs ${buildScriptState}`)
    }
    if (d.scenes.length) {
      lines.push('场景结构：')
      for (const scene of d.scenes.slice(0, 12)) {
        if (scene.binary_serialized) {
          lines.push(`- ${scene.path}：二进制序列化（静态 inspect 未解析层级，可用 game_unity_editor get_hierarchy 读取）`)
          continue
        }
        const roots = scene.root_objects.length ? `根对象：${scene.root_objects.slice(0, 6).join(', ')}` : '根对象：未识别'
        const extra = scene.missing_scripts_count ? ` · 缺失脚本 ${scene.missing_scripts_count}` : ''
        lines.push(`- ${scene.path}：${scene.gameobjects} 对象 / ${scene.transforms} Transform / ${scene.prefab_instances} 嵌套预制体 · ${roots}${extra}`)
      }
      if (d.scenes_count > 12) lines.push(`- …其余 ${d.scenes_count - 12} 个场景见结构化字段`)
    }
    if (d.prefabs.length) {
      lines.push('预制体结构：')
      for (const prefab of d.prefabs.slice(0, 12)) {
        if (prefab.binary_serialized) {
          lines.push(`- ${prefab.path}：二进制序列化（静态 inspect 未解析层级）`)
          continue
        }
        const roots = prefab.root_objects.length ? `根对象：${prefab.root_objects.slice(0, 6).join(', ')}` : '根对象：未识别'
        const extra = prefab.missing_scripts_count ? ` · 缺失脚本 ${prefab.missing_scripts_count}` : ''
        lines.push(`- ${prefab.path}：${prefab.gameobjects} 对象 / ${prefab.prefab_instances} 嵌套预制体 · ${roots}${extra}`)
      }
      if (d.prefabs_count > 12) lines.push(`- …其余 ${d.prefabs_count - 12} 个预制体见结构化字段`)
    }
    if (d.issues.length) {
      lines.push('诊断问题：')
      for (const issue of d.issues.slice(0, 10)) {
        const files = issue.files && issue.files.length ? `（${issue.files.slice(0, 4).join('、')}${issue.files.length > 4 ? '…' : ''}）` : ''
        lines.push(`- [${issue.severity}] ${issue.code}：${issue.message}${files}`)
      }
      if (d.issues_count > 10) lines.push(`- …其余 ${d.issues_count - 10} 个问题见结构化字段`)
    }
    if (d.missing_scripts.length) {
      lines.push('缺失脚本明细：')
      for (const item of d.missing_scripts.slice(0, 8)) {
        lines.push(`- ${item.file}${item.object_name ? ` · GameObject ${item.object_name}` : ''} · GUID ${item.guid}${item.line ? ` · 行 ${item.line}` : ''}`)
      }
    }
    if (d.missing_references.length) {
      lines.push('未解析引用明细：')
      const kindLabel = { script: '脚本', asset: '资源', prefab: '预制体' }
      for (const item of d.missing_references.slice(0, 10)) {
        lines.push(`- ${item.file} · ${kindLabel[item.kind] || item.kind} · GUID ${item.guid}${item.occurrences > 1 ? ` ×${item.occurrences}` : ''}`)
      }
      if (d.missing_references_count > 10) lines.push(`- …其余 ${d.missing_references_count - 10} 条见结构化字段`)
    }
  }
  if (info.warnings.length) {
    lines.push('提醒：')
    for (const warning of info.warnings) lines.push(`- ${warning}`)
  }
  return lines.join('\n')
}

export function ensureUnityBridge(project, workspace) {
  const projectRoot = unityProjectPath(project, resolveWorkspace(workspace))
  const destDir = path.join(projectRoot, 'Assets', 'GameHarness', 'Editor')
  const sourceDir = BRIDGE_SOURCE_CANDIDATES.find(dir => BRIDGE_FILES.every(name => fs.existsSync(path.join(dir, name))))
  if (!sourceDir) {
    throw new GameHarnessError('找不到内置的 HarnessBridge 源码，无法安装编辑器桥', 'BRIDGE_SOURCE_MISSING')
  }
  const copied = []
  for (const name of BRIDGE_FILES) {
    const src = path.join(sourceDir, name)
    const dst = path.join(destDir, name)
    if (fs.existsSync(dst)) continue
    fs.mkdirSync(destDir, { recursive: true })
    fs.copyFileSync(src, dst)
    copied.push(dst)
    const meta = `${src}.meta`
    if (fs.existsSync(meta) && !fs.existsSync(`${dst}.meta`)) fs.copyFileSync(meta, `${dst}.meta`)
  }
  return {
    projectRoot,
    destDir,
    installedNow: copied.length > 0,
    copied,
    installed: fs.existsSync(path.join(destDir, 'HarnessBridge.cs')),
  }
}

export const MIN_BRIDGE_VERSION = '0.7.23'

export function parseBridgeVersion(text) {
  const match = String(text || '').match(/const\s+string\s+BridgeVersion\s*=\s*"([^"]+)"/)
  return match ? match[1].trim() : ''
}

function compareSemver(a, b) {
  const parse = v => String(v).split('.').map(part => {
    const n = Number.parseInt(part, 10)
    return Number.isFinite(n) ? n : 0
  })
  const left = parse(a)
  const right = parse(b)
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const diff = (left[i] || 0) - (right[i] || 0)
    if (diff !== 0) return diff < 0 ? -1 : 1
  }
  return 0
}

export function assertBridgeActionSupport(bridge, action) {
  const bridgePath = path.join(bridge.destDir, 'HarnessBridge.cs')
  if (!fs.existsSync(bridgePath)) return
  const text = fs.readFileSync(bridgePath, 'utf8')
  const relative = path.relative(bridge.projectRoot, bridgePath).split(path.sep).join('/')
  const version = parseBridgeVersion(text)
  const upgradeHint = '请用最新模板的 Assets/GameHarness/Editor/HarnessBridge.cs 覆盖该文件后重试（templates/rollball-3d 或 templates/unity-slice 内包含最新桥）；已有旧桥不会被自动覆盖。'
  if (!version) {
    throw new GameHarnessError(
      `当前工程的编辑器桥过旧（${relative} 未声明 BridgeVersion，最低要求 ${MIN_BRIDGE_VERSION}），不能确认其行为与当前工具匹配。${upgradeHint}`,
      'BRIDGE_OUTDATED',
    )
  }
  if (compareSemver(version, MIN_BRIDGE_VERSION) < 0) {
    throw new GameHarnessError(
      `当前工程的编辑器桥版本过旧（${relative} BridgeVersion=${version}，最低要求 ${MIN_BRIDGE_VERSION}）。${upgradeHint}`,
      'BRIDGE_OUTDATED',
    )
  }
  if (text.includes(`case "${action}"`)) return
  throw new GameHarnessError(
    `当前工程的编辑器桥（${relative}，BridgeVersion=${version}）不支持动作 ${action}。${upgradeHint}`,
    'BRIDGE_OUTDATED',
  )
}

function findBuildGameClass(projectRoot, assetsRoot) {
  if (!fs.existsSync(assetsRoot)) return null
  for (const file of walkAssets(assetsRoot)) {
    if (path.extname(file).toLowerCase() !== '.cs') continue
    const text = readTextIfExists(file)
    if (!BUILD_GAME_NAMESPACE_RE.test(text) || !BUILD_GAME_CLASS_RE.test(text)) continue
    return {
      file,
      rel: toAssetPath(projectRoot, file),
      hasBuildWindows: BUILD_GAME_METHOD_RE.test(text),
    }
  }
  return null
}

export function ensureUnityBuildScript(project, workspace) {
  const projectRoot = unityProjectPath(project, resolveWorkspace(workspace))
  if (!fs.existsSync(projectRoot)) {
    throw new GameHarnessError(`Unity 工程目录不存在：${projectRoot}`, 'UNITY_PROJECT_MISSING')
  }
  const destDir = path.join(projectRoot, BUILD_SCRIPT_DEST_DIR)
  const dest = path.join(destDir, BUILD_SCRIPT_FILENAME)
  if (fs.existsSync(dest)) {
    const text = readTextIfExists(dest)
    if (!BUILD_GAME_METHOD_RE.test(text)) {
      throw new GameHarnessError(
        `检测到 ${toAssetPath(projectRoot, dest)}，但缺少 BuildWindows；请修复或删除后重试`,
        'BUILD_HELPER_CONFLICT',
      )
    }
    return {
      projectRoot,
      destination: dest,
      installedNow: false,
      copied: [],
      installed: true,
      source: 'installed',
    }
  }
  const existing = findBuildGameClass(projectRoot, path.join(projectRoot, 'Assets'))
  if (existing) {
    if (!existing.hasBuildWindows) {
      throw new GameHarnessError(
        `检测到已有 GameHarness.EditorTools.BuildGame（${existing.rel}）但缺少 BuildWindows；请修复或删除后重试`,
        'BUILD_HELPER_CONFLICT',
      )
    }
    return {
      projectRoot,
      destination: existing.file,
      existingFile: existing.rel,
      installedNow: false,
      copied: [],
      installed: true,
      source: 'existing',
    }
  }
  const source = BUILD_SCRIPT_SOURCE_CANDIDATES.find(file => fs.existsSync(file))
  if (!source) {
    throw new GameHarnessError('找不到内置的 BuildGame.cs 源码，无法自动安装构建入口', 'BUILD_HELPER_SOURCE_MISSING')
  }
  fs.mkdirSync(destDir, { recursive: true })
  fs.copyFileSync(source, dest)
  return {
    projectRoot,
    destination: dest,
    installedNow: true,
    copied: [dest],
    installed: true,
    source: 'bundled',
  }
}

function bridgeDir(ws) {
  return path.join(harnessDir(ws), 'bridge')
}

function newBridgeId() {
  return `${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`
}

const MAX_BATCH_OBJECTS = 200
const BATCH_OBJECT_KEYS = new Set(['name', 'primitive', 'parent', 'position', 'rotation', 'scale', 'material_path', 'mesh_path', 'prefab_path', 'add_collider'])
const BATCH_PRIMITIVES = new Set(['empty', 'cube', 'sphere', 'capsule', 'cylinder', 'plane', 'quad'])
const MAX_COMPONENT_PROPERTIES = 64
export const COMPONENT_PROPERTY_TYPES = ['float', 'int', 'bool', 'string', 'enum', 'vector2', 'vector3', 'vector4', 'color', 'object']
const COMPONENT_PROPERTY_KEYS = new Set(['name', 'type', 'value', 'component_type'])
const COMPONENT_ACTIONS = new Set(['get_component', 'add_component', 'set_component', 'remove_component'])
export const MATERIAL_PROPERTY_TYPES = ['float', 'range', 'int', 'color', 'vector', 'texture']
const MATERIAL_PROPERTY_KEYS = new Set(['name', 'type', 'value', 'scale', 'offset'])
const MATERIAL_ACTIONS = new Set(['get_material', 'set_material'])
const MESH_ACTIONS = new Set(['get_mesh', 'set_mesh'])
const MESH_ATTRIBUTES_ACTION = 'set_mesh_attributes'
const MESH_VERTICES_ACTION = 'set_mesh_vertices'
const MESH_TOPOLOGY_ACTION = 'set_mesh_topology'
const MESH_COPY_ACTION = 'copy_mesh_to_asset'
const MESH_SYNC_ACTION = 'sync_mesh_references'
const PREFAB_ACTIONS = new Set(['get_prefab', 'edit_prefab'])
const ANIMATION_ACTIONS = new Set(['get_animation_clip', 'set_animation_clip'])
export const ANIMATION_PROPERTY_TYPES = ['localPosition', 'localRotation', 'localScale']
export const ANIMATION_INTERPOLATIONS = ['linear', 'constant', 'smooth']
const MAX_ANIMATION_CURVES = 24
const MAX_ANIMATION_KEYS_PER_CURVE = 256
const MAX_ANIMATION_TOTAL_KEYS = 4096
const MAX_ANIMATION_BINDINGS = 64
const MAX_ANIMATION_TIME = 3600
const ANIMATION_KEY_FIELDS = new Set(['time', 'value', 'interpolation'])
const ANIMATION_CURVE_FIELDS = new Set(['path', 'property', 'keys'])
export const PREFAB_STEP_OPS = ['add_object', 'delete_object', 'rename_object', 'set_transform', 'set_parent', 'add_component', 'set_component', 'remove_component', 'assign_material']
const MAX_PREFAB_STEPS = 100
export const COPY_MESH_SOURCE_EXTENSIONS = ['.asset', '.obj', '.fbx', '.glb', '.gltf', '.dae', '.3ds', '.dxf', '.blend']
const MESH_FIELD_ACTIONS = new Set(['get_mesh', 'set_mesh', MESH_ATTRIBUTES_ACTION, MESH_VERTICES_ACTION, MESH_TOPOLOGY_ACTION])
const MESH_ONLY_FIELDS = ['translate', 'flip_winding', 'recalculate_normals', 'recalculate_tangents', 'include_geometry', 'normals', 'tangents', 'uvs', 'colors', 'clear_attributes', 'vertices']
export const MESH_TOPOLOGIES = ['triangles', 'quads', 'lines', 'line_strip', 'points']
export const MESH_ATTRIBUTE_NAMES = ['normal', 'tangent', 'uv0', 'color']
const MAX_MESH_TOPOLOGY_SUBMESHES = 16
const MAX_MESH_TOPOLOGY_INDICES = 131072
const MAX_MESH_VERTICES = 65536
const PREVIEW_ACTION = 'capture_preview'
export const RUNTIME_PREVIEW_ACTION = 'capture_runtime_preview'
const RUNTIME_PREVIEW_SHARED_FIELDS = ['output_path', 'width', 'height', 'background_color']
const RUNTIME_PREVIEW_ONLY_FIELDS = ['wait_frames', 'camera_path']
const MAX_RUNTIME_WAIT_FRAMES = 600
const DEFAULT_RUNTIME_WAIT_FRAMES = 30
const PREVIEW_ONLY_FIELDS = [
  'asset_path', 'output_path', 'width', 'height', 'background_color',
  'camera_position', 'camera_target', 'camera_up', 'camera_fov', 'camera_orthographic', 'camera_orthographic_size',
  'light_direction', 'light_color', 'light_intensity', 'ambient_color', 'transparent_background',
  'animation_object_path', 'animation_time',
]
const MAX_MATERIAL_SLOTS = 16
const MIN_PREVIEW_SIZE = 64
const MAX_PREVIEW_SIZE = 2048
const MIN_PREVIEW_FOV = 1
const MAX_PREVIEW_FOV = 179
const MIN_PREVIEW_ORTHO_SIZE = 0.01
const MAX_PREVIEW_ORTHO_SIZE = 10000
const MIN_PREVIEW_LIGHT_INTENSITY = 0.01
const MAX_PREVIEW_LIGHT_INTENSITY = 8
const MAX_MATERIAL_PROPERTIES = 64
const MAX_MATERIAL_KEYWORDS = 64
const MATERIAL_KEYWORD_RE = /^[A-Za-z_][A-Za-z0-9_]*$/
export const UI_CREATE_ACTION = 'create_ui_canvas'
export const UI_ADD_ACTION = 'add_ui_element'
export const UI_LAYOUT_ACTION = 'get_ui_layout'
export const UI_ELEMENT_TYPES = ['empty', 'panel', 'image', 'text', 'button']
export const UI_ANCHOR_PRESETS = ['top_left', 'top_center', 'top_right', 'middle_left', 'middle_center', 'middle_right', 'bottom_left', 'bottom_center', 'bottom_right', 'stretch']
export const UI_ALIGNMENTS = ['upper_left', 'upper_center', 'upper_right', 'middle_left', 'middle_center', 'middle_right', 'lower_left', 'lower_center', 'lower_right']
export const UI_LAYOUT_TYPES = ['horizontal', 'vertical', 'grid']
export const UI_LAYOUT_CONSTRAINTS = ['flexible', 'fixed_column_count', 'fixed_row_count']
export const UI_SCALE_MODES = ['constant_pixel_size', 'scale_with_screen_size']
const MAX_UI_ELEMENTS = 100
const MAX_UI_NAME_LENGTH = 128
const UI_PRESET_POINTS = {
  top_left: [[0, 1], [0, 1], [0, 1]],
  top_center: [[0.5, 1], [0.5, 1], [0.5, 1]],
  top_right: [[1, 1], [1, 1], [1, 1]],
  middle_left: [[0, 0.5], [0, 0.5], [0, 0.5]],
  middle_center: [[0.5, 0.5], [0.5, 0.5], [0.5, 0.5]],
  middle_right: [[1, 0.5], [1, 0.5], [1, 0.5]],
  bottom_left: [[0, 0], [0, 0], [0, 0]],
  bottom_center: [[0.5, 0], [0.5, 0], [0.5, 0]],
  bottom_right: [[1, 0], [1, 0], [1, 0]],
  stretch: [[0, 0], [1, 1], [0.5, 0.5]],
}

function isPathInside(parent, child) {
  const rel = path.relative(parent, child)
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
}

function normalizeSubmeshSpecs(raw, action = MESH_TOPOLOGY_ACTION, maxVertexCount = null) {
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new GameHarnessError(`${action} 需要非空 submeshes 数组，每项含 topology 与 indices`, 'INVALID_INPUT')
  }
  if (raw.length > MAX_MESH_TOPOLOGY_SUBMESHES) {
    throw new GameHarnessError(`${action} 最多 ${MAX_MESH_TOPOLOGY_SUBMESHES} 个子网格（收到 ${raw.length} 个）`, 'INVALID_INPUT')
  }
  let total = 0
  return raw.map((spec, index) => {
    const where = `${action}.submeshes[${index}]`
    if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
      throw new GameHarnessError(`${where} 必须是对象`, 'INVALID_INPUT')
    }
    for (const key of Object.keys(spec)) {
      if (key !== 'topology' && key !== 'indices') {
        throw new GameHarnessError(`${where}.${key} 不是支持的字段（仅 topology / indices）`, 'INVALID_INPUT')
      }
    }
    const topology = typeof spec.topology === 'string' ? spec.topology.trim().toLowerCase() : ''
    if (!MESH_TOPOLOGIES.includes(topology)) {
      throw new GameHarnessError(`${where}.topology 只能是 ${MESH_TOPOLOGIES.join(' / ')}`, 'INVALID_INPUT')
    }
    if (!Array.isArray(spec.indices) || spec.indices.length === 0) {
      throw new GameHarnessError(`${where}.indices 必须是非空整数数组`, 'INVALID_INPUT')
    }
    if (spec.indices.length > MAX_MESH_TOPOLOGY_INDICES) {
      throw new GameHarnessError(`${where}.indices 最多 ${MAX_MESH_TOPOLOGY_INDICES} 项`, 'INVALID_INPUT')
    }
    total += spec.indices.length
    if (total > MAX_MESH_TOPOLOGY_INDICES) {
      throw new GameHarnessError(`${action} 全部子网格索引合计最多 ${MAX_MESH_TOPOLOGY_INDICES} 项`, 'INVALID_INPUT')
    }
    if (spec.indices.some(value => !Number.isInteger(value) || value < 0)) {
      throw new GameHarnessError(`${where}.indices 必须全是非负整数（顶点索引）`, 'INVALID_INPUT')
    }
    if (maxVertexCount !== null) {
      const bad = spec.indices.find(value => value >= maxVertexCount)
      if (bad !== undefined) {
        throw new GameHarnessError(`${where}.indices 含越界索引 ${bad}（新顶点数 ${maxVertexCount}）`, 'INVALID_INPUT')
      }
    }
    const count = spec.indices.length
    if (topology === 'triangles' && count % 3 !== 0) {
      throw new GameHarnessError(`${where}.indices 使用 triangles 时长度必须能被 3 整除`, 'INVALID_INPUT')
    }
    if (topology === 'quads' && count % 4 !== 0) {
      throw new GameHarnessError(`${where}.indices 使用 quads 时长度必须能被 4 整除`, 'INVALID_INPUT')
    }
    if (topology === 'lines' && count % 2 !== 0) {
      throw new GameHarnessError(`${where}.indices 使用 lines 时长度必须能被 2 整除`, 'INVALID_INPUT')
    }
    if (topology === 'line_strip' && count < 2) {
      throw new GameHarnessError(`${where}.indices 使用 line_strip 时至少需要 2 个索引`, 'INVALID_INPUT')
    }
    return { topology, indices: spec.indices.slice() }
  })
}

function requireMeshAssetPath(raw, action) {
  const normalized = typeof raw === 'string' ? raw.trim().replace(/\\/g, '/') : ''
  if (!normalized || !normalized.startsWith('Assets/') || normalized.split('/').includes('..') || !normalized.toLowerCase().endsWith('.asset')) {
    throw new GameHarnessError(`${action} 需要 mesh_path，且必须是 Assets/ 下以 .asset 结尾的网格资产（例如 Assets/Art/Meshes/Rock.asset）`, 'INVALID_INPUT')
  }
  return normalized
}

function isValidFloat32(value) {
  return typeof value === 'number' && Number.isFinite(value) && Number.isFinite(Math.fround(value))
}

function normalizeFlatMeshArray(raw, where, label, { minItems = 1, maxItems = Infinity } = {}) {
  if (!Array.isArray(raw) || raw.length < minItems) {
    throw new GameHarnessError(`${where} 必须是至少 ${minItems} 个有限数字的${label}数组`, 'INVALID_INPUT')
  }
  if (raw.length > maxItems) {
    throw new GameHarnessError(`${where} 最多 ${maxItems} 项（收到 ${raw.length} 项）`, 'INVALID_INPUT')
  }
  return raw.map((value, index) => {
    if (!isValidFloat32(value)) {
      throw new GameHarnessError(`${where}[${index}] 必须是有限数字（float32 范围内，${label}）`, 'INVALID_INPUT')
    }
    return value
  })
}

function normalizeBatchObjectSpec(raw, index) {
  const where = `add_objects.objects[${index}]`
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new GameHarnessError(`${where} 必须是对象`, 'INVALID_INPUT')
  }
  for (const key of Object.keys(raw)) {
    if (!BATCH_OBJECT_KEYS.has(key)) {
      throw new GameHarnessError(`${where}.${key} 不是 add_objects 支持的字段`, 'INVALID_INPUT')
    }
  }
  const out = {}
  for (const key of ['name', 'primitive', 'parent', 'material_path', 'mesh_path', 'prefab_path']) {
    if (raw[key] === undefined || raw[key] === null) continue
    if (typeof raw[key] !== 'string') throw new GameHarnessError(`${where}.${key} 必须是字符串`, 'INVALID_INPUT')
    const value = raw[key].trim()
    if (value) out[key] = value
  }
  if (out.prefab_path && !out.prefab_path.toLowerCase().endsWith('.prefab')) {
    throw new GameHarnessError(`${where}.prefab_path 必须以 .prefab 结尾`, 'INVALID_INPUT')
  }
  if (out.primitive && !BATCH_PRIMITIVES.has(out.primitive.toLowerCase())) {
    throw new GameHarnessError(`${where}.primitive 只能是 ${[...BATCH_PRIMITIVES].join(' / ')}`, 'INVALID_INPUT')
  }
  if (out.material_path && !out.material_path.toLowerCase().endsWith('.mat')) {
    throw new GameHarnessError(`${where}.material_path 必须以 .mat 结尾`, 'INVALID_INPUT')
  }
  if (out.prefab_path && (out.primitive || out.mesh_path || out.material_path || raw.add_collider === true)) {
    throw new GameHarnessError(`${where}.prefab_path 不能与 primitive / mesh_path / material_path / add_collider 同时使用`, 'INVALID_INPUT')
  }
  if (out.primitive && out.mesh_path) {
    throw new GameHarnessError(`${where}.primitive 与 mesh_path 只能二选一，不能同时使用`, 'INVALID_INPUT')
  }
  for (const key of ['position', 'rotation', 'scale']) {
    if (raw[key] === undefined || raw[key] === null) continue
    if (!Array.isArray(raw[key]) || raw[key].length !== 3) {
      throw new GameHarnessError(`${where}.${key} 必须是 3 个数字`, 'INVALID_INPUT')
    }
    const values = raw[key].map(Number)
    if (values.some(value => !Number.isFinite(value))) {
      throw new GameHarnessError(`${where}.${key} 必须是 3 个有限数字`, 'INVALID_INPUT')
    }
    out[key] = values
  }
  if (raw.add_collider !== undefined && raw.add_collider !== null) {
    if (typeof raw.add_collider !== 'boolean') throw new GameHarnessError(`${where}.add_collider 必须是布尔值`, 'INVALID_INPUT')
    out.add_collider = raw.add_collider
  }
  return out
}

function normalizeComponentPropertySpec(raw, index, prefix = 'properties') {
  const where = `${prefix}[${index}]`
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new GameHarnessError(`${where} 必须是对象`, 'INVALID_INPUT')
  }
  for (const key of Object.keys(raw)) {
    if (!COMPONENT_PROPERTY_KEYS.has(key)) {
      throw new GameHarnessError(`${where}.${key} 不是组件属性支持的字段`, 'INVALID_INPUT')
    }
  }
  if (typeof raw.name !== 'string' || !raw.name.trim()) {
    throw new GameHarnessError(`${where}.name 必须是非空字符串（SerializedProperty 字段名，例如 m_Mass 或 speed）`, 'INVALID_INPUT')
  }
  const type = typeof raw.type === 'string' ? raw.type.trim().toLowerCase() : ''
  if (!COMPONENT_PROPERTY_TYPES.includes(type)) {
    throw new GameHarnessError(`${where}.type 只能是 ${COMPONENT_PROPERTY_TYPES.join(' / ')}`, 'INVALID_INPUT')
  }
  if (!Object.prototype.hasOwnProperty.call(raw, 'value')) {
    throw new GameHarnessError(`${where}.value 必填`, 'INVALID_INPUT')
  }
  const out = { name: raw.name.trim(), type }
  const componentType = raw.component_type
  if (componentType !== undefined && componentType !== null) {
    if (type !== 'object') throw new GameHarnessError(`${where}.component_type 只能与 type: object 一起使用`, 'INVALID_INPUT')
    if (typeof componentType !== 'string') throw new GameHarnessError(`${where}.component_type 必须是字符串`, 'INVALID_INPUT')
    const trimmed = componentType.trim()
    if (trimmed) {
      if (trimmed.includes('/') || trimmed.includes(',')) throw new GameHarnessError(`${where}.component_type 必须是类型名（如 Transform 或 My.Namespace.MyComponent）`, 'INVALID_INPUT')
      out.component_type = trimmed
    }
  }
  const value = raw.value
  const isFiniteNumber = v => typeof v === 'number' && Number.isFinite(v)
  const numbers = (lengths, label) => {
    if (!Array.isArray(value) || !lengths.includes(value.length) || value.some(v => !isFiniteNumber(v))) {
      const expected = lengths.length === 1 ? lengths[0] : `${lengths[lengths.length - 1]} 或 ${lengths[0]}`
      throw new GameHarnessError(`${where}.value 必须是 ${expected} 个有限数字（${label}）`, 'INVALID_INPUT')
    }
    return value.slice()
  }
  if (type === 'float') {
    if (!isFiniteNumber(value)) throw new GameHarnessError(`${where}.value 必须是有限数字`, 'INVALID_INPUT')
    out.float_value = value
  } else if (type === 'int') {
    if (!Number.isInteger(value)) throw new GameHarnessError(`${where}.value 必须是整数`, 'INVALID_INPUT')
    out.int_value = value
  } else if (type === 'bool') {
    if (typeof value !== 'boolean') throw new GameHarnessError(`${where}.value 必须是布尔值`, 'INVALID_INPUT')
    out.bool_value = value
  } else if (type === 'string') {
    if (typeof value !== 'string') throw new GameHarnessError(`${where}.value 必须是字符串`, 'INVALID_INPUT')
    out.string_value = value
  } else if (type === 'enum') {
    if (typeof value === 'string' && value.trim()) {
      out.string_value = value.trim()
    } else if (Number.isInteger(value)) {
      out.string_value = ''
      out.int_value = value
    } else {
      throw new GameHarnessError(`${where}.value 必须是枚举名（非空字符串）或整数索引/掩码，例如 "Fast" 或 2`, 'INVALID_INPUT')
    }
  } else if (type === 'vector2') {
    out.vector_value = numbers([2], 'vector2')
  } else if (type === 'vector3') {
    out.vector_value = numbers([3], 'vector3')
  } else if (type === 'vector4') {
    out.vector_value = numbers([4], 'vector4')
  } else if (type === 'color') {
    out.vector_value = numbers([3, 4], 'color')
  } else if (type === 'object') {
    if (value !== null && typeof value !== 'string') {
      throw new GameHarnessError(`${where}.value 必须是场景对象路径、Assets/ 资源路径、空字符串或 null`, 'INVALID_INPUT')
    }
    out.string_value = value === null ? '' : value.trim()
  }
  return out
}

function normalizeMaterialPropertySpec(raw, index) {
  const where = `properties[${index}]`
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new GameHarnessError(`${where} 必须是对象`, 'INVALID_INPUT')
  }
  for (const key of Object.keys(raw)) {
    if (!MATERIAL_PROPERTY_KEYS.has(key)) {
      throw new GameHarnessError(`${where}.${key} 不是材质属性支持的字段`, 'INVALID_INPUT')
    }
  }
  if (typeof raw.name !== 'string' || !raw.name.trim()) {
    throw new GameHarnessError(`${where}.name 必须是非空字符串（着色器属性名，例如 _Color 或 _MainTex）`, 'INVALID_INPUT')
  }
  const type = typeof raw.type === 'string' ? raw.type.trim().toLowerCase() : ''
  if (!MATERIAL_PROPERTY_TYPES.includes(type)) {
    throw new GameHarnessError(`${where}.type 只能是 ${MATERIAL_PROPERTY_TYPES.join(' / ')}`, 'INVALID_INPUT')
  }
  if (!Object.prototype.hasOwnProperty.call(raw, 'value')) {
    throw new GameHarnessError(`${where}.value 必填`, 'INVALID_INPUT')
  }
  const isFiniteNumber = v => typeof v === 'number' && Number.isFinite(v)
  const vector = (lengths, label) => {
    if (!Array.isArray(raw.value) || !lengths.includes(raw.value.length) || raw.value.some(v => !isFiniteNumber(v))) {
      const expected = lengths.length === 1 ? lengths[0] : `${lengths[0]} 或 ${lengths[1]}`
      throw new GameHarnessError(`${where}.value 必须是 ${expected} 个有限数字（${label}）`, 'INVALID_INPUT')
    }
    return raw.value.slice()
  }
  const out = { name: raw.name.trim(), type }
  const value = raw.value
  if (type === 'float' || type === 'range') {
    if (!isFiniteNumber(value)) throw new GameHarnessError(`${where}.value 必须是有限数字`, 'INVALID_INPUT')
    out.float_value = value
  } else if (type === 'int') {
    if (!Number.isInteger(value)) throw new GameHarnessError(`${where}.value 必须是整数`, 'INVALID_INPUT')
    out.int_value = value
  } else if (type === 'color') {
    out.vector_value = vector([3, 4], 'color')
  } else if (type === 'vector') {
    out.vector_value = vector([4], 'vector')
  } else if (type === 'texture') {
    if (value !== null && typeof value !== 'string') {
      throw new GameHarnessError(`${where}.value 必须是 Assets/ 下的贴图资产路径、空字符串或 null`, 'INVALID_INPUT')
    }
    const texturePath = value === null ? '' : value.trim()
    if (texturePath && (!texturePath.startsWith('Assets/') || texturePath.split('/').includes('..'))) {
      throw new GameHarnessError(`${where}.value（texture）必须是 Assets/ 下的资源路径、空字符串或 null`, 'INVALID_INPUT')
    }
    out.string_value = texturePath
    for (const key of ['scale', 'offset']) {
      if (raw[key] === undefined || raw[key] === null) continue
      if (!Array.isArray(raw[key]) || raw[key].length !== 2 || raw[key].some(v => !isFiniteNumber(v))) {
        throw new GameHarnessError(`${where}.${key} 必须是 2 个有限数字`, 'INVALID_INPUT')
      }
      out[key] = raw[key].slice()
    }
  }
  for (const key of ['scale', 'offset']) {
    if ((raw[key] !== undefined && raw[key] !== null) && type !== 'texture') {
      throw new GameHarnessError(`${where}.${key} 只能与 type: texture 一起使用`, 'INVALID_INPUT')
    }
  }
  return out
}

function normalizeMaterialKeywords(raw) {
  if (!Array.isArray(raw)) throw new GameHarnessError('keywords 必须是字符串数组（可传空数组清空全部关键字）', 'INVALID_INPUT')
  if (raw.length > MAX_MATERIAL_KEYWORDS) {
    throw new GameHarnessError(`keywords 单次最多 ${MAX_MATERIAL_KEYWORDS} 项（收到 ${raw.length} 项）`, 'INVALID_INPUT')
  }
  const seen = new Set()
  const out = []
  raw.forEach((value, index) => {
    if (typeof value !== 'string') throw new GameHarnessError(`keywords[${index}] 必须是字符串`, 'INVALID_INPUT')
    const keyword = value.trim()
    if (!keyword) throw new GameHarnessError(`keywords[${index}] 不能为空`, 'INVALID_INPUT')
    if (keyword.length > 128 || !MATERIAL_KEYWORD_RE.test(keyword)) {
      throw new GameHarnessError(`keywords[${index}] 必须是由字母、数字、下划线组成的标识符（例如 _EMISSION，最长 128 字符）`, 'INVALID_INPUT')
    }
    if (!seen.has(keyword)) {
      seen.add(keyword)
      out.push(keyword)
    }
  })
  return out
}

function requirePrefabAssetPath(raw, action) {
  const normalized = typeof raw === 'string' ? raw.trim().replace(/\\/g, '/') : ''
  if (!normalized || !normalized.startsWith('Assets/') || normalized.split('/').includes('..')
    || normalized.toLowerCase().endsWith('.meta') || !normalized.toLowerCase().endsWith('.prefab')) {
    throw new GameHarnessError(`${action} 需要 prefab_path，且必须是 Assets/ 下不带 .. 的 .prefab 路径（例如 Assets/Game/Prefabs/Gate.prefab）`, 'INVALID_INPUT')
  }
  return normalized
}

function requirePrefabMaterialPath(raw, where) {
  const normalized = typeof raw === 'string' ? raw.trim().replace(/\\/g, '/') : ''
  if (!normalized || !normalized.startsWith('Assets/') || normalized.split('/').includes('..') || !normalized.toLowerCase().endsWith('.mat')) {
    throw new GameHarnessError(`${where} 必须是 Assets/ 下不带 .. 的 .mat 路径（例如 Assets/Game/Materials/Accent.mat）`, 'INVALID_INPUT')
  }
  return normalized
}

function requireAnimationClipPath(raw, action) {
  const normalized = typeof raw === 'string' ? raw.trim().replace(/\\/g, '/') : ''
  if (!normalized || !normalized.startsWith('Assets/') || normalized.split('/').includes('..')
    || normalized.toLowerCase().endsWith('.meta') || !normalized.toLowerCase().endsWith('.anim')) {
    throw new GameHarnessError(`${action} 需要 animation_clip_path，且必须是 Assets/ 下不带 .. 的 .anim 路径（例如 Assets/Game/Animations/Door.anim）`, 'INVALID_INPUT')
  }
  return normalized
}

function normalizeAnimationTargetPath(raw, where) {
  if (raw === undefined || raw === null) return ''
  if (typeof raw !== 'string') throw new GameHarnessError(`${where} 必须是相对目标对象的路径字符串（根对象用空字符串）`, 'INVALID_INPUT')
  const normalized = raw.trim().replace(/\\/g, '/')
  if (!normalized) return ''
  if (normalized.startsWith('/') || normalized.endsWith('/') || normalized.includes('//')) {
    throw new GameHarnessError(`${where} 不能以 / 开头或结尾，也不能包含 //：${raw}`, 'INVALID_INPUT')
  }
  const parts = normalized.split('/')
  if (parts.some(part => !part || part === '.' || part === '..')) {
    throw new GameHarnessError(`${where} 不能包含 . 或 .. 路径段：${raw}`, 'INVALID_INPUT')
  }
  return parts.join('/')
}

function normalizeAnimationCurveSpec(raw, index) {
  const where = `set_animation_clip.curves[${index}]`
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new GameHarnessError(`${where} 必须是对象`, 'INVALID_INPUT')
  }
  for (const key of Object.keys(raw)) {
    if (!ANIMATION_CURVE_FIELDS.has(key)) {
      throw new GameHarnessError(`${where}.${key} 不是动画曲线支持的字段（可用 path / property / keys）`, 'INVALID_INPUT')
    }
  }
  const property = typeof raw.property === 'string' ? raw.property.trim() : ''
  if (!ANIMATION_PROPERTY_TYPES.includes(property)) {
    throw new GameHarnessError(`${where}.property 只能是 ${ANIMATION_PROPERTY_TYPES.join(' / ')}`, 'INVALID_INPUT')
  }
  const curvePath = normalizeAnimationTargetPath(raw.path, `${where}.path`)
  if (!Array.isArray(raw.keys) || raw.keys.length === 0) {
    throw new GameHarnessError(`${where}.keys 必须是非空关键帧数组`, 'INVALID_INPUT')
  }
  if (raw.keys.length > MAX_ANIMATION_KEYS_PER_CURVE) {
    throw new GameHarnessError(`${where}.keys 单条曲线最多 ${MAX_ANIMATION_KEYS_PER_CURVE} 个关键帧（收到 ${raw.keys.length} 个）`, 'INVALID_INPUT')
  }
  const valueLength = property === 'localRotation' ? 4 : 3
  let previousTime = -Infinity
  const keys = raw.keys.map((rawKey, keyIndex) => {
    const keyWhere = `${where}.keys[${keyIndex}]`
    if (!rawKey || typeof rawKey !== 'object' || Array.isArray(rawKey)) {
      throw new GameHarnessError(`${keyWhere} 必须是对象`, 'INVALID_INPUT')
    }
    for (const key of Object.keys(rawKey)) {
      if (!ANIMATION_KEY_FIELDS.has(key)) {
        throw new GameHarnessError(`${keyWhere}.${key} 不是关键帧支持的字段（可用 time / value / interpolation）`, 'INVALID_INPUT')
      }
    }
    if (typeof rawKey.time !== 'number' || !Number.isFinite(rawKey.time) || !Number.isFinite(Math.fround(rawKey.time))) {
      throw new GameHarnessError(`${keyWhere}.time 必须是有限数字`, 'INVALID_INPUT')
    }
    if (rawKey.time < 0 || rawKey.time > MAX_ANIMATION_TIME) {
      throw new GameHarnessError(`${keyWhere}.time 必须在 0–${MAX_ANIMATION_TIME} 秒之间`, 'INVALID_INPUT')
    }
    if (rawKey.time <= previousTime) {
      throw new GameHarnessError(`${keyWhere}.time 必须严格递增（前一个关键帧是 ${previousTime}）`, 'INVALID_INPUT')
    }
    previousTime = rawKey.time
    if (!Array.isArray(rawKey.value) || rawKey.value.length !== valueLength) {
      throw new GameHarnessError(`${keyWhere}.value 必须是 ${valueLength} 个有限数字（${property}）`, 'INVALID_INPUT')
    }
    const values = rawKey.value.map((value, valueIndex) => {
      if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isFinite(Math.fround(value)) || Math.abs(value) > 1e6) {
        throw new GameHarnessError(`${keyWhere}.value[${valueIndex}] 必须是 float32 范围内的有限数字（绝对值 ≤ 1e6）`, 'INVALID_INPUT')
      }
      return value
    })
    if (property === 'localRotation') {
      const length = Math.hypot(values[0], values[1], values[2], values[3])
      if (length < 1e-4) throw new GameHarnessError(`${keyWhere}.value 作为四元数不能是零向量（顺序 x,y,z,w）`, 'INVALID_INPUT')
    }
    let interpolation = 'linear'
    if (rawKey.interpolation !== undefined) {
      if (typeof rawKey.interpolation !== 'string') throw new GameHarnessError(`${keyWhere}.interpolation 必须是字符串`, 'INVALID_INPUT')
      interpolation = rawKey.interpolation.trim().toLowerCase()
      if (!ANIMATION_INTERPOLATIONS.includes(interpolation)) {
        throw new GameHarnessError(`${keyWhere}.interpolation 只能是 ${ANIMATION_INTERPOLATIONS.join(' / ')}`, 'INVALID_INPUT')
      }
    }
    return { time: rawKey.time, value: values, interpolation }
  })
  return { path: curvePath, property, keys }
}

function normalizePrefabStep(raw, index) {
  const where = `edit_prefab.steps[${index}]`
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new GameHarnessError(`${where} 必须是对象`, 'INVALID_INPUT')
  }
  if (typeof raw.op !== 'string' || !raw.op.trim()) {
    throw new GameHarnessError(`${where}.op 必填，可选：${PREFAB_STEP_OPS.join(' / ')}`, 'INVALID_INPUT')
  }
  const op = raw.op.trim().toLowerCase()
  if (!PREFAB_STEP_OPS.includes(op)) {
    throw new GameHarnessError(`${where}.op 不支持：${raw.op}；可选：${PREFAB_STEP_OPS.join(' / ')}`, 'INVALID_INPUT')
  }
  const allowedByOp = {
    add_object: new Set(['op', 'name', 'primitive', 'parent', 'position', 'rotation', 'scale', 'material_path', 'add_collider']),
    delete_object: new Set(['op', 'object_path']),
    rename_object: new Set(['op', 'object_path', 'new_name']),
    set_transform: new Set(['op', 'object_path', 'position', 'rotation', 'scale', 'active']),
    set_parent: new Set(['op', 'object_path', 'parent']),
    add_component: new Set(['op', 'object_path', 'component_type', 'properties']),
    set_component: new Set(['op', 'object_path', 'component_type', 'component_index', 'properties']),
    remove_component: new Set(['op', 'object_path', 'component_type', 'component_index']),
    assign_material: new Set(['op', 'object_path', 'material_path', 'material_paths']),
  }
  const allowed = allowedByOp[op]
  for (const key of Object.keys(raw)) {
    if (!allowed.has(key)) {
      throw new GameHarnessError(`${where}.${key} 不是 ${op} 支持的字段`, 'INVALID_INPUT')
    }
  }
  const out = { op }
  const requireObjectPath = () => {
    if (typeof raw.object_path !== 'string' || !raw.object_path.trim()) {
      throw new GameHarnessError(`${where}.object_path 必须是非空字符串（预制体内对象路径，含根对象名）`, 'INVALID_INPUT')
    }
    out.object_path = raw.object_path.trim()
  }
  const requireComponentType = () => {
    if (typeof raw.component_type !== 'string' || !raw.component_type.trim()) {
      throw new GameHarnessError(`${where}.component_type 必须是非空字符串（组件类名或全名）`, 'INVALID_INPUT')
    }
    const componentType = raw.component_type.trim()
    if (componentType.includes('/') || componentType.includes(',')) {
      throw new GameHarnessError(`${where}.component_type 必须是类型名（不能含 / 或 ,）`, 'INVALID_INPUT')
    }
    out.component_type = componentType
  }
  const optionalComponentIndex = () => {
    if (raw.component_index === undefined || raw.component_index === null) return
    if (!Number.isInteger(raw.component_index) || raw.component_index < 0) {
      throw new GameHarnessError(`${where}.component_index 必须是非负整数（0 起始）`, 'INVALID_INPUT')
    }
    out.component_index = raw.component_index
    out.has_component_index = true
  }
  const optionalVec3 = (key) => {
    if (raw[key] === undefined || raw[key] === null) return
    if (!Array.isArray(raw[key]) || raw[key].length !== 3 || raw[key].some(v => !isValidFloat32(v))) {
      throw new GameHarnessError(`${where}.${key} 必须是 3 个有限数字`, 'INVALID_INPUT')
    }
    out[key] = raw[key].slice()
  }
  if (op === 'add_object') {
    if (typeof raw.name !== 'string' || !raw.name.trim()) {
      throw new GameHarnessError(`${where}.name 必须是非空字符串（新对象名）`, 'INVALID_INPUT')
    }
    const name = raw.name.trim()
    if (name.includes('/') || name === '.' || name === '..') {
      throw new GameHarnessError(`${where}.name 不能包含 /、. 或 ..`, 'INVALID_INPUT')
    }
    out.name = name
    if (raw.primitive !== undefined && raw.primitive !== null) {
      if (typeof raw.primitive !== 'string' || !BATCH_PRIMITIVES.has(raw.primitive.trim().toLowerCase())) {
        throw new GameHarnessError(`${where}.primitive 只能是 ${[...BATCH_PRIMITIVES].join(' / ')}`, 'INVALID_INPUT')
      }
      out.primitive = raw.primitive.trim().toLowerCase()
    }
    if (raw.parent !== undefined && raw.parent !== null) {
      if (typeof raw.parent !== 'string') throw new GameHarnessError(`${where}.parent 必须是字符串（省略或空串表示挂到根对象）`, 'INVALID_INPUT')
      if (raw.parent.trim()) out.parent = raw.parent.trim()
    }
    optionalVec3('position')
    optionalVec3('rotation')
    optionalVec3('scale')
    if (raw.material_path !== undefined && raw.material_path !== null) {
      out.material_path = requirePrefabMaterialPath(raw.material_path, `${where}.material_path`)
    }
    if (raw.add_collider !== undefined && raw.add_collider !== null) {
      if (typeof raw.add_collider !== 'boolean') throw new GameHarnessError(`${where}.add_collider 必须是布尔值`, 'INVALID_INPUT')
      out.add_collider = raw.add_collider
    }
  } else if (op === 'delete_object') {
    requireObjectPath()
  } else if (op === 'rename_object') {
    requireObjectPath()
    if (typeof raw.new_name !== 'string' || !raw.new_name.trim()) {
      throw new GameHarnessError(`${where}.new_name 必须是非空字符串`, 'INVALID_INPUT')
    }
    const newName = raw.new_name.trim()
    if (newName.includes('/') || newName === '.' || newName === '..') {
      throw new GameHarnessError(`${where}.new_name 不能包含 /、. 或 ..`, 'INVALID_INPUT')
    }
    out.new_name = newName
  } else if (op === 'set_transform') {
    requireObjectPath()
    optionalVec3('position')
    optionalVec3('rotation')
    optionalVec3('scale')
    if (raw.active !== undefined && raw.active !== null) {
      if (typeof raw.active !== 'boolean') throw new GameHarnessError(`${where}.active 必须是布尔值`, 'INVALID_INPUT')
      out.active = raw.active
      out.set_active = true
    }
    if (!('position' in out) && !('rotation' in out) && !('scale' in out) && !out.set_active) {
      throw new GameHarnessError(`${where} (set_transform) 至少需要 position / rotation / scale / active 中的一项`, 'INVALID_INPUT')
    }
  } else if (op === 'set_parent') {
    requireObjectPath()
    if (typeof raw.parent !== 'string') {
      throw new GameHarnessError(`${where}.parent 必须是字符串（空字符串表示挂到根对象）`, 'INVALID_INPUT')
    }
    out.parent = raw.parent.trim()
  } else if (op === 'add_component' || op === 'set_component') {
    requireObjectPath()
    requireComponentType()
    if (op === 'set_component') optionalComponentIndex()
    if (raw.properties !== undefined && raw.properties !== null) {
      if (!Array.isArray(raw.properties) || raw.properties.length === 0) {
        throw new GameHarnessError(`${where}.properties 必须是非空数组（每项含 name/type/value）`, 'INVALID_INPUT')
      }
      if (raw.properties.length > MAX_COMPONENT_PROPERTIES) {
        throw new GameHarnessError(`${where}.properties 单次最多 ${MAX_COMPONENT_PROPERTIES} 项（收到 ${raw.properties.length} 项）`, 'INVALID_INPUT')
      }
      out.properties = raw.properties.map((spec, propIndex) => normalizeComponentPropertySpec(spec, propIndex, `${where}.properties`))
    } else if (op === 'set_component') {
      throw new GameHarnessError(`${where} (set_component) 需要非空 properties 数组，每项含 name/type/value`, 'INVALID_INPUT')
    }
  } else if (op === 'remove_component') {
    requireObjectPath()
    requireComponentType()
    optionalComponentIndex()
  } else if (op === 'assign_material') {
    requireObjectPath()
    const hasSingle = raw.material_path !== undefined && raw.material_path !== null
    const hasMulti = raw.material_paths !== undefined && raw.material_paths !== null
    if (hasSingle && hasMulti) throw new GameHarnessError(`${where} 不能同时传 material_path 和 material_paths`, 'INVALID_INPUT')
    if (!hasSingle && !hasMulti) throw new GameHarnessError(`${where} (assign_material) 需要 material_path 或 material_paths`, 'INVALID_INPUT')
    if (hasMulti) {
      if (!Array.isArray(raw.material_paths) || raw.material_paths.length === 0) {
        throw new GameHarnessError(`${where}.material_paths 必须是非空数组（按子网格顺序给出 .mat 路径）`, 'INVALID_INPUT')
      }
      if (raw.material_paths.length > MAX_MATERIAL_SLOTS) {
        throw new GameHarnessError(`${where}.material_paths 单次最多 ${MAX_MATERIAL_SLOTS} 项（收到 ${raw.material_paths.length} 项）`, 'INVALID_INPUT')
      }
      out.material_paths = raw.material_paths.map((value, matIndex) => requirePrefabMaterialPath(value, `${where}.material_paths[${matIndex}]`))
    } else {
      out.material_path = requirePrefabMaterialPath(raw.material_path, `${where}.material_path`)
    }
  }
  return out
}

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function normalizeUiName(raw, where, fallback = null) {
  if (raw === undefined || raw === null) {
    if (fallback !== null) return fallback
    throw new GameHarnessError(`${where} 需要非空字符串（UI 对象名，不能包含 / 或 \\）`, 'INVALID_INPUT')
  }
  if (typeof raw !== 'string') throw new GameHarnessError(`${where} 必须是字符串`, 'INVALID_INPUT')
  const value = raw.trim()
  if (!value) throw new GameHarnessError(`${where} 不能为空字符串`, 'INVALID_INPUT')
  if (value.length > MAX_UI_NAME_LENGTH) throw new GameHarnessError(`${where} 长度不能超过 ${MAX_UI_NAME_LENGTH}`, 'INVALID_INPUT')
  if (value.includes('/') || value.includes('\\') || value === '.' || value === '..') {
    throw new GameHarnessError(`${where} 不能包含 / 或 \\，也不能是 . 或 ..`, 'INVALID_INPUT')
  }
  return value
}

function normalizeUiPath(raw, where, options = {}) {
  const { allowEmpty = false } = options
  if (raw === undefined || raw === null) {
    if (allowEmpty) return ''
    throw new GameHarnessError(`${where} 需要对象路径字符串（如 Canvas/Header/Title）`, 'INVALID_INPUT')
  }
  if (typeof raw !== 'string') throw new GameHarnessError(`${where} 必须是对象路径字符串`, 'INVALID_INPUT')
  const value = raw.trim().replace(/\\/g, '/')
  if (!value) {
    if (allowEmpty) return ''
    throw new GameHarnessError(`${where} 不能为空字符串`, 'INVALID_INPUT')
  }
  const parts = value.split('/')
  if (parts.some(part => !part || part === '.' || part === '..')) {
    throw new GameHarnessError(`${where} 路径格式非法（不能有空段、.、..、首尾斜杠）：${raw}`, 'INVALID_INPUT')
  }
  return parts.join('/')
}

function requireUiScenePath(raw, action) {
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new GameHarnessError(`${action} 需要 scene_path（Assets/ 下已存在的 .unity 场景路径）`, 'INVALID_INPUT')
  }
  const normalized = raw.trim().replace(/\\/g, '/')
  if (!normalized.startsWith('Assets/') || normalized.split('/').includes('..') || !normalized.toLowerCase().endsWith('.unity')) {
    throw new GameHarnessError(`${action}.scene_path 必须是 Assets/ 下不带 .. 且以 .unity 结尾的场景路径`, 'INVALID_INPUT')
  }
  return normalized
}

function normalizeUiVector(raw, where, length, bounds = {}) {
  if (!Array.isArray(raw) || raw.length !== length) {
    throw new GameHarnessError(`${where} 必须是 ${length} 个数字的数组`, 'INVALID_INPUT')
  }
  const values = raw.map((value) => {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new GameHarnessError(`${where} 的每一项必须是有限数字`, 'INVALID_INPUT')
    }
    if (bounds.integer && !Number.isInteger(value)) {
      throw new GameHarnessError(`${where} 的每一项必须是整数`, 'INVALID_INPUT')
    }
    if (bounds.min !== undefined && value < bounds.min) {
      throw new GameHarnessError(`${where} 每项必须在 ${bounds.min}–${bounds.max} 之间`, 'INVALID_INPUT')
    }
    if (bounds.max !== undefined && value > bounds.max) {
      throw new GameHarnessError(`${where} 每项必须在 ${bounds.min}–${bounds.max} 之间`, 'INVALID_INPUT')
    }
    return value
  })
  return values
}

function normalizeUiColor(raw, where) {
  if (!Array.isArray(raw) || (raw.length !== 3 && raw.length !== 4)) {
    throw new GameHarnessError(`${where} 必须是 3 或 4 个 0–1 之间的数字`, 'INVALID_INPUT')
  }
  const values = raw.map((value) => {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) {
      throw new GameHarnessError(`${where} 必须是 3 或 4 个 0–1 之间的数字`, 'INVALID_INPUT')
    }
    return value
  })
  return values.length === 3 ? [...values, 1] : values
}

function normalizeUiAlignment(raw, where, fallback = null) {
  if (raw === undefined || raw === null) {
    if (fallback !== null) return fallback
    throw new GameHarnessError(`${where} 需要对齐方式（${UI_ALIGNMENTS.join(' / ')}）`, 'INVALID_INPUT')
  }
  if (typeof raw !== 'string') throw new GameHarnessError(`${where} 必须是字符串（${UI_ALIGNMENTS.join(' / ')}）`, 'INVALID_INPUT')
  let value = raw.trim().toLowerCase()
  if (value === 'center') value = 'middle_center'
  if (!UI_ALIGNMENTS.includes(value)) {
    throw new GameHarnessError(`${where} 只能是 ${UI_ALIGNMENTS.join(' / ')}${value === 'middle_center' ? '' : '（center 可作 middle_center 别名）'}`, 'INVALID_INPUT')
  }
  return value
}

function normalizeUiAnchorPreset(raw, where) {
  if (raw === undefined || raw === null) return 'middle_center'
  if (typeof raw !== 'string') throw new GameHarnessError(`${where} 必须是锚点预设字符串`, 'INVALID_INPUT')
  let value = raw.trim().toLowerCase()
  if (value === 'center') value = 'middle_center'
  if (!UI_ANCHOR_PRESETS.includes(value)) {
    throw new GameHarnessError(`${where} 只能是 ${UI_ANCHOR_PRESETS.join(' / ')}（center 可作 middle_center 别名）`, 'INVALID_INPUT')
  }
  return value
}

function normalizeUiLayoutSpec(raw, where) {
  if (!isPlainObject(raw)) throw new GameHarnessError(`${where} 必须是对象`, 'INVALID_INPUT')
  const allowed = ['type', 'padding', 'spacing', 'cell_size', 'child_alignment', 'constraint', 'constraint_count', 'child_control_width', 'child_control_height', 'child_force_expand_width', 'child_force_expand_height']
  for (const key of Object.keys(raw)) {
    if (!allowed.includes(key)) throw new GameHarnessError(`${where}.${key} 不是支持的字段（仅 ${allowed.join(' / ')}）`, 'INVALID_INPUT')
  }
  if (typeof raw.type !== 'string' || !UI_LAYOUT_TYPES.includes(raw.type.trim().toLowerCase())) {
    throw new GameHarnessError(`${where}.type 只能是 ${UI_LAYOUT_TYPES.join(' / ')}`, 'INVALID_INPUT')
  }
  const type = raw.type.trim().toLowerCase()
  let padding = [0, 0, 0, 0]
  if (raw.padding !== undefined) padding = normalizeUiVector(raw.padding, `${where}.padding`, 4, { min: 0, max: 4096, integer: true })
  let spacing = [0, 0]
  if (type === 'grid') {
    if (raw.spacing !== undefined) spacing = normalizeUiVector(raw.spacing, `${where}.spacing`, 2, { min: 0, max: 10000 })
  } else if (raw.spacing !== undefined) {
    if (typeof raw.spacing !== 'number' || !Number.isFinite(raw.spacing) || raw.spacing < 0 || raw.spacing > 10000) {
      throw new GameHarnessError(`${where}.spacing 在 ${type} 布局组中必须是 0–10000 的数字`, 'INVALID_INPUT')
    }
    spacing = [raw.spacing, 0]
  }
  let cellSize = [0, 0]
  let constraint = ''
  let constraintCount = 0
  if (type === 'grid') {
    cellSize = raw.cell_size === undefined ? [100, 100] : normalizeUiVector(raw.cell_size, `${where}.cell_size`, 2, { min: 0.01, max: 100000 })
    if (raw.constraint === undefined) constraint = 'flexible'
    else {
      if (typeof raw.constraint !== 'string' || !UI_LAYOUT_CONSTRAINTS.includes(raw.constraint.trim().toLowerCase())) {
        throw new GameHarnessError(`${where}.constraint 只能是 ${UI_LAYOUT_CONSTRAINTS.join(' / ')}`, 'INVALID_INPUT')
      }
      constraint = raw.constraint.trim().toLowerCase()
    }
    if (raw.constraint_count === undefined) constraintCount = 2
    else {
      if (!Number.isInteger(raw.constraint_count) || raw.constraint_count < 1 || raw.constraint_count > 100) {
        throw new GameHarnessError(`${where}.constraint_count 必须是 1–100 的整数`, 'INVALID_INPUT')
      }
      constraintCount = raw.constraint_count
    }
    for (const key of ['child_control_width', 'child_control_height', 'child_force_expand_width', 'child_force_expand_height']) {
      if (raw[key] !== undefined) throw new GameHarnessError(`${where}.${key} 只能用于 horizontal / vertical 布局组（grid 不支持）`, 'INVALID_INPUT')
    }
  } else {
    for (const key of ['cell_size', 'constraint', 'constraint_count']) {
      if (raw[key] !== undefined) throw new GameHarnessError(`${where}.${key} 只能用于 grid 布局组`, 'INVALID_INPUT')
    }
  }
  const readBool = (key, fallback) => {
    if (raw[key] === undefined) return fallback
    if (typeof raw[key] !== 'boolean') throw new GameHarnessError(`${where}.${key} 必须是布尔值`, 'INVALID_INPUT')
    return raw[key]
  }
  const childAlignment = normalizeUiAlignment(raw.child_alignment, `${where}.child_alignment`, 'upper_left')
  return {
    type,
    padding,
    spacing,
    cell_size: cellSize,
    child_alignment: childAlignment,
    constraint,
    constraint_count: constraintCount,
    child_control_width: type === 'grid' ? false : readBool('child_control_width', false),
    child_control_height: type === 'grid' ? false : readBool('child_control_height', false),
    child_force_expand_width: type === 'grid' ? false : readBool('child_force_expand_width', false),
    child_force_expand_height: type === 'grid' ? false : readBool('child_force_expand_height', false),
  }
}

function normalizeUiElementSpec(raw, index, canvasPath) {
  const where = `add_ui_element.elements[${index}]`
  if (!isPlainObject(raw)) throw new GameHarnessError(`${where} 必须是对象`, 'INVALID_INPUT')
  const allowed = ['name', 'type', 'parent', 'anchor_preset', 'anchor_min', 'anchor_max', 'pivot', 'anchored_position', 'size_delta', 'color', 'text', 'font_size', 'alignment', 'raycast_target', 'interactable', 'layout']
  for (const key of Object.keys(raw)) {
    if (!allowed.includes(key)) throw new GameHarnessError(`${where}.${key} 不是支持的字段（仅 ${allowed.join(' / ')}）`, 'INVALID_INPUT')
  }
  if (typeof raw.type !== 'string' || !UI_ELEMENT_TYPES.includes(raw.type.trim().toLowerCase())) {
    throw new GameHarnessError(`${where}.type 只能是 ${UI_ELEMENT_TYPES.join(' / ')}`, 'INVALID_INPUT')
  }
  const type = raw.type.trim().toLowerCase()
  const name = normalizeUiName(raw.name, `${where}.name`)
  let parent = canvasPath
  if (raw.parent !== undefined && raw.parent !== null) {
    const normalizedParent = normalizeUiPath(raw.parent, `${where}.parent`, { allowEmpty: true })
    if (normalizedParent) {
      if (normalizedParent !== canvasPath && !normalizedParent.startsWith(`${canvasPath}/`)) {
        throw new GameHarnessError(`${where}.parent 必须是 canvas_path（${canvasPath}）或其下级对象路径`, 'INVALID_INPUT')
      }
      parent = normalizedParent
    }
  }
  const preset = normalizeUiAnchorPreset(raw.anchor_preset, `${where}.anchor_preset`)
  const point = UI_PRESET_POINTS[preset]
  const anchorMin = raw.anchor_min === undefined ? point[0].slice() : normalizeUiVector(raw.anchor_min, `${where}.anchor_min`, 2, { min: 0, max: 1 })
  const anchorMax = raw.anchor_max === undefined ? point[1].slice() : normalizeUiVector(raw.anchor_max, `${where}.anchor_max`, 2, { min: 0, max: 1 })
  if (anchorMin[0] > anchorMax[0] || anchorMin[1] > anchorMax[1]) {
    throw new GameHarnessError(`${where}.anchor_min 不能大于 anchor_max`, 'INVALID_INPUT')
  }
  const pivot = raw.pivot === undefined ? point[2].slice() : normalizeUiVector(raw.pivot, `${where}.pivot`, 2, { min: 0, max: 1 })
  const anchoredPosition = raw.anchored_position === undefined ? [0, 0] : normalizeUiVector(raw.anchored_position, `${where}.anchored_position`, 2, { min: -1000000, max: 1000000 })
  const stretched = preset === 'stretch' || anchorMin[0] !== anchorMax[0] || anchorMin[1] !== anchorMax[1]
  const sizeDelta = raw.size_delta === undefined
    ? (stretched ? [0, 0] : [100, 100])
    : normalizeUiVector(raw.size_delta, `${where}.size_delta`, 2, { min: -1000000, max: 1000000 })
  let color = null
  if (type === 'empty') {
    if (raw.color !== undefined) throw new GameHarnessError(`${where}.color 只能用于带 Graphic 的元素（panel / image / text / button）`, 'INVALID_INPUT')
  } else {
    color = raw.color === undefined ? [1, 1, 1, 1] : normalizeUiColor(raw.color, `${where}.color`)
  }
  let raycastTarget = false
  if (type === 'empty') {
    if (raw.raycast_target !== undefined) throw new GameHarnessError(`${where}.raycast_target 只能用于带 Graphic 的元素（panel / image / text / button）`, 'INVALID_INPUT')
  } else {
    if (raw.raycast_target !== undefined && typeof raw.raycast_target !== 'boolean') {
      throw new GameHarnessError(`${where}.raycast_target 必须是布尔值`, 'INVALID_INPUT')
    }
    raycastTarget = raw.raycast_target === undefined ? type !== 'text' : raw.raycast_target
  }
  for (const key of ['text', 'font_size', 'alignment']) {
    if (type !== 'text' && raw[key] !== undefined) {
      throw new GameHarnessError(`${where}.${key} 只能用于 text 元素`, 'INVALID_INPUT')
    }
  }
  if (type !== 'button' && raw.interactable !== undefined) {
    throw new GameHarnessError(`${where}.interactable 只能用于 button 元素`, 'INVALID_INPUT')
  }
  const out = {
    name,
    type,
    parent,
    anchor_min: anchorMin,
    anchor_max: anchorMax,
    pivot,
    anchored_position: anchoredPosition,
    size_delta: sizeDelta,
    raycast_target: raycastTarget,
    has_raycast_target: type !== 'empty',
  }
  if (type !== 'empty') out.color = color
  if (type === 'text') {
    let textValue = 'Text'
    if (raw.text !== undefined) {
      if (typeof raw.text !== 'string') throw new GameHarnessError(`${where}.text 必须是字符串`, 'INVALID_INPUT')
      if (raw.text.length > 2000) throw new GameHarnessError(`${where}.text 长度不能超过 2000`, 'INVALID_INPUT')
      textValue = raw.text
    }
    let fontSize = 24
    if (raw.font_size !== undefined) {
      if (!Number.isInteger(raw.font_size) || raw.font_size < 1 || raw.font_size > 512) {
        throw new GameHarnessError(`${where}.font_size 必须是 1–512 的整数`, 'INVALID_INPUT')
      }
      fontSize = raw.font_size
    }
    out.text = textValue
    out.font_size = fontSize
    out.alignment = normalizeUiAlignment(raw.alignment, `${where}.alignment`, 'middle_center')
  }
  if (type === 'button') {
    if (raw.interactable !== undefined && typeof raw.interactable !== 'boolean') {
      throw new GameHarnessError(`${where}.interactable 必须是布尔值`, 'INVALID_INPUT')
    }
    out.interactable = raw.interactable === undefined ? true : raw.interactable
    out.has_interactable = true
  }
  if (raw.layout !== undefined) out.layout = normalizeUiLayoutSpec(raw.layout, `${where}.layout`)
  return out
}
export function buildRequestPayload(action, args, options = {}) {
  if (!EDITOR_ACTIONS.includes(action)) {
    throw new GameHarnessError(`未知编辑器动作：${action}；可用：${EDITOR_ACTIONS.join(' / ')}`, 'INVALID_ACTION')
  }
  const a = args && typeof args === 'object' ? args : {}
  const payload = { action }
  if (action !== 'edit_prefab' && a.steps !== undefined) {
    throw new GameHarnessError('steps 只能用于 edit_prefab', 'INVALID_INPUT')
  }
  if (action !== MESH_COPY_ACTION) {
    for (const key of ['source_path', 'mesh_name', 'mesh_index', 'overwrite']) {
      if (a[key] !== undefined) {
        throw new GameHarnessError(`${key} 只能用于 copy_mesh_to_asset`, 'INVALID_INPUT')
      }
    }
  }
  if (!MESH_FIELD_ACTIONS.has(action)) {
    for (const key of MESH_ONLY_FIELDS) {
      if (a[key] !== undefined) {
        throw new GameHarnessError(`${key} 只能用于 get_mesh / set_mesh / set_mesh_attributes / set_mesh_vertices / set_mesh_topology`, 'INVALID_INPUT')
      }
    }
  }
  if (action !== MESH_TOPOLOGY_ACTION && action !== MESH_VERTICES_ACTION && a.submeshes !== undefined) {
    throw new GameHarnessError('submeshes 只能用于 set_mesh_topology / set_mesh_vertices', 'INVALID_INPUT')
  }
  if (action !== PREVIEW_ACTION) {
    for (const key of PREVIEW_ONLY_FIELDS) {
      if (action === MESH_COPY_ACTION && key === 'asset_path') continue
      if (action === RUNTIME_PREVIEW_ACTION && RUNTIME_PREVIEW_SHARED_FIELDS.includes(key)) continue
      if (a[key] !== undefined) {
        throw new GameHarnessError(`${key} 只能用于 capture_preview`, 'INVALID_INPUT')
      }
    }
  }
  if (action !== RUNTIME_PREVIEW_ACTION) {
    for (const key of RUNTIME_PREVIEW_ONLY_FIELDS) {
      if (a[key] !== undefined) {
        throw new GameHarnessError(`${key} 只能用于 capture_runtime_preview`, 'INVALID_INPUT')
      }
    }
  }
  if (action !== PREVIEW_ACTION && !ANIMATION_ACTIONS.has(action) && a.animation_clip_path !== undefined) {
    throw new GameHarnessError('animation_clip_path 只能用于 get_animation_clip / set_animation_clip / capture_preview', 'INVALID_INPUT')
  }
  const uiCreateOnlyFields = ['ui_scale_mode', 'ui_scale_factor', 'ui_reference_resolution', 'ui_match_width_or_height', 'ui_sort_order', 'ui_pixel_perfect', 'ui_event_system']
  if (action !== UI_CREATE_ACTION) {
    for (const key of uiCreateOnlyFields) {
      if (a[key] !== undefined) throw new GameHarnessError(`${key} 只能用于 create_ui_canvas`, 'INVALID_INPUT')
    }
  }
  if (action !== UI_ADD_ACTION && action !== UI_LAYOUT_ACTION && a.canvas_path !== undefined) {
    throw new GameHarnessError('canvas_path 只能用于 add_ui_element / get_ui_layout', 'INVALID_INPUT')
  }
  if (action !== UI_ADD_ACTION && a.elements !== undefined) {
    throw new GameHarnessError('elements 只能用于 add_ui_element', 'INVALID_INPUT')
  }
  if (action !== UI_ADD_ACTION) {
    for (const key of ['anchor_preset', 'anchor_min', 'anchor_max', 'pivot', 'anchored_position', 'size_delta', 'raycast_target', 'interactable', 'font_size', 'alignment', 'layout']) {
      if (a[key] !== undefined) throw new GameHarnessError(`${key} 只能用于 add_ui_element`, 'INVALID_INPUT')
    }
    if (a.text !== undefined) throw new GameHarnessError('text 只能用于 add_ui_element', 'INVALID_INPUT')
  }
  const copyString = (key) => { if (typeof a[key] === 'string' && a[key].trim()) payload[key] = a[key].trim() }
  const copyArray = (key) => { if (Array.isArray(a[key])) payload[key] = a[key].map(Number) }
  for (const key of ['scene_path', 'asset_folder', 'asset_type', 'filter', 'name', 'new_name', 'primitive', 'parent', 'material_path', 'prefab_path', 'object_path', 'component_type', 'shader', 'shape', 'mesh_path']) copyString(key)
  for (const key of ['position', 'rotation', 'scale', 'color', 'size']) copyArray(key)
  for (const key of ['segments', 'seed']) {
    if (Number.isFinite(Number(a[key]))) payload[key] = Math.trunc(Number(a[key]))
  }
  for (const key of ['scene_paths']) {
    if (Array.isArray(a[key])) payload[key] = a[key].map(value => String(value).trim()).filter(Boolean)
  }
  for (const key of ['include_default_objects', 'save', 'set_build_scene', 'add_collider']) {
    if (typeof a[key] === 'boolean') payload[key] = a[key]
  }
  if (payload.action === 'add_object' || payload.action === 'add_objects' || payload.action === 'set_object' || payload.action === 'delete_object' || payload.action === 'instantiate_prefab' || payload.action === 'add_component' || payload.action === 'set_component' || payload.action === 'remove_component' || payload.action === 'create_scene' || payload.action === 'assign_material') {
    if (!('save' in payload)) payload.save = true
  }
  if (payload.action === 'set_object') {
    if (!payload.object_path) throw new GameHarnessError('set_object 需要 object_path', 'INVALID_INPUT')
    if (Object.prototype.hasOwnProperty.call(a, 'new_name')) {
      if (typeof a.new_name !== 'string' || !a.new_name.trim()) {
        throw new GameHarnessError('set_object.new_name 必须是非空字符串', 'INVALID_INPUT')
      }
      const trimmed = a.new_name.trim()
      if (trimmed.includes('/') || trimmed === '.' || trimmed === '..') {
        throw new GameHarnessError('set_object.new_name 不能包含 /、. 或 ..', 'INVALID_INPUT')
      }
    }
    if (Object.prototype.hasOwnProperty.call(a, 'parent')) {
      if (typeof a.parent !== 'string') throw new GameHarnessError('set_object.parent 必须是字符串（空字符串表示移到场景根）', 'INVALID_INPUT')
      payload.parent = a.parent.trim()
      payload.reparent = true
    }
    if (Object.prototype.hasOwnProperty.call(a, 'active')) {
      if (typeof a.active !== 'boolean') throw new GameHarnessError('set_object.active 必须是布尔值', 'INVALID_INPUT')
      payload.active = a.active
      payload.set_active = true
    }
    for (const key of ['position', 'rotation', 'scale']) {
      if (a[key] === undefined) continue
      if (!Array.isArray(a[key]) || a[key].length !== 3 || a[key].some(value => !Number.isFinite(Number(value)))) {
        throw new GameHarnessError(`set_object.${key} 必须是 3 个有限数字`, 'INVALID_INPUT')
      }
    }
    const changes = ['new_name', 'reparent', 'position', 'rotation', 'scale', 'set_active']
    if (!changes.some(key => key in payload)) {
      throw new GameHarnessError('set_object 至少需要 new_name / parent / position / rotation / scale / active 中的一项', 'INVALID_INPUT')
    }
  }
  if (payload.action === 'delete_object' && !payload.object_path) {
    throw new GameHarnessError('delete_object 需要 object_path', 'INVALID_INPUT')
  }
  if (payload.action === 'instantiate_prefab') {
    if (!payload.prefab_path || !payload.prefab_path.toLowerCase().endsWith('.prefab')) {
      throw new GameHarnessError('instantiate_prefab 需要 prefab_path，且必须以 .prefab 结尾', 'INVALID_INPUT')
    }
  }
  if (COMPONENT_ACTIONS.has(payload.action)) {
    if (a.keywords !== undefined) throw new GameHarnessError(`${payload.action} 不接受 keywords（仅 set_material 使用）`, 'INVALID_INPUT')
    if (!payload.object_path) throw new GameHarnessError(`${payload.action} 需要 object_path`, 'INVALID_INPUT')
    if (!payload.component_type) throw new GameHarnessError(`${payload.action} 需要 component_type（组件类名或全名，如 Rigidbody 或 My.Namespace.ProbeTunable）`, 'INVALID_INPUT')
    if (payload.component_type.includes('/') || payload.component_type.includes(',')) {
      throw new GameHarnessError(`${payload.action}.component_type 必须是类型名（不能含 / 或 ,）`, 'INVALID_INPUT')
    }
    if (Object.prototype.hasOwnProperty.call(a, 'component_index')) {
      if (!Number.isInteger(a.component_index) || a.component_index < 0) {
        throw new GameHarnessError(`${payload.action}.component_index 必须是非负整数（0 起始）`, 'INVALID_INPUT')
      }
      payload.component_index = a.component_index
      payload.has_component_index = true
    }
    if (payload.action === 'get_component' || payload.action === 'remove_component') {
      if (a.properties !== undefined) throw new GameHarnessError(`${payload.action} 不接受 properties`, 'INVALID_INPUT')
    } else if (a.properties !== undefined) {
      if (!Array.isArray(a.properties)) throw new GameHarnessError(`${payload.action}.properties 必须是数组`, 'INVALID_INPUT')
      if (a.properties.length > MAX_COMPONENT_PROPERTIES) {
        throw new GameHarnessError(`${payload.action} 单次最多 ${MAX_COMPONENT_PROPERTIES} 项属性（收到 ${a.properties.length} 项）`, 'INVALID_INPUT')
      }
      if (payload.action === 'set_component' && a.properties.length === 0) {
        throw new GameHarnessError('set_component.properties 不能为空数组', 'INVALID_INPUT')
      }
      payload.properties = a.properties.map((spec, index) => normalizeComponentPropertySpec(spec, index))
    } else if (payload.action === 'set_component') {
      throw new GameHarnessError('set_component 需要非空 properties 数组，每项含 name/type/value', 'INVALID_INPUT')
    }
  } else if (MATERIAL_ACTIONS.has(payload.action)) {
    if (a.component_type !== undefined || a.component_index !== undefined) {
      throw new GameHarnessError(`${payload.action} 不接受 component_type / component_index`, 'INVALID_INPUT')
    }
    if (!payload.material_path || !payload.material_path.toLowerCase().endsWith('.mat')) {
      throw new GameHarnessError(`${payload.action} 需要 material_path，且必须以 .mat 结尾（例如 Assets/Game/Materials/Accent.mat）`, 'INVALID_INPUT')
    }
    if (payload.action === 'get_material') {
      if (a.properties !== undefined) throw new GameHarnessError('get_material 不接受 properties', 'INVALID_INPUT')
      if (a.keywords !== undefined) throw new GameHarnessError('get_material 不接受 keywords', 'INVALID_INPUT')
    } else {
      if (a.properties !== undefined) {
        if (!Array.isArray(a.properties)) throw new GameHarnessError('set_material.properties 必须是数组', 'INVALID_INPUT')
        if (a.properties.length === 0) throw new GameHarnessError('set_material.properties 不能为空数组；只改 keywords 时请省略 properties', 'INVALID_INPUT')
        if (a.properties.length > MAX_MATERIAL_PROPERTIES) {
          throw new GameHarnessError(`set_material 单次最多 ${MAX_MATERIAL_PROPERTIES} 项属性（收到 ${a.properties.length} 项）`, 'INVALID_INPUT')
        }
        payload.properties = a.properties.map((spec, index) => normalizeMaterialPropertySpec(spec, index))
      }
      if (a.keywords !== undefined) payload.keywords = normalizeMaterialKeywords(a.keywords)
      if (!('properties' in payload) && !('keywords' in payload)) {
        throw new GameHarnessError('set_material 需要非空 properties 数组或 keywords 数组（至少一项）', 'INVALID_INPUT')
      }
    }
  } else if (MESH_ACTIONS.has(payload.action)) {
    if (a.component_type !== undefined || a.component_index !== undefined || a.properties !== undefined || a.keywords !== undefined) {
      throw new GameHarnessError(`${payload.action} 不接受 component_type / component_index / properties / keywords`, 'INVALID_INPUT')
    }
    payload.mesh_path = requireMeshAssetPath(payload.mesh_path, payload.action)
    const finiteVec3 = (value, where, label) => {
      if (!Array.isArray(value) || value.length !== 3 || value.some(v => typeof v !== 'number' || !Number.isFinite(v) || !Number.isFinite(Math.fround(v)))) {
        throw new GameHarnessError(`${where} 必须是 3 个有限数字（${label}）`, 'INVALID_INPUT')
      }
      return value.slice()
    }
    if (payload.action === 'get_mesh') {
      if (a.translate !== undefined || a.scale !== undefined || a.flip_winding !== undefined || a.recalculate_normals !== undefined || a.recalculate_tangents !== undefined) {
        throw new GameHarnessError('get_mesh 不接受 translate / scale / flip_winding / recalculate_normals / recalculate_tangents', 'INVALID_INPUT')
      }
      for (const key of ['normals', 'tangents', 'uvs', 'colors', 'clear_attributes', 'vertices']) {
        if (a[key] !== undefined) throw new GameHarnessError(`get_mesh 不接受 ${key}（属性写入用 set_mesh_attributes，顶点替换用 set_mesh_vertices）`, 'INVALID_INPUT')
      }
      if (a.include_geometry !== undefined) {
        if (typeof a.include_geometry !== 'boolean') throw new GameHarnessError('get_mesh.include_geometry 必须是布尔值', 'INVALID_INPUT')
        payload.include_geometry = a.include_geometry
      }
    } else {
      if (a.include_geometry !== undefined) throw new GameHarnessError('set_mesh 不接受 include_geometry（请用 get_mesh 读取几何）', 'INVALID_INPUT')
      for (const key of ['normals', 'tangents', 'uvs', 'colors', 'clear_attributes', 'vertices']) {
        if (a[key] !== undefined) throw new GameHarnessError(`set_mesh 不接受 ${key}（属性写入用 set_mesh_attributes，顶点替换用 set_mesh_vertices）`, 'INVALID_INPUT')
      }
      if (a.translate !== undefined) payload.translate = finiteVec3(a.translate, 'set_mesh.translate', '顶点平移')
      if (a.scale !== undefined) {
        payload.scale = finiteVec3(a.scale, 'set_mesh.scale', '顶点缩放')
        if (payload.scale.some(v => v <= 0)) throw new GameHarnessError('set_mesh.scale 三个分量都必须大于 0', 'INVALID_INPUT')
      } else {
        delete payload.scale
      }
      let effective = false
      if (payload.translate && payload.translate.some(v => v !== 0)) effective = true
      if (payload.scale && payload.scale.some(v => v !== 1)) effective = true
      for (const key of ['flip_winding', 'recalculate_normals', 'recalculate_tangents']) {
        if (a[key] === undefined) continue
        if (typeof a[key] !== 'boolean') throw new GameHarnessError(`set_mesh.${key} 必须是布尔值`, 'INVALID_INPUT')
        payload[key] = a[key]
        if (a[key] === true) effective = true
      }
      if (!effective) {
        throw new GameHarnessError('set_mesh 至少需要一项有效修改：translate（非零）/ scale（非 [1,1,1]）/ flip_winding: true / recalculate_normals: true / recalculate_tangents: true', 'INVALID_INPUT')
      }
    }
  } else if (payload.action === MESH_ATTRIBUTES_ACTION) {
    const rejected = ['component_type', 'component_index', 'properties', 'keywords', 'translate', 'scale', 'flip_winding', 'recalculate_normals', 'recalculate_tangents', 'include_geometry', 'submeshes', 'vertices', 'scene_path', 'object_path', 'asset_path', 'output_path', 'position', 'rotation', 'color', 'size', 'shape', 'segments', 'seed', 'name', 'new_name', 'parent', 'primitive', 'prefab_path', 'material_path', 'shader', 'scene_paths', 'objects', 'add_collider', 'save', 'set_build_scene', 'include_default_objects', 'active']
    for (const key of rejected) {
      if (a[key] !== undefined) throw new GameHarnessError(`set_mesh_attributes 不接受 ${key}`, 'INVALID_INPUT')
    }
    payload.mesh_path = requireMeshAssetPath(payload.mesh_path, MESH_ATTRIBUTES_ACTION)
    const provided = new Set()
    if (a.normals !== undefined) {
      const flat = normalizeFlatMeshArray(a.normals, 'set_mesh_attributes.normals', '法线')
      if (flat.length % 3 !== 0) throw new GameHarnessError('set_mesh_attributes.normals 长度必须是 3 的倍数（每顶点 x,y,z）', 'INVALID_INPUT')
      for (let i = 0; i < flat.length; i += 3) {
        const mag = Math.hypot(flat[i], flat[i + 1], flat[i + 2])
        if (mag < 1e-4 || Math.abs(mag - 1) > 1e-3) {
          throw new GameHarnessError(`set_mesh_attributes.normals[${i / 3}] 必须是单位向量（当前长度 ${Number(mag.toFixed(6))}）`, 'INVALID_INPUT')
        }
      }
      payload.normals = flat
      provided.add('normal')
    }
    if (a.tangents !== undefined) {
      const flat = normalizeFlatMeshArray(a.tangents, 'set_mesh_attributes.tangents', '切线')
      if (flat.length % 4 !== 0) throw new GameHarnessError('set_mesh_attributes.tangents 长度必须是 4 的倍数（每顶点 x,y,z,w）', 'INVALID_INPUT')
      for (let i = 0; i < flat.length; i += 4) {
        const mag = Math.hypot(flat[i], flat[i + 1], flat[i + 2])
        if (mag < 1e-4 || Math.abs(mag - 1) > 1e-3) {
          throw new GameHarnessError(`set_mesh_attributes.tangents[${i / 4}] 的 xyz 必须是单位向量（当前长度 ${Number(mag.toFixed(6))}）`, 'INVALID_INPUT')
        }
        if (Math.abs(Math.abs(flat[i + 3]) - 1) > 1e-3) {
          throw new GameHarnessError(`set_mesh_attributes.tangents[${i / 4}].w 必须是 1 或 -1`, 'INVALID_INPUT')
        }
      }
      payload.tangents = flat
      provided.add('tangent')
    }
    if (a.uvs !== undefined) {
      const flat = normalizeFlatMeshArray(a.uvs, 'set_mesh_attributes.uvs', 'UV')
      if (flat.length % 2 !== 0) throw new GameHarnessError('set_mesh_attributes.uvs 长度必须是 2 的倍数（每顶点 u,v）', 'INVALID_INPUT')
      payload.uvs = flat
      provided.add('uv0')
    }
    if (a.colors !== undefined) {
      const flat = normalizeFlatMeshArray(a.colors, 'set_mesh_attributes.colors', '顶点色')
      if (flat.length % 3 !== 0 && flat.length % 4 !== 0) {
        throw new GameHarnessError('set_mesh_attributes.colors 长度必须是 3 或 4 的倍数（每顶点 RGB 或 RGBA）', 'INVALID_INPUT')
      }
      if (flat.some(value => value < 0 || value > 1)) {
        throw new GameHarnessError('set_mesh_attributes.colors 每个分量必须在 0–1 之间', 'INVALID_INPUT')
      }
      payload.colors = flat
      provided.add('color')
    }
    if (a.clear_attributes !== undefined) {
      if (!Array.isArray(a.clear_attributes) || a.clear_attributes.length === 0) {
        throw new GameHarnessError('set_mesh_attributes.clear_attributes 必须是非空数组（normal / tangent / uv0 / color）', 'INVALID_INPUT')
      }
      const seen = new Set()
      const clear = a.clear_attributes.map((value, index) => {
        if (typeof value !== 'string') throw new GameHarnessError(`set_mesh_attributes.clear_attributes[${index}] 必须是字符串`, 'INVALID_INPUT')
        const label = value.trim().toLowerCase()
        if (!MESH_ATTRIBUTE_NAMES.includes(label)) {
          throw new GameHarnessError(`set_mesh_attributes.clear_attributes[${index}] 只能是 ${MESH_ATTRIBUTE_NAMES.join(' / ')}`, 'INVALID_INPUT')
        }
        if (seen.has(label)) throw new GameHarnessError(`set_mesh_attributes.clear_attributes 重复项：${label}`, 'INVALID_INPUT')
        if (provided.has(label)) throw new GameHarnessError(`set_mesh_attributes 不能同时清除并写入属性：${label}`, 'INVALID_INPUT')
        seen.add(label)
        return label
      })
      payload.clear_attributes = clear
    }
    if (provided.size === 0 && !('clear_attributes' in payload)) {
      throw new GameHarnessError('set_mesh_attributes 至少需要 normals / tangents / uvs / colors / clear_attributes 中的一项', 'INVALID_INPUT')
    }
  } else if (payload.action === MESH_VERTICES_ACTION) {
    const rejected = ['component_type', 'component_index', 'properties', 'keywords', 'translate', 'scale', 'flip_winding', 'recalculate_normals', 'recalculate_tangents', 'include_geometry', 'normals', 'tangents', 'uvs', 'colors', 'clear_attributes', 'scene_path', 'object_path', 'asset_path', 'output_path', 'position', 'rotation', 'color', 'size', 'shape', 'segments', 'seed', 'name', 'new_name', 'parent', 'primitive', 'prefab_path', 'material_path', 'shader', 'scene_paths', 'objects', 'add_collider', 'save', 'set_build_scene', 'include_default_objects', 'active']
    for (const key of rejected) {
      if (a[key] !== undefined) throw new GameHarnessError(`set_mesh_vertices 不接受 ${key}`, 'INVALID_INPUT')
    }
    payload.mesh_path = requireMeshAssetPath(payload.mesh_path, MESH_VERTICES_ACTION)
    if (a.vertices === undefined) {
      throw new GameHarnessError('set_mesh_vertices 需要 vertices（平铺 xyz 数组，每 3 个数字一个顶点）', 'INVALID_INPUT')
    }
    const flat = normalizeFlatMeshArray(a.vertices, 'set_mesh_vertices.vertices', '顶点坐标', { maxItems: MAX_MESH_VERTICES * 3 })
    if (flat.length % 3 !== 0) throw new GameHarnessError('set_mesh_vertices.vertices 长度必须是 3 的倍数（每顶点 x,y,z）', 'INVALID_INPUT')
    const vertexCount = flat.length / 3
    payload.vertices = flat
    if (a.submeshes !== undefined) {
      payload.submeshes = normalizeSubmeshSpecs(a.submeshes, MESH_VERTICES_ACTION, vertexCount)
    }
  } else if (payload.action === MESH_TOPOLOGY_ACTION) {
    if (a.component_type !== undefined || a.component_index !== undefined || a.properties !== undefined || a.keywords !== undefined) {
      throw new GameHarnessError('set_mesh_topology 不接受 component_type / component_index / properties / keywords', 'INVALID_INPUT')
    }
    payload.mesh_path = requireMeshAssetPath(payload.mesh_path, MESH_TOPOLOGY_ACTION)
    for (const key of ['translate', 'scale', 'flip_winding', 'include_geometry', 'normals', 'tangents', 'uvs', 'colors', 'clear_attributes', 'vertices']) {
      if (a[key] !== undefined) throw new GameHarnessError(`set_mesh_topology 不接受 ${key}（整体变换请用 set_mesh；属性写入请用 set_mesh_attributes；顶点替换请用 set_mesh_vertices；include_geometry 请用 get_mesh）`, 'INVALID_INPUT')
    }
    payload.submeshes = normalizeSubmeshSpecs(a.submeshes, MESH_TOPOLOGY_ACTION)
    for (const key of ['recalculate_normals', 'recalculate_tangents']) {
      if (a[key] === undefined) continue
      if (typeof a[key] !== 'boolean') throw new GameHarnessError(`set_mesh_topology.${key} 必须是布尔值`, 'INVALID_INPUT')
      payload[key] = a[key]
    }
    if (payload.recalculate_tangents && payload.submeshes.some(spec => spec.topology !== 'triangles')) {
      throw new GameHarnessError('set_mesh_topology.recalculate_tangents 要求所有子网格都是 triangles 拓扑', 'INVALID_INPUT')
    }
  } else if (payload.action === MESH_COPY_ACTION) {
    const rejected = [
      'scene_path', 'asset_folder', 'asset_type', 'filter', 'name', 'new_name', 'primitive', 'parent', 'objects',
      'position', 'rotation', 'scale', 'material_path', 'material_paths', 'prefab_path', 'object_path',
      'component_type', 'component_index', 'properties', 'keywords', 'color', 'shader', 'include_default_objects',
      'save', 'set_build_scene', 'scene_paths', 'shape', 'mesh_path', 'translate', 'flip_winding',
      'recalculate_normals', 'recalculate_tangents', 'include_geometry', 'normals', 'tangents', 'uvs', 'colors',
      'clear_attributes', 'vertices', 'submeshes', 'output_path', 'width', 'height', 'background_color',
      'camera_position', 'camera_target', 'camera_up', 'camera_fov', 'camera_orthographic',
      'camera_orthographic_size', 'light_direction', 'light_color', 'light_intensity', 'ambient_color',
      'transparent_background', 'size', 'segments', 'seed', 'add_collider', 'active',
    ]
    for (const key of rejected) {
      if (a[key] !== undefined) throw new GameHarnessError(`copy_mesh_to_asset 不接受 ${key}`, 'INVALID_INPUT')
    }
    if (typeof a.source_path !== 'string' || !a.source_path.trim()) {
      throw new GameHarnessError('copy_mesh_to_asset 需要 source_path（Assets/ 下的模型文件或 .asset 网格）', 'INVALID_INPUT')
    }
    if (typeof a.asset_path !== 'string' || !a.asset_path.trim()) {
      throw new GameHarnessError('copy_mesh_to_asset 需要 asset_path（目标 .asset 网格路径）', 'INVALID_INPUT')
    }
    const source = a.source_path.trim().replace(/\\/g, '/')
    const dest = a.asset_path.trim().replace(/\\/g, '/')
    if (!source.startsWith('Assets/') || source.split('/').includes('..') || source.toLowerCase().endsWith('.meta')) {
      throw new GameHarnessError('copy_mesh_to_asset.source_path 必须是 Assets/ 下不带 .. 的资源路径（不带 .meta）', 'INVALID_INPUT')
    }
    if (!COPY_MESH_SOURCE_EXTENSIONS.includes(path.extname(source).toLowerCase())) {
      throw new GameHarnessError(`copy_mesh_to_asset.source_path 只支持 ${COPY_MESH_SOURCE_EXTENSIONS.join(' / ')} 网格或模型文件`, 'INVALID_INPUT')
    }
    if (!dest.startsWith('Assets/') || dest.split('/').includes('..') || !dest.toLowerCase().endsWith('.asset')) {
      throw new GameHarnessError('copy_mesh_to_asset.asset_path 必须是 Assets/ 下不带 .. 且以 .asset 结尾的目标路径', 'INVALID_INPUT')
    }
    if (source.toLowerCase() === dest.toLowerCase()) {
      throw new GameHarnessError('copy_mesh_to_asset 的 source_path 与 asset_path 不能相同', 'INVALID_INPUT')
    }
    payload.source_path = source
    payload.asset_path = dest
    if (a.mesh_name !== undefined) {
      if (typeof a.mesh_name !== 'string' || !a.mesh_name.trim()) {
        throw new GameHarnessError('copy_mesh_to_asset.mesh_name 必须是非空字符串', 'INVALID_INPUT')
      }
      payload.mesh_name = a.mesh_name.trim()
    }
    if (a.mesh_index !== undefined) {
      if (!Number.isInteger(a.mesh_index) || a.mesh_index < 0) {
        throw new GameHarnessError('copy_mesh_to_asset.mesh_index 必须是非负整数（0 起始）', 'INVALID_INPUT')
      }
      payload.mesh_index = a.mesh_index
    }
    if (a.overwrite !== undefined) {
      if (typeof a.overwrite !== 'boolean') throw new GameHarnessError('copy_mesh_to_asset.overwrite 必须是布尔值', 'INVALID_INPUT')
      payload.overwrite = a.overwrite
    }
  } else if (payload.action === MESH_SYNC_ACTION) {
    const rejected = [
      'asset_folder', 'asset_type', 'filter', 'name', 'new_name', 'primitive', 'parent', 'objects',
      'position', 'rotation', 'scale', 'material_path', 'material_paths', 'prefab_path',
      'component_type', 'component_index', 'properties', 'keywords', 'color', 'shader', 'include_default_objects',
      'set_build_scene', 'scene_paths', 'shape', 'translate', 'flip_winding', 'recalculate_normals',
      'recalculate_tangents', 'include_geometry', 'normals', 'tangents', 'uvs', 'colors', 'clear_attributes',
      'vertices', 'submeshes', 'asset_path', 'output_path', 'width', 'height', 'background_color',
      'camera_position', 'camera_target', 'camera_up', 'camera_fov', 'camera_orthographic',
      'camera_orthographic_size', 'light_direction', 'light_color', 'light_intensity', 'ambient_color',
      'transparent_background', 'size', 'segments', 'seed', 'add_collider', 'active',
    ]
    for (const key of rejected) {
      if (a[key] !== undefined) throw new GameHarnessError(`sync_mesh_references 不接受 ${key}`, 'INVALID_INPUT')
    }
    if (typeof a.scene_path !== 'string' || !a.scene_path.trim()) {
      throw new GameHarnessError('sync_mesh_references 需要 scene_path（Assets/.../*.unity）', 'INVALID_INPUT')
    }
    const scenePath = a.scene_path.trim().replace(/\\/g, '/')
    if (!scenePath.startsWith('Assets/') || scenePath.split('/').includes('..') || !scenePath.toLowerCase().endsWith('.unity')) {
      throw new GameHarnessError('sync_mesh_references.scene_path 必须是 Assets/ 下不带 .. 的 .unity 路径', 'INVALID_INPUT')
    }
    payload.scene_path = scenePath
    if (a.object_path !== undefined) {
      if (typeof a.object_path !== 'string') throw new GameHarnessError('sync_mesh_references.object_path 必须是字符串（场景对象路径）', 'INVALID_INPUT')
      if (a.object_path.trim()) payload.object_path = a.object_path.trim()
    }
    if (a.mesh_path !== undefined) payload.mesh_path = requireMeshAssetPath(a.mesh_path, MESH_SYNC_ACTION)
    if (a.save !== undefined) {
      if (typeof a.save !== 'boolean') throw new GameHarnessError('sync_mesh_references.save 必须是布尔值', 'INVALID_INPUT')
      payload.save = a.save
    } else {
      payload.save = true
    }
  } else if (PREFAB_ACTIONS.has(payload.action)) {
    const rejected = [
      'scene_path', 'asset_folder', 'asset_type', 'filter', 'name', 'new_name', 'primitive', 'parent', 'objects',
      'position', 'rotation', 'scale', 'material_path', 'material_paths', 'object_path', 'component_type',
      'component_index', 'properties', 'keywords', 'color', 'shader', 'include_default_objects', 'save',
      'set_build_scene', 'scene_paths', 'shape', 'mesh_path', 'source_path', 'mesh_name', 'mesh_index',
      'overwrite', 'translate', 'flip_winding', 'recalculate_normals', 'recalculate_tangents', 'include_geometry',
      'normals', 'tangents', 'uvs', 'colors', 'clear_attributes', 'vertices', 'submeshes', 'asset_path',
      'output_path', 'width', 'height', 'background_color', 'camera_position', 'camera_target', 'camera_up',
      'camera_fov', 'camera_orthographic', 'camera_orthographic_size', 'light_direction', 'light_color',
      'light_intensity', 'ambient_color', 'transparent_background', 'size', 'segments', 'seed', 'add_collider', 'active',
    ]
    for (const key of rejected) {
      if (a[key] !== undefined) throw new GameHarnessError(`${payload.action} 不接受顶层字段 ${key}（编辑步骤请放进 steps）`, 'INVALID_INPUT')
    }
    payload.prefab_path = requirePrefabAssetPath(a.prefab_path, payload.action)
    if (payload.action === 'edit_prefab') {
      if (!Array.isArray(a.steps) || a.steps.length === 0) {
        throw new GameHarnessError('edit_prefab 需要非空 steps 数组（每项含 op 与该 op 的字段）', 'INVALID_INPUT')
      }
      if (a.steps.length > MAX_PREFAB_STEPS) {
        throw new GameHarnessError(`edit_prefab 单次最多 ${MAX_PREFAB_STEPS} 步（收到 ${a.steps.length} 步）`, 'INVALID_INPUT')
      }
      payload.steps = a.steps.map((step, index) => normalizePrefabStep(step, index))
    }
  } else if (ANIMATION_ACTIONS.has(payload.action)) {
    const allowed = payload.action === 'get_animation_clip'
      ? new Set(['animation_clip_path'])
      : new Set(['animation_clip_path', 'loop', 'frame_rate', 'curves'])
    for (const key of Object.keys(a)) {
      if (key === 'action' || key === 'workspace' || key === 'timeout_ms') continue
      if (a[key] !== undefined && !allowed.has(key)) {
        throw new GameHarnessError(`${payload.action} 不接受字段 ${key}`, 'INVALID_INPUT')
      }
    }
    payload.animation_clip_path = requireAnimationClipPath(a.animation_clip_path, payload.action)
    if (payload.action === 'set_animation_clip') {
      if (a.loop === undefined) {
        payload.loop = true
      } else if (typeof a.loop === 'boolean') {
        payload.loop = a.loop
      } else {
        throw new GameHarnessError('set_animation_clip.loop 必须是布尔值', 'INVALID_INPUT')
      }
      if (a.frame_rate === undefined) {
        payload.frame_rate = 30
      } else if (!Number.isInteger(a.frame_rate) || a.frame_rate < 1 || a.frame_rate > 240) {
        throw new GameHarnessError('set_animation_clip.frame_rate 必须是 1–240 的整数', 'INVALID_INPUT')
      } else {
        payload.frame_rate = a.frame_rate
      }
      if (!Array.isArray(a.curves) || a.curves.length === 0) {
        throw new GameHarnessError('set_animation_clip 需要非空 curves 数组（每项含 path / property / keys）', 'INVALID_INPUT')
      }
      if (a.curves.length > MAX_ANIMATION_CURVES) {
        throw new GameHarnessError(`set_animation_clip 单次最多 ${MAX_ANIMATION_CURVES} 组曲线（收到 ${a.curves.length} 组）`, 'INVALID_INPUT')
      }
      const seenCurves = new Set()
      let totalKeys = 0
      let totalBindings = 0
      payload.curves = a.curves.map((rawCurve, index) => {
        const curve = normalizeAnimationCurveSpec(rawCurve, index)
        const identity = `${curve.path}\u0000${curve.property}`
        if (seenCurves.has(identity)) {
          throw new GameHarnessError(`set_animation_clip.curves[${index}] 与前面的曲线重复（同一 path + property）：${curve.path || '(根对象)'} / ${curve.property}`, 'INVALID_INPUT')
        }
        seenCurves.add(identity)
        totalKeys += curve.keys.length
        if (totalKeys > MAX_ANIMATION_TOTAL_KEYS) {
          throw new GameHarnessError(`set_animation_clip 关键帧总数最多 ${MAX_ANIMATION_TOTAL_KEYS}（收到至少 ${totalKeys} 个）`, 'INVALID_INPUT')
        }
        totalBindings += curve.property === 'localRotation' ? 4 : 3
        if (totalBindings > MAX_ANIMATION_BINDINGS) {
          throw new GameHarnessError(`set_animation_clip 展开后的标量曲线最多 ${MAX_ANIMATION_BINDINGS} 条（当前 ${totalBindings} 条）`, 'INVALID_INPUT')
        }
        return curve
      })
    }
  } else if (payload.action === PREVIEW_ACTION) {
    const rejected = ['component_type', 'component_index', 'properties', 'keywords', 'translate', 'scale', 'flip_winding', 'recalculate_normals', 'recalculate_tangents', 'include_geometry', 'submeshes', 'position', 'rotation', 'color', 'size', 'include_default_objects', 'save', 'set_build_scene', 'add_collider', 'scene_paths', 'objects', 'curves', 'loop', 'frame_rate']
    for (const key of rejected) {
      if (a[key] !== undefined) throw new GameHarnessError(`capture_preview 不接受 ${key}`, 'INVALID_INPUT')
    }
    const rawScene = typeof a.scene_path === 'string' ? a.scene_path.trim().replace(/\\/g, '/') : ''
    const rawAsset = typeof a.asset_path === 'string' ? a.asset_path.trim().replace(/\\/g, '/') : ''
    const hasScene = rawScene.length > 0
    const hasAsset = rawAsset.length > 0
    if (hasScene === hasAsset) {
      throw new GameHarnessError('capture_preview 需要 scene_path 或 asset_path 二选一（场景预览传 scene_path，资产预览传 asset_path）', 'INVALID_INPUT')
    }
    if (hasScene) {
      if (!rawScene.startsWith('Assets/') || rawScene.split('/').includes('..') || !rawScene.toLowerCase().endsWith('.unity')) {
        throw new GameHarnessError('capture_preview.scene_path 必须是 Assets/ 下以 .unity 结尾的场景路径', 'INVALID_INPUT')
      }
      payload.scene_path = rawScene
      if (a.object_path !== undefined) {
        if (typeof a.object_path !== 'string') throw new GameHarnessError('capture_preview.object_path 必须是字符串（场景内相机对象路径）', 'INVALID_INPUT')
        if (a.object_path.trim()) payload.object_path = a.object_path.trim()
      }
    } else {
      if (!rawAsset.startsWith('Assets/') || rawAsset.split('/').includes('..') || rawAsset.toLowerCase().endsWith('.meta')) {
        throw new GameHarnessError('capture_preview.asset_path 必须是 Assets/ 下不带 .. 的资源路径（不带 .meta）', 'INVALID_INPUT')
      }
      if (rawAsset.toLowerCase().endsWith('.unity')) {
        throw new GameHarnessError('capture_preview 场景预览请用 scene_path，不要用 asset_path', 'INVALID_INPUT')
      }
      if (a.object_path !== undefined && String(a.object_path).trim()) {
        throw new GameHarnessError('capture_preview.object_path 只能用于 scene_path（指定场景相机对象）', 'INVALID_INPUT')
      }
      payload.asset_path = rawAsset
    }
    const workspace = resolveWorkspace(options.workspace || process.cwd())
    let rawOutput = typeof a.output_path === 'string' ? a.output_path.trim() : ''
    if (!rawOutput) {
      rawOutput = `.game-harness/previews/preview-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}.png`
    }
    if (!rawOutput.toLowerCase().endsWith('.png')) {
      throw new GameHarnessError('capture_preview.output_path 必须以 .png 结尾', 'INVALID_INPUT')
    }
    const outputPath = path.resolve(workspace, rawOutput)
    if (!isPathInside(workspace, outputPath)) {
      throw new GameHarnessError('capture_preview.output_path 必须位于当前 workspace 内', 'INVALID_INPUT')
    }
    payload.output_path = outputPath
    const defaultWidth = hasScene ? 960 : 512
    const defaultHeight = hasScene ? 540 : 512
    for (const [key, fallback] of [['width', defaultWidth], ['height', defaultHeight]]) {
      if (a[key] === undefined) {
        payload[key] = fallback
      } else {
        if (!Number.isInteger(a[key]) || a[key] < MIN_PREVIEW_SIZE || a[key] > MAX_PREVIEW_SIZE) {
          throw new GameHarnessError(`capture_preview.${key} 必须是 ${MIN_PREVIEW_SIZE}–${MAX_PREVIEW_SIZE} 的整数`, 'INVALID_INPUT')
        }
        payload[key] = a[key]
      }
    }
    if (a.background_color !== undefined) {
      if (!Array.isArray(a.background_color) || (a.background_color.length !== 3 && a.background_color.length !== 4)
        || a.background_color.some(value => typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1)) {
        throw new GameHarnessError('capture_preview.background_color 必须是 3 或 4 个 0–1 之间的数字', 'INVALID_INPUT')
      }
      payload.background_color = a.background_color.slice()
    }
    const isVec3 = value => Array.isArray(value) && value.length === 3
      && value.every(n => typeof n === 'number' && Number.isFinite(n))
    const isRgbColor = value => Array.isArray(value) && (value.length === 3 || value.length === 4)
      && value.every(n => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1)
    const vectorLength = v => Math.hypot(v[0], v[1], v[2])
    const hasPosition = a.camera_position !== undefined
    const hasTarget = a.camera_target !== undefined
    if (hasPosition !== hasTarget) {
      throw new GameHarnessError('capture_preview.camera_position 与 camera_target 必须同时提供', 'INVALID_INPUT')
    }
    if (hasPosition) {
      if (!isVec3(a.camera_position) || !isVec3(a.camera_target)) {
        throw new GameHarnessError('capture_preview.camera_position / camera_target 必须是 3 个有限数字', 'INVALID_INPUT')
      }
      const distance = Math.hypot(
        a.camera_target[0] - a.camera_position[0],
        a.camera_target[1] - a.camera_position[1],
        a.camera_target[2] - a.camera_position[2],
      )
      if (distance < 1e-5) {
        throw new GameHarnessError('capture_preview.camera_position 与 camera_target 不能相同', 'INVALID_INPUT')
      }
      payload.camera_position = a.camera_position.slice()
      payload.camera_target = a.camera_target.slice()
    }
    if (a.camera_up !== undefined) {
      if (!hasPosition) throw new GameHarnessError('capture_preview.camera_up 需要同时提供 camera_position 与 camera_target', 'INVALID_INPUT')
      if (!isVec3(a.camera_up) || vectorLength(a.camera_up) < 1e-3) {
        throw new GameHarnessError('capture_preview.camera_up 必须是 3 个有限数字且不能为零向量', 'INVALID_INPUT')
      }
      const view = [
        a.camera_target[0] - a.camera_position[0],
        a.camera_target[1] - a.camera_position[1],
        a.camera_target[2] - a.camera_position[2],
      ]
      const viewLen = vectorLength(view)
      const upLen = vectorLength(a.camera_up)
      const dot = Math.abs((view[0] * a.camera_up[0] + view[1] * a.camera_up[1] + view[2] * a.camera_up[2]) / (viewLen * upLen))
      if (dot > 0.999) throw new GameHarnessError('capture_preview.camera_up 不能与视线方向平行', 'INVALID_INPUT')
      payload.camera_up = a.camera_up.slice()
    }
    let orthographic = false
    if (a.camera_orthographic !== undefined) {
      if (typeof a.camera_orthographic !== 'boolean') {
        throw new GameHarnessError('capture_preview.camera_orthographic 必须是布尔值', 'INVALID_INPUT')
      }
      orthographic = a.camera_orthographic
      payload.camera_orthographic = orthographic
    }
    if (a.camera_fov !== undefined) {
      if (typeof a.camera_fov !== 'number' || !Number.isFinite(a.camera_fov) || a.camera_fov < MIN_PREVIEW_FOV || a.camera_fov > MAX_PREVIEW_FOV) {
        throw new GameHarnessError(`capture_preview.camera_fov 必须是 ${MIN_PREVIEW_FOV}–${MAX_PREVIEW_FOV} 之间的数字`, 'INVALID_INPUT')
      }
      if (orthographic) throw new GameHarnessError('capture_preview.camera_fov 不能与 camera_orthographic=true 同用', 'INVALID_INPUT')
      payload.camera_fov = a.camera_fov
    }
    if (a.camera_orthographic_size !== undefined) {
      if (typeof a.camera_orthographic_size !== 'number' || !Number.isFinite(a.camera_orthographic_size)
        || a.camera_orthographic_size < MIN_PREVIEW_ORTHO_SIZE || a.camera_orthographic_size > MAX_PREVIEW_ORTHO_SIZE) {
        throw new GameHarnessError(`capture_preview.camera_orthographic_size 必须是 ${MIN_PREVIEW_ORTHO_SIZE}–${MAX_PREVIEW_ORTHO_SIZE} 之间的数字`, 'INVALID_INPUT')
      }
      if (!orthographic) throw new GameHarnessError('capture_preview.camera_orthographic_size 需要 camera_orthographic=true', 'INVALID_INPUT')
      payload.camera_orthographic_size = a.camera_orthographic_size
    }
    if (a.light_direction !== undefined) {
      if (!isVec3(a.light_direction) || vectorLength(a.light_direction) < 1e-3) {
        throw new GameHarnessError('capture_preview.light_direction 必须是 3 个有限数字且不能为零向量', 'INVALID_INPUT')
      }
      payload.light_direction = a.light_direction.slice()
    }
    if (a.light_color !== undefined) {
      if (!isRgbColor(a.light_color)) throw new GameHarnessError('capture_preview.light_color 必须是 3 或 4 个 0–1 之间的数字', 'INVALID_INPUT')
      payload.light_color = a.light_color.slice()
    }
    if (a.light_intensity !== undefined) {
      if (typeof a.light_intensity !== 'number' || !Number.isFinite(a.light_intensity)
        || a.light_intensity < MIN_PREVIEW_LIGHT_INTENSITY || a.light_intensity > MAX_PREVIEW_LIGHT_INTENSITY) {
        throw new GameHarnessError(`capture_preview.light_intensity 必须是 ${MIN_PREVIEW_LIGHT_INTENSITY}–${MAX_PREVIEW_LIGHT_INTENSITY} 之间的数字`, 'INVALID_INPUT')
      }
      payload.light_intensity = a.light_intensity
    }
    if (a.ambient_color !== undefined) {
      if (!isRgbColor(a.ambient_color)) throw new GameHarnessError('capture_preview.ambient_color 必须是 3 或 4 个 0–1 之间的数字', 'INVALID_INPUT')
      payload.ambient_color = a.ambient_color.slice()
    }
    if (a.transparent_background !== undefined) {
      if (typeof a.transparent_background !== 'boolean') throw new GameHarnessError('capture_preview.transparent_background 必须是布尔值', 'INVALID_INPUT')
      payload.transparent_background = a.transparent_background
    }
    const hasAnimation = a.animation_clip_path !== undefined || a.animation_time !== undefined || a.animation_object_path !== undefined
    if (hasAnimation) {
      payload.animation_clip_path = requireAnimationClipPath(a.animation_clip_path, 'capture_preview')
      if (typeof a.animation_time !== 'number' || !Number.isFinite(a.animation_time) || a.animation_time < 0 || a.animation_time > MAX_ANIMATION_TIME) {
        throw new GameHarnessError(`capture_preview.animation_time 必须是 0–${MAX_ANIMATION_TIME} 之间的有限数字（秒）`, 'INVALID_INPUT')
      }
      payload.animation_time = a.animation_time
      payload.has_animation_time = true
      if (hasScene) {
        if (typeof a.animation_object_path !== 'string' || !a.animation_object_path.trim()) {
          throw new GameHarnessError('capture_preview 场景动画采样需要 animation_object_path（场景内要采样的根对象路径）', 'INVALID_INPUT')
        }
        payload.animation_object_path = normalizeAnimationTargetPath(a.animation_object_path, 'capture_preview.animation_object_path')
        if (!payload.animation_object_path) throw new GameHarnessError('capture_preview.animation_object_path 不能为空', 'INVALID_INPUT')
      } else {
        if (a.animation_object_path !== undefined && a.animation_object_path !== null) {
          if (typeof a.animation_object_path !== 'string') {
            throw new GameHarnessError('capture_preview.animation_object_path 必须是相对资产根对象的路径字符串', 'INVALID_INPUT')
          }
          const normalizedTarget = normalizeAnimationTargetPath(a.animation_object_path, 'capture_preview.animation_object_path')
          if (normalizedTarget) payload.animation_object_path = normalizedTarget
        }
        const assetExt = path.extname(payload.asset_path).toLowerCase()
        if (!['.prefab', '.fbx', '.obj', '.glb', '.gltf', '.dae', '.3ds', '.dxf', '.blend'].includes(assetExt)) {
          throw new GameHarnessError('capture_preview 动画采样只支持 scene_path 或 prefab/model 资产预览', 'INVALID_INPUT')
        }
      }
    }
  } else if (payload.action === RUNTIME_PREVIEW_ACTION) {
    const rejected = [
      'asset_path', 'object_path', 'camera_position', 'camera_target', 'camera_up', 'camera_fov',
      'camera_orthographic', 'camera_orthographic_size', 'light_direction', 'light_color', 'light_intensity',
      'ambient_color', 'transparent_background', 'animation_time', 'animation_object_path',
      'component_type', 'component_index', 'properties', 'keywords', 'translate', 'scale', 'flip_winding',
      'recalculate_normals', 'recalculate_tangents', 'include_geometry', 'submeshes', 'position', 'rotation',
      'color', 'size', 'include_default_objects', 'save', 'set_build_scene', 'add_collider', 'scene_paths',
      'objects', 'curves', 'loop', 'frame_rate',
    ]
    for (const key of rejected) {
      if (a[key] !== undefined) throw new GameHarnessError(`capture_runtime_preview 不接受 ${key}`, 'INVALID_INPUT')
    }
    if (typeof a.scene_path !== 'string' || !a.scene_path.trim()) {
      throw new GameHarnessError('capture_runtime_preview 需要 scene_path（Assets/ 下 .unity 场景路径）', 'INVALID_INPUT')
    }
    const rawScene = a.scene_path.trim().replace(/\\/g, '/')
    if (!rawScene.startsWith('Assets/') || rawScene.split('/').includes('..') || !rawScene.toLowerCase().endsWith('.unity')) {
      throw new GameHarnessError('capture_runtime_preview.scene_path 必须是 Assets/ 下以 .unity 结尾的场景路径', 'INVALID_INPUT')
    }
    payload.scene_path = rawScene
    const workspace = resolveWorkspace(options.workspace || process.cwd())
    let rawOutput = typeof a.output_path === 'string' ? a.output_path.trim() : ''
    if (!rawOutput) {
      rawOutput = `.game-harness/previews/runtime-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}.png`
    }
    if (!rawOutput.toLowerCase().endsWith('.png')) {
      throw new GameHarnessError('capture_runtime_preview.output_path 必须以 .png 结尾', 'INVALID_INPUT')
    }
    const outputPath = path.resolve(workspace, rawOutput)
    if (!isPathInside(workspace, outputPath)) {
      throw new GameHarnessError('capture_runtime_preview.output_path 必须位于当前 workspace 内', 'INVALID_INPUT')
    }
    payload.output_path = outputPath
    for (const [key, fallback] of [['width', 960], ['height', 540]]) {
      if (a[key] === undefined) {
        payload[key] = fallback
      } else {
        if (!Number.isInteger(a[key]) || a[key] < MIN_PREVIEW_SIZE || a[key] > MAX_PREVIEW_SIZE) {
          throw new GameHarnessError(`capture_runtime_preview.${key} 必须是 ${MIN_PREVIEW_SIZE}–${MAX_PREVIEW_SIZE} 的整数`, 'INVALID_INPUT')
        }
        payload[key] = a[key]
      }
    }
    if (a.wait_frames === undefined) {
      payload.wait_frames = DEFAULT_RUNTIME_WAIT_FRAMES
    } else {
      if (!Number.isInteger(a.wait_frames) || a.wait_frames < 0 || a.wait_frames > MAX_RUNTIME_WAIT_FRAMES) {
        throw new GameHarnessError(`capture_runtime_preview.wait_frames 必须是 0–${MAX_RUNTIME_WAIT_FRAMES} 的整数（进入 Play Mode 后等待的帧数）`, 'INVALID_INPUT')
      }
      payload.wait_frames = a.wait_frames
    }
    if (a.camera_path !== undefined && a.camera_path !== null) {
      if (typeof a.camera_path !== 'string') {
        throw new GameHarnessError('capture_runtime_preview.camera_path 必须是场景对象路径字符串（省略则自动选主相机）', 'INVALID_INPUT')
      }
      const cameraPath = normalizeAnimationTargetPath(a.camera_path, 'capture_runtime_preview.camera_path')
      if (cameraPath) payload.camera_path = cameraPath
    }
    if (a.background_color !== undefined) {
      if (!Array.isArray(a.background_color) || (a.background_color.length !== 3 && a.background_color.length !== 4)
        || a.background_color.some(value => typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1)) {
        throw new GameHarnessError('capture_runtime_preview.background_color 必须是 3 或 4 个 0–1 之间的数字', 'INVALID_INPUT')
      }
      payload.background_color = a.background_color.slice()
    }
  } else if (payload.action === 'get_renderer_materials' || payload.action === 'assign_material') {
    if (a.component_type !== undefined || a.component_index !== undefined || a.properties !== undefined || a.keywords !== undefined) {
      throw new GameHarnessError(`${payload.action} 不接受 component_type / component_index / properties / keywords`, 'INVALID_INPUT')
    }
    if (!payload.object_path) throw new GameHarnessError(`${payload.action} 需要 object_path`, 'INVALID_INPUT')
    const normalizeMatPath = (raw, where) => {
      if (typeof raw !== 'string') throw new GameHarnessError(`${where} 必须是 Assets/ 下的 .mat 路径字符串`, 'INVALID_INPUT')
      const normalized = raw.trim().replace(/\\/g, '/')
      if (!normalized || !normalized.startsWith('Assets/') || normalized.split('/').includes('..') || !normalized.toLowerCase().endsWith('.mat')) {
        throw new GameHarnessError(`${where} 必须是 Assets/ 下不带 .. 的 .mat 路径（例如 Assets/Game/Materials/Accent.mat）`, 'INVALID_INPUT')
      }
      return normalized
    }
    if (payload.action === 'get_renderer_materials') {
      if (a.material_path !== undefined || a.material_paths !== undefined) {
        throw new GameHarnessError('get_renderer_materials 不接受 material_path / material_paths（只读取对象的材质槽）', 'INVALID_INPUT')
      }
    } else {
      const hasSingle = a.material_path !== undefined
      const hasMulti = a.material_paths !== undefined
      if (hasSingle && hasMulti) throw new GameHarnessError('assign_material 不能同时传 material_path 和 material_paths', 'INVALID_INPUT')
      if (!hasSingle && !hasMulti) throw new GameHarnessError('assign_material 需要 material_path（单槽）或 material_paths（整组材质槽，数量须等于网格子网格数）', 'INVALID_INPUT')
      if (hasMulti) {
        if (!Array.isArray(a.material_paths) || a.material_paths.length === 0) {
          throw new GameHarnessError('assign_material.material_paths 必须是非空数组（按子网格顺序给出 .mat 路径）', 'INVALID_INPUT')
        }
        if (a.material_paths.length > MAX_MATERIAL_SLOTS) {
          throw new GameHarnessError(`assign_material.material_paths 单次最多 ${MAX_MATERIAL_SLOTS} 项（收到 ${a.material_paths.length} 项）`, 'INVALID_INPUT')
        }
        payload.material_paths = a.material_paths.map((raw, index) => normalizeMatPath(raw, `assign_material.material_paths[${index}]`))
        delete payload.material_path
      } else {
        payload.material_path = normalizeMatPath(a.material_path, 'assign_material.material_path')
      }
    }
  } else if (a.component_index !== undefined || a.properties !== undefined || a.component_type !== undefined || a.keywords !== undefined) {
    throw new GameHarnessError('component_type / component_index / properties / keywords 只能用于组件或材质动作（get_component / add_component / set_component / remove_component / get_material / set_material）', 'INVALID_INPUT')
  }
  if (payload.action === 'add_objects') {
    if (!payload.scene_path || !payload.scene_path.toLowerCase().endsWith('.unity')) {
      throw new GameHarnessError('add_objects 需要 scene_path，且必须以 .unity 结尾（例如 Assets/Game/Scenes/Main.unity）', 'INVALID_INPUT')
    }
    if (!Array.isArray(a.objects) || a.objects.length === 0) {
      throw new GameHarnessError('add_objects 需要非空 objects 数组', 'INVALID_INPUT')
    }
    if (a.objects.length > MAX_BATCH_OBJECTS) {
      throw new GameHarnessError(`add_objects 单次最多 ${MAX_BATCH_OBJECTS} 个对象（收到 ${a.objects.length} 个）`, 'INVALID_INPUT')
    }
    payload.objects = a.objects.map((spec, index) => normalizeBatchObjectSpec(spec, index))
  }
  if (payload.action === 'list_assets') {
    if (!payload.asset_folder) payload.asset_folder = 'Assets'
    if (!payload.asset_type) payload.asset_type = 'all'
  }
  if (payload.action === 'create_procedural_mesh') {
    if (!PROCEDURAL_MESH_SHAPES.includes(payload.shape)) {
      throw new GameHarnessError(`create_procedural_mesh 需要 shape，可选：${PROCEDURAL_MESH_SHAPES.join(' / ')}`, 'INVALID_INPUT')
    }
    if (!payload.mesh_path || !payload.mesh_path.toLowerCase().endsWith('.asset')) {
      throw new GameHarnessError('create_procedural_mesh 需要 mesh_path，且必须以 .asset 结尾（例如 Assets/Art/Meshes/Rock.asset）', 'INVALID_INPUT')
    }
    if (!('size' in payload)) payload.size = [1, 1, 1]
  }
  if (payload.action === UI_CREATE_ACTION) {
    for (const key of ['canvas_path', 'elements', 'parent', 'anchor_preset', 'anchor_min', 'anchor_max', 'pivot', 'anchored_position', 'size_delta', 'color', 'text', 'font_size', 'alignment', 'raycast_target', 'interactable', 'layout', 'object_path', 'prefab_path', 'material_path', 'active']) {
      if (a[key] !== undefined) throw new GameHarnessError(`create_ui_canvas 不接受 ${key}`, 'INVALID_INPUT')
    }
    payload.scene_path = requireUiScenePath(a.scene_path, UI_CREATE_ACTION)
    payload.name = normalizeUiName(a.name, 'create_ui_canvas.name', 'Canvas')
    const sortOrder = a.ui_sort_order === undefined ? 0 : a.ui_sort_order
    if (!Number.isInteger(sortOrder) || sortOrder < -32768 || sortOrder > 32767) {
      throw new GameHarnessError('create_ui_canvas.ui_sort_order 必须是 -32768–32767 的整数', 'INVALID_INPUT')
    }
    if (a.ui_pixel_perfect !== undefined && typeof a.ui_pixel_perfect !== 'boolean') {
      throw new GameHarnessError('create_ui_canvas.ui_pixel_perfect 必须是布尔值', 'INVALID_INPUT')
    }
    if (a.ui_event_system !== undefined && typeof a.ui_event_system !== 'boolean') {
      throw new GameHarnessError('create_ui_canvas.ui_event_system 必须是布尔值', 'INVALID_INPUT')
    }
    let scaleMode = 'constant_pixel_size'
    if (a.ui_scale_mode !== undefined) {
      if (typeof a.ui_scale_mode !== 'string' || !UI_SCALE_MODES.includes(a.ui_scale_mode.trim().toLowerCase())) {
        throw new GameHarnessError(`create_ui_canvas.ui_scale_mode 只能是 ${UI_SCALE_MODES.join(' / ')}`, 'INVALID_INPUT')
      }
      scaleMode = a.ui_scale_mode.trim().toLowerCase()
    }
    payload.ui_scale_mode = scaleMode
    if (scaleMode === 'constant_pixel_size') {
      if (a.ui_reference_resolution !== undefined) throw new GameHarnessError('ui_reference_resolution 只能用于 scale_with_screen_size 缩放模式', 'INVALID_INPUT')
      if (a.ui_match_width_or_height !== undefined) throw new GameHarnessError('ui_match_width_or_height 只能用于 scale_with_screen_size 缩放模式', 'INVALID_INPUT')
      if (a.ui_scale_factor === undefined) payload.ui_scale_factor = 1
      else if (typeof a.ui_scale_factor !== 'number' || !Number.isFinite(a.ui_scale_factor) || a.ui_scale_factor < 0.01 || a.ui_scale_factor > 100) {
        throw new GameHarnessError('create_ui_canvas.ui_scale_factor 必须是 0.01–100 的数字', 'INVALID_INPUT')
      } else payload.ui_scale_factor = a.ui_scale_factor
      payload.ui_reference_resolution = [1920, 1080]
      payload.ui_match_width_or_height = 0.5
    } else {
      if (a.ui_scale_factor !== undefined) throw new GameHarnessError('ui_scale_factor 只能用于 constant_pixel_size 缩放模式', 'INVALID_INPUT')
      payload.ui_scale_factor = 1
      payload.ui_reference_resolution = a.ui_reference_resolution === undefined
        ? [1920, 1080]
        : normalizeUiVector(a.ui_reference_resolution, 'create_ui_canvas.ui_reference_resolution', 2, { min: 1, max: 16384, integer: true })
      if (a.ui_match_width_or_height === undefined) payload.ui_match_width_or_height = 0.5
      else if (typeof a.ui_match_width_or_height !== 'number' || !Number.isFinite(a.ui_match_width_or_height) || a.ui_match_width_or_height < 0 || a.ui_match_width_or_height > 1) {
        throw new GameHarnessError('create_ui_canvas.ui_match_width_or_height 必须是 0–1 的数字', 'INVALID_INPUT')
      } else payload.ui_match_width_or_height = a.ui_match_width_or_height
    }
    payload.ui_sort_order = sortOrder
    payload.ui_pixel_perfect = a.ui_pixel_perfect === undefined ? false : a.ui_pixel_perfect
    payload.ui_event_system = a.ui_event_system === undefined ? true : a.ui_event_system
    if (a.save !== undefined && typeof a.save !== 'boolean') throw new GameHarnessError('create_ui_canvas.save 必须是布尔值', 'INVALID_INPUT')
    payload.save = a.save === undefined ? true : a.save
    delete payload.parent
    delete payload.color
    delete payload.size
    delete payload.object_path
    delete payload.prefab_path
    delete payload.material_path
    delete payload.new_name
    delete payload.active
  } else if (payload.action === UI_ADD_ACTION) {
    for (const key of ['name', 'parent', 'color', 'position', 'rotation', 'scale', 'size', 'object_path', 'prefab_path', 'material_path', 'object_name', 'component_type', 'component_index', 'properties', 'keywords', 'active', 'new_name']) {
      if (a[key] !== undefined) throw new GameHarnessError(`add_ui_element 不接受顶层 ${key}；元素属性请放在 elements[i] 中`, 'INVALID_INPUT')
    }
    payload.scene_path = requireUiScenePath(a.scene_path, UI_ADD_ACTION)
    payload.canvas_path = normalizeUiPath(a.canvas_path, 'add_ui_element.canvas_path')
    if (!Array.isArray(a.elements) || a.elements.length === 0) {
      throw new GameHarnessError('add_ui_element 需要非空 elements 数组（每项至少包含 name 和 type）', 'INVALID_INPUT')
    }
    if (a.elements.length > MAX_UI_ELEMENTS) {
      throw new GameHarnessError(`add_ui_element 单次最多 ${MAX_UI_ELEMENTS} 个元素（收到 ${a.elements.length} 个）`, 'INVALID_INPUT')
    }
    payload.elements = a.elements.map((spec, index) => normalizeUiElementSpec(spec, index, payload.canvas_path))
    const plannedPaths = new Set()
    for (const element of payload.elements) {
      const fullPath = `${element.parent}/${element.name}`
      if (plannedPaths.has(fullPath)) throw new GameHarnessError(`add_ui_element.elements 存在重复的对象路径：${fullPath}`, 'INVALID_INPUT')
      plannedPaths.add(fullPath)
    }
    if (a.save !== undefined && typeof a.save !== 'boolean') throw new GameHarnessError('add_ui_element.save 必须是布尔值', 'INVALID_INPUT')
    payload.save = a.save === undefined ? true : a.save
    for (const key of ['name', 'parent', 'color', 'position', 'rotation', 'scale', 'size', 'object_path', 'prefab_path', 'material_path', 'object_name', 'component_type', 'component_index', 'properties', 'keywords', 'active', 'new_name']) delete payload[key]
  } else if (payload.action === UI_LAYOUT_ACTION) {
    if (a.save !== undefined) throw new GameHarnessError('get_ui_layout 是只读动作，不接受 save', 'INVALID_INPUT')
    for (const key of ['name', 'parent', 'color', 'position', 'rotation', 'scale', 'size', 'elements', ...uiCreateOnlyFields, 'anchor_preset', 'anchor_min', 'anchor_max', 'pivot', 'anchored_position', 'size_delta', 'raycast_target', 'interactable', 'text', 'font_size', 'alignment', 'layout']) {
      if (a[key] !== undefined) throw new GameHarnessError(`get_ui_layout 不接受 ${key}`, 'INVALID_INPUT')
    }
    payload.scene_path = requireUiScenePath(a.scene_path, UI_LAYOUT_ACTION)
    if (a.canvas_path !== undefined && a.canvas_path !== null && a.canvas_path !== '') {
      payload.canvas_path = normalizeUiPath(a.canvas_path, 'get_ui_layout.canvas_path')
    } else {
      delete payload.canvas_path
    }
    for (const key of ['name', 'parent', 'color', 'position', 'rotation', 'scale', 'size', 'elements', ...uiCreateOnlyFields]) delete payload[key]
  }
  return payload
}

export async function runUnityEditorAction(project, workspace, input, options = {}) {
  const ws = resolveWorkspace(workspace)
  const action = input?.action
  const payload = buildRequestPayload(action, input, { workspace: ws })
  const bridge = ensureUnityBridge(project, ws)
  assertBridgeActionSupport(bridge, action)
  const dir = path.join(bridgeDir(ws), newBridgeId())
  fs.mkdirSync(dir, { recursive: true })
  const requestPath = path.join(dir, 'request.json')
  const responsePath = path.join(dir, 'response.json')
  fs.writeFileSync(requestPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
  const isRuntimePreview = action === RUNTIME_PREVIEW_ACTION
  const statePath = isRuntimePreview ? path.join(dir, 'runtime-state.json') : ''
  const spec = buildEditorBridgeCommand(project, ws, {
    requestPath,
    responsePath,
    action,
    graphics: action === PREVIEW_ACTION || isRuntimePreview,
    keepAlive: isRuntimePreview,
    statePath,
  })
  const timeout = Math.max(5000, Math.min(Number(options.timeout_ms) || (isRuntimePreview ? 120000 : 180000), 300000))
  spec.timeout_ms = timeout + 30000
  const job = startJob(ws, spec)
  const finished = await waitForJob(ws, job.id, { timeoutMs: timeout, intervalMs: 250 })

  if (finished.status === 'running') {
    return {
      job: finished,
      response: null,
      requestPath,
      responsePath,
      bridgeInstalledNow: bridge.installedNow,
      pending: true,
    }
  }

  let response = null
  if (fs.existsSync(responsePath)) {
    try { response = JSON.parse(fs.readFileSync(responsePath, 'utf8')) } catch { response = null }
  }
  if (!response) {
    const diag = diagnoseUnityJob(ws, job.id, { includeTests: false })
    throw new GameHarnessError(
      `编辑器桥没有返回结果（job ${job.id}，${finished.status}${finished.exit_code === null ? '' : ` exit=${finished.exit_code}`}）。${formatDiagnosis(diag)}`,
      'BRIDGE_NO_RESPONSE',
    )
  }
  if (!response.ok) {
    throw new GameHarnessError(`编辑器动作 ${action} 失败（job ${job.id}）：${response.error || '未知错误'}`, 'BRIDGE_ACTION_FAILED')
  }
  return {
    job: finished,
    response,
    requestPath,
    responsePath,
    bridgeInstalledNow: bridge.installedNow,
    pending: false,
  }
}

export function formatEditorResult(result) {
  const r = result.response
  const lines = []
  if (result.pending) {
    lines.push(`编辑器任务仍在运行：${result.job.id}。用 game_job_wait 等待后再查看 ${result.responsePath}`)
    return lines.join('\n')
  }
  lines.push(`编辑器动作完成：${r.action} · job ${result.job.id}${result.job.exit_code === null ? '' : ` (exit=${result.job.exit_code})`}`)
  if (r.message) lines.push(r.message)
  if (Number.isInteger(r.vertex_count) && Number.isInteger(r.triangle_count) && (r.vertex_count > 0 || r.triangle_count > 0)) {
    const bounds = Array.isArray(r.bounds_size) && r.bounds_size.length === 3
      ? ` · 包围盒 ${r.bounds_size.map(v => Number(v).toFixed(2)).join('×')}`
      : ''
    lines.push(`网格：${r.vertex_count} 顶点 / ${r.triangle_count} 三角形${bounds}`)
  }
  if (r.action === 'project_info') {
    if (r.unity_version) lines.push(`Unity 版本：${r.unity_version}`)
    if (r.project_path) lines.push(`工程：${r.project_path}`)
    if (r.active_scene) lines.push(`当前场景：${r.active_scene}`)
    if (Array.isArray(r.build_scenes)) lines.push(`构建场景：${r.build_scenes.length ? r.build_scenes.join(' | ') : '（无）'}`)
  } else if (r.action === 'list_assets') {
    const assets = Array.isArray(r.assets) ? r.assets : []
    lines.push(`资源数量：${assets.length}${typeof r.count === 'number' && r.count > assets.length ? `（结果截断，共 ${r.count} 项）` : ''}`)
    for (const asset of assets) lines.push(`- ${asset.path} · ${asset.type}`)
  } else if (r.action === 'get_hierarchy') {
    if (r.scene_path) lines.push(`场景：${r.scene_path}`)
    const items = Array.isArray(r.hierarchy) ? r.hierarchy : []
    lines.push(`对象数量：${items.length}`)
    for (const item of items) {
      const comps = Array.isArray(item.components) && item.components.length ? ` [${item.components.join(', ')}]` : ''
      const prefab = item.prefab ? ` (prefab: ${item.prefab})` : ''
      lines.push(`${'  '.repeat(Math.max(0, Number(item.depth) || 0))}- ${item.name}${item.active ? '' : ' (inactive)'}${comps}${prefab}`)
    }
  } else if (r.action === 'get_component') {
    if (r.scene_path) lines.push(`场景：${r.scene_path}`)
    if (r.object_path) lines.push(`对象：${r.object_path}`)
    const index = Number.isInteger(r.component_index) ? r.component_index : 0
    const count = Number.isInteger(r.component_count) ? r.component_count : 1
    lines.push(`组件：${r.component_type || '?'}${count > 1 ? ` [${index + 1}/${count}]` : ''}${r.component_full_type && r.component_full_type !== r.component_type ? ` (${r.component_full_type})` : ''}`)
    const properties = Array.isArray(r.properties) ? r.properties : []
    lines.push(`属性数量：${Number.isInteger(r.count) ? r.count : properties.length}${r.properties_truncated ? `（已截断，仅返回 ${properties.length} 项）` : ''}`)
    for (const property of properties) {
      const value = property.value === '' ? '（空）' : property.value
      const flags = [property.type, property.editable === false ? '只读/不支持' : '', property.component_type || ''].filter(Boolean).join(' · ')
      lines.push(`- ${property.name} = ${value}${flags ? ` · ${flags}` : ''}`)
    }
  } else if (r.action === 'get_material' || r.action === 'set_material') {
    if (r.shader) lines.push(`Shader：${r.shader}`)
    if (Array.isArray(r.keywords)) lines.push(`Keywords：${r.keywords.length ? r.keywords.join(' | ') : '（无）'}`)
    const properties = Array.isArray(r.material_properties) ? r.material_properties : []
    lines.push(`材质属性数量：${Number.isInteger(r.count) ? r.count : properties.length}${r.properties_truncated ? `（已截断，仅返回 ${properties.length} 项）` : ''}`)
    for (const property of properties) {
      const value = property.value === '' || property.value === undefined || property.value === null ? '（空）' : property.value
      const flags = [property.type, property.editable === false ? '只读/不支持' : ''].filter(Boolean).join(' · ')
      const texture = property.type === 'texture' && Array.isArray(property.scale) && property.scale.length === 2 && Array.isArray(property.offset) && property.offset.length === 2
        ? ` · scale=${property.scale.join(',')} offset=${property.offset.join(',')}`
        : ''
      lines.push(`- ${property.name} = ${value}${flags ? ` · ${flags}` : ''}${texture}`)
    }
  } else if (r.action === 'get_mesh' || r.action === 'set_mesh' || r.action === 'set_mesh_attributes' || r.action === 'set_mesh_vertices' || r.action === 'set_mesh_topology' || r.action === 'copy_mesh_to_asset') {
    const clean = value => {
      const number = Number(value)
      if (!Number.isFinite(number)) return String(value)
      return String(Math.round(number * 1e6) / 1e6)
    }
    if (Array.isArray(r.bounds_center) && r.bounds_center.length === 3) {
      lines.push(`包围盒中心：${r.bounds_center.map(clean).join(', ')}`)
    }
    const attributes = Array.isArray(r.mesh_attributes) ? r.mesh_attributes : []
    lines.push(`网格属性：${attributes.length ? attributes.join(', ') : '（无）'}${r.mesh_readable === false ? ' · 不可读' : ''}`)
    const submeshes = Array.isArray(r.mesh_submeshes) ? r.mesh_submeshes : []
    lines.push(`子网格数量：${Number.isInteger(r.submesh_count) ? r.submesh_count : submeshes.length}`)
    for (const submesh of submeshes) {
      const subBounds = Array.isArray(submesh.bounds_size) && submesh.bounds_size.length === 3
        ? ` · 包围盒 ${submesh.bounds_size.map(clean).join('×')}`
        : ''
      lines.push(`- [${submesh.index}] ${submesh.topology} · ${submesh.index_count} 索引 / ${submesh.triangle_count} 三角形${subBounds}`)
    }
    if (r.geometry_truncated) lines.push('几何采样已截断：仅返回前 128 顶点与前 128 三角形')
    if (Array.isArray(r.mesh_vertices) && r.mesh_vertices.length >= 3) {
      const vertices = []
      for (let i = 0; i + 2 < r.mesh_vertices.length; i += 3) {
        vertices.push(`${clean(r.mesh_vertices[i])},${clean(r.mesh_vertices[i + 1])},${clean(r.mesh_vertices[i + 2])}`)
      }
      lines.push(`顶点数据（${vertices.length}）：${vertices.join(' | ')}`)
    }
    const sampleLine = (label, values, stride) => {
      if (!Array.isArray(values) || values.length < stride) return
      const items = []
      for (let i = 0; i + stride - 1 < values.length; i += stride) {
        items.push(values.slice(i, i + stride).map(clean).join(','))
      }
      lines.push(`${label}（${items.length}）：${items.join(' | ')}`)
    }
    sampleLine('法线采样', r.mesh_normals, 3)
    sampleLine('切线采样', r.mesh_tangents, 4)
    sampleLine('UV0 采样', r.mesh_uvs, 2)
    sampleLine('顶点色采样', r.mesh_colors, 4)
    if (Array.isArray(r.dropped_attributes) && r.dropped_attributes.length) {
      lines.push(`已丢弃旧顶点属性：${r.dropped_attributes.join(', ')}`)
    }
    if (Array.isArray(r.mesh_triangles) && r.mesh_triangles.length >= 3) {
      const triangles = []
      for (let i = 0; i + 2 < r.mesh_triangles.length; i += 3) {
        triangles.push(`[${r.mesh_triangles[i]},${r.mesh_triangles[i + 1]},${r.mesh_triangles[i + 2]}]`)
      }
      lines.push(`三角形数据（${triangles.length}）：${triangles.join(' ')}`)
    }
    if (r.action === 'copy_mesh_to_asset') {
      if (r.source_path) lines.push(`来源网格资产：${r.source_path}${r.mesh_name ? `（${r.mesh_name}）` : ''}`)
      lines.push(`来源网格数量：${Number.isInteger(r.mesh_count) ? r.mesh_count : '?'} · 源可读=${r.source_was_readable ? '是' : '否'} · 导入器已恢复=${r.importer_restored ? '是' : '否'}`)
    }
  } else if (r.action === 'sync_mesh_references') {
    if (r.scene_path) lines.push(`场景：${r.scene_path}`)
    if (r.object_path) lines.push(`对象筛选：${r.object_path}`)
    if (r.asset_path) lines.push(`网格筛选：${r.asset_path}`)
    const refreshed = Array.isArray(r.refreshed_paths) ? r.refreshed_paths : []
    lines.push(`刷新对象：${refreshed.length} · MeshFilter ${r.mesh_filter_count || 0} · MeshCollider ${r.mesh_collider_count || 0} · SkinnedMeshRenderer ${r.skinned_mesh_renderer_count || 0}${r.unresolved_count ? ` · 跳过无资产路径引用 ${r.unresolved_count}` : ''} · ${r.saved ? '已保存场景' : '未保存场景'}`)
    for (const refreshedPath of refreshed) lines.push(`- ${refreshedPath}`)
  } else if (r.action === 'get_renderer_materials' || r.action === 'assign_material') {
    if (r.scene_path) lines.push(`场景：${r.scene_path}`)
    const paths = Array.isArray(r.material_paths) ? r.material_paths : []
    const count = Number.isInteger(r.material_count) ? r.material_count : paths.length
    const meshCount = Number.isInteger(r.mesh_submesh_count) && r.mesh_submesh_count > 0 ? ` · 网格子网格 ${r.mesh_submesh_count}` : ''
    lines.push(`材质槽数量：${count}${meshCount}`)
    for (let i = 0; i < paths.length; i += 1) lines.push(`- [${i}] ${paths[i] || '（空）'}`)
  } else if (r.action === 'get_prefab' || r.action === 'edit_prefab') {
    const clean = value => {
      const number = Number(value)
      if (!Number.isFinite(number)) return String(value)
      return String(Math.round(number * 1e6) / 1e6)
    }
    if (r.prefab_path) lines.push(`预制体：${r.prefab_path}`)
    const items = Array.isArray(r.prefab_hierarchy) ? r.prefab_hierarchy : []
    lines.push(`对象数量：${Number.isInteger(r.prefab_object_count) ? r.prefab_object_count : items.length}`)
    for (const item of items) {
      const comps = Array.isArray(item.components) && item.components.length ? ` [${item.components.join(', ')}]` : ''
      const nested = item.prefab ? ` (嵌套预制体: ${item.prefab})` : ''
      const transform = [item.local_position, item.local_euler, item.local_scale].map(values => Array.isArray(values) && values.length === 3 ? values.map(clean).join(',') : '-')
      lines.push(`${'  '.repeat(Math.max(0, Number(item.depth) || 0))}- ${item.path}${item.active ? '' : ' (inactive)'}${comps}${nested} · pos=${transform[0]} rot=${transform[1]} scale=${transform[2]}`)
    }
    const slots = Array.isArray(r.prefab_material_slots) ? r.prefab_material_slots : []
    if (slots.length) {
      lines.push(`材质槽对象数量：${slots.length}`)
      for (const slot of slots) {
        const paths = Array.isArray(slot.material_paths) ? slot.material_paths : []
        const mats = paths.map((materialPath, index) => `[${index}] ${materialPath || '（空）'}`).join(' ')
        const submeshes = Number.isInteger(slot.mesh_submesh_count) && slot.mesh_submesh_count > 0 ? ` · 网格子网格 ${slot.mesh_submesh_count}` : ''
        lines.push(`- ${slot.object_path} · ${Number.isInteger(slot.material_count) ? slot.material_count : paths.length} 槽${submeshes}${mats ? ` · ${mats}` : ''}`)
      }
    }
    if (Array.isArray(r.prefab_bounds_center) && r.prefab_bounds_center.length === 3 && Array.isArray(r.prefab_bounds_size) && r.prefab_bounds_size.length === 3) {
      lines.push(`包围盒中心：${r.prefab_bounds_center.map(clean).join(', ')}`)
      lines.push(`包围盒尺寸：${r.prefab_bounds_size.map(clean).join(' × ')}`)
    }
    if (r.action === 'edit_prefab') {
      const modified = Array.isArray(r.modified_paths) ? r.modified_paths : []
      lines.push(`编辑步骤：已执行 ${Number.isInteger(r.applied_count) ? r.applied_count : 0} 步 · ${r.saved ? '已保存预制体' : '未保存预制体'}`)
      for (const modifiedPath of modified) lines.push(`- ${modifiedPath}`)
    }
  } else if (r.action === 'get_animation_clip' || r.action === 'set_animation_clip') {
    const clean = value => {
      const number = Number(value)
      if (!Number.isFinite(number)) return String(value)
      return String(Math.round(number * 1e6) / 1e6)
    }
    if (r.animation_clip_path) lines.push(`动画片段：${r.animation_clip_path}`)
    const curves = Array.isArray(r.animation_curves) ? r.animation_curves : []
    const wrap = r.animation_wrap_mode ? ` (${r.animation_wrap_mode})` : ''
    lines.push(`时长：${clean(r.animation_length ?? 0)} 秒 · 采样率：${clean(r.animation_frame_rate ?? 0)} fps · 循环：${r.animation_loop ? '是' : '否'}${wrap} · 曲线数：${Number.isInteger(r.animation_curve_count) ? r.animation_curve_count : curves.length}`)
    for (const curve of curves) {
      const keys = Array.isArray(curve.keys) ? curve.keys : []
      const type = curve.type || 'float'
      const propertyType = curve.property_type || 'float'
      const unityProperty = curve.unity_property && curve.unity_property !== curve.property ? ` (${curve.unity_property})` : ''
      lines.push(`- ${curve.path || '(根对象)'} ${curve.property}${unityProperty} · ${propertyType}/${type} · ${Number.isInteger(curve.key_count) ? curve.key_count : keys.length} 关键帧`)
      for (const key of keys) {
        lines.push(`  t=${clean(key.time)} value=${clean(key.value)} in=${clean(key.in_tangent)} out=${clean(key.out_tangent)} interp=${key.interpolation || 'smooth'}`)
      }
    }
    if (r.action === 'set_animation_clip') {
      const mode = r.animation_clip_created ? '新建' : '替换'
      lines.push(`写入：${mode} · ${Number.isInteger(r.applied_curve_count) ? r.applied_curve_count : 0} 组曲线 / ${Number.isInteger(r.animation_binding_count) ? r.animation_binding_count : curves.length} 条标量曲线 / ${Number.isInteger(r.keyframe_count) ? r.keyframe_count : 0} 关键帧 · ${r.saved ? '已保存动画片段' : '未保存动画片段'}`)
    }
  } else if (r.action === UI_CREATE_ACTION) {
    const scaleMode = r.canvas_scaler_ui_scale_mode || '?'
    const resolution = Array.isArray(r.canvas_scaler_reference_resolution) ? r.canvas_scaler_reference_resolution.join('×') : '?'
    lines.push(`UI Canvas：${r.canvas_path || r.object_path || '?'} · ${r.canvas_render_mode || '?'} · sort=${r.canvas_sort_order ?? 0} · pixelPerfect=${r.canvas_pixel_perfect ? '是' : '否'}`)
    lines.push(`CanvasScaler：${scaleMode} · scaleFactor=${r.canvas_scaler_scale_factor ?? '?'} · reference=${resolution} · match=${r.canvas_scaler_match_width_or_height ?? '?'}`)
    lines.push(`事件系统：${r.event_system_created ? '已创建' : '未创建（复用已有或已关闭）'}${r.event_system_path ? ` · ${r.event_system_path}` : ''}`)
    lines.push(`保存：${r.saved ? '已保存场景' : '未保存场景'}`)
  } else if (r.action === UI_ADD_ACTION) {
    if (r.canvas_path) lines.push(`Canvas：${r.canvas_path}`)
    const paths = Array.isArray(r.element_paths) ? r.element_paths : []
    lines.push(`新增 UI 元素数量：${Number.isInteger(r.count) ? r.count : paths.length} · ${r.saved ? '已保存场景' : '未保存场景'}`)
    for (const elementPath of paths) lines.push(`- ${elementPath}`)
  } else if (r.action === UI_LAYOUT_ACTION) {
    const clean = value => {
      const number = Number(value)
      if (!Number.isFinite(number)) return String(value)
      return String(Math.round(number * 1e6) / 1e6)
    }
    const rectText = (x, y, w, h) => [x, y, w, h].every(v => Number.isFinite(Number(v))) ? `${clean(x)},${clean(y)} ${clean(w)}×${clean(h)}` : '?'
    const canvases = Array.isArray(r.ui_canvases) ? r.ui_canvases : []
    lines.push(`UI Canvas 数量：${Number.isInteger(r.ui_canvas_count) ? r.ui_canvas_count : canvases.length} · 事件系统：${r.ui_event_system_count ?? 0}`)
    for (const canvas of canvases) {
      lines.push(`- ${canvas.path} · ${canvas.render_mode || '?'} · sort=${canvas.sort_order ?? 0} · pixelPerfect=${canvas.pixel_perfect ? '是' : '否'} · scale=${clean(canvas.canvas_scale_factor ?? 0)} · rect=${rectText(canvas.canvas_pixel_rect_x, canvas.canvas_pixel_rect_y, canvas.canvas_pixel_rect_width, canvas.canvas_pixel_rect_height)}${canvas.has_graphic_raycaster ? ' · GraphicRaycaster' : ''}`)
    }
    const elements = Array.isArray(r.ui_elements) ? r.ui_elements : []
    lines.push(`UI 元素数量：${Number.isInteger(r.ui_element_count) ? r.ui_element_count : elements.length}`)
    for (const element of elements) {
      const indent = '  '.repeat(Math.max(0, Number(element.depth) || 0))
      const comps = Array.isArray(element.components) && element.components.length ? ` [${element.components.join(', ')}]` : ''
      const graphic = element.graphic_type ? ` · graphic=${element.graphic_type}${Array.isArray(element.color) ? ` rgba(${element.color.map(clean).join(',')})` : ''}${element.raycast_target ? ' raycast' : ''}` : ''
      const text = element.has_text ? ` · text="${element.text}" fontSize=${element.font_size} align=${element.alignment}` : ''
      const button = element.has_button ? ` · button interactable=${element.button_interactable ? '是' : '否'}` : ''
      const layout = element.layout_type ? ` · layout=${element.layout_type} padding=${(element.layout_padding || []).join(',')} spacing=${(element.layout_spacing || []).join(',')}${element.layout_cell_size && element.layout_type === 'grid' ? ` cell=${element.layout_cell_size.join('×')}` : ''}` : ''
      const anchorText = Array.isArray(element.anchor_min) && Array.isArray(element.anchor_max) ? `anchors=${element.anchor_min.join(',')}→${element.anchor_max.join(',')}` : 'anchors=?'
      const posSize = `pos=${Array.isArray(element.anchored_position) ? element.anchored_position.map(clean).join(',') : '?'} size=${Array.isArray(element.size_delta) ? element.size_delta.map(clean).join(',') : '?'}`
      const world = rectText(element.world_rect_x, element.world_rect_y, element.world_rect_width, element.world_rect_height)
      const screen = rectText(element.screen_rect_x, element.screen_rect_y, element.screen_rect_width, element.screen_rect_height)
      lines.push(`${indent}- ${element.path}${element.active ? '' : ' (inactive)'}${comps}${graphic}${text}${button}${layout}`)
      lines.push(`${indent}  ${anchorText} · ${posSize} · world=${world} · screen=${screen}`)
    }  } else if (r.action === RUNTIME_PREVIEW_ACTION) {
    const size = Number.isInteger(r.preview_width) && Number.isInteger(r.preview_height) ? `${r.preview_width}×${r.preview_height}` : '?'
    const bytes = Number.isInteger(r.preview_bytes) ? ` · ${r.preview_bytes} 字节` : ''
    const frames = Number.isInteger(r.runtime_frames) ? `第 ${r.runtime_frames} 帧` : '? 帧'
    const time = Number.isFinite(Number(r.runtime_time_seconds)) ? `游戏时间 ${Number(r.runtime_time_seconds).toFixed(3)} 秒` : '游戏时间 ? 秒'
    const realtime = Number.isFinite(Number(r.runtime_realtime_seconds)) ? ` / 真实耗时 ${Number(r.runtime_realtime_seconds).toFixed(3)} 秒` : ''
    lines.push(`运行态预览：Play Mode ${frames} / ${time}${realtime} · ${size}${bytes}`)
    if (r.runtime_camera_path) lines.push(`相机：${r.runtime_camera_path}${r.runtime_camera_created ? '（临时自动相机）' : ''}`)
    if (Number.isInteger(r.runtime_object_count)) lines.push(`场景对象数量：${r.runtime_object_count}`)
    if (Number.isInteger(r.runtime_console_error_count)) {
      lines.push(`运行态 Console 错误：${r.runtime_console_error_count}`)
      for (const item of (Array.isArray(r.runtime_console_errors) ? r.runtime_console_errors : [])) lines.push(`- ${item}`)
    }
    if (r.preview_path) lines.push(`预览文件：${r.preview_path}`)
    if (r.scene_path) lines.push(`场景：${r.scene_path}`)
  } else if (r.action === 'capture_preview') {
    const kind = r.preview_kind || 'preview'
    const type = r.preview_asset_type ? ` / ${r.preview_asset_type}` : ''
    const size = Number.isInteger(r.preview_width) && Number.isInteger(r.preview_height) ? ` · ${r.preview_width}×${r.preview_height}` : ''
    const bytes = Number.isInteger(r.preview_bytes) ? ` · ${r.preview_bytes} 字节` : ''
    const transparency = r.preview_transparent ? ' · 透明背景 RGBA' : ''
    lines.push(`预览：${kind}${type}${size}${bytes}${transparency}`)
    if (r.preview_path) lines.push(`预览文件：${r.preview_path}`)
    if (r.scene_path) lines.push(`场景：${r.scene_path}`)
    if (r.preview_animation_applied) {
      const clean = value => {
        const number = Number(value)
        if (!Number.isFinite(number)) return String(value)
        return String(Math.round(number * 1e6) / 1e6)
      }
      lines.push(`动画采样：${r.preview_animation_clip_path || ''} → ${r.preview_animation_object_path || '(根对象)'} @ ${clean(r.preview_animation_time ?? 0)} 秒${Number.isFinite(Number(r.preview_animation_length)) ? `（片段长度 ${clean(r.preview_animation_length)} 秒）` : ''}`)
    }
  } else if (r.scene_path) {
    lines.push(`场景：${r.scene_path}`)
  }
  if (r.asset_path && r.action !== 'sync_mesh_references') lines.push(`资源：${r.asset_path}`)
  if (r.action === 'add_objects') {
    const paths = Array.isArray(r.object_paths) ? r.object_paths : []
    lines.push(`创建对象数量：${paths.length}`)
    for (const objectPath of paths) lines.push(`- ${objectPath}`)
  } else if (r.object_path && r.action !== 'get_component' && r.action !== 'sync_mesh_references') {
    lines.push(`对象：${r.object_path}`)
  }
  if (r.component_type && r.action !== 'get_component') {
    const index = Number.isInteger(r.component_index) ? r.component_index : 0
    const count = Number.isInteger(r.component_count) ? r.component_count : 1
    lines.push(`组件：${r.component_type}${count > 1 ? ` [${index + 1}/${count}]` : ''}`)
  }
  if (Array.isArray(r.scene_paths) && r.scene_paths.length) lines.push(`场景：${r.scene_paths.join(' | ')}`)
  return lines.join('\n')
}

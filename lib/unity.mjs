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
  'create_material',
  'create_prefab',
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
  const text = readTextIfExists(path.join(projectRoot, 'ProjectSettings', 'EditorBuildSettings.asset'))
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
  return scenes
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
      try { def = JSON.parse(fs.readFileSync(file, 'utf8')) } catch { def = {} }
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
  if (manifestText) {
    try {
      const manifest = JSON.parse(manifestText)
      manifestDependencies = manifest.dependencies && typeof manifest.dependencies === 'object' ? manifest.dependencies : {}
    } catch { manifestDependencies = {} }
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
  const buildScenes = parseBuildScenes(projectRoot)
  const warnings = []
  if (!unityVersion) warnings.push('未找到 ProjectSettings/ProjectVersion.txt（工程可能还没被 Unity 打开过）')
  if (!manifestText) warnings.push('未找到 Packages/manifest.json（首次导入会自动生成或需要 scaffold 补齐）')
  if (!testFrameworkVersion) warnings.push('未在 Packages/manifest.json 或 packages-lock.json 找到 com.unity.test-framework；若 Unity 未解析到内置/传递测试框架，EditMode 测试可能无法运行')
  if (scenes.length && !buildScenes.some(scene => scene.enabled)) warnings.push('EditorBuildSettings 中没有启用的场景')
  if (!bridgeFiles.length) warnings.push('尚未安装 HarnessBridge（首次调用 game_unity_editor 会自动补装）')
  if (!buildScriptFiles.length) warnings.push('尚未安装 BuildGame.cs（首次运行 unity_build_windows 会自动补装通用构建脚本）')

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

export function buildRequestPayload(action, args) {
  if (!EDITOR_ACTIONS.includes(action)) {
    throw new GameHarnessError(`未知编辑器动作：${action}；可用：${EDITOR_ACTIONS.join(' / ')}`, 'INVALID_ACTION')
  }
  const a = args && typeof args === 'object' ? args : {}
  const payload = { action }
  const copyString = (key) => { if (typeof a[key] === 'string' && a[key].trim()) payload[key] = a[key].trim() }
  const copyArray = (key) => { if (Array.isArray(a[key])) payload[key] = a[key].map(Number) }
  for (const key of ['scene_path', 'asset_folder', 'asset_type', 'filter', 'name', 'primitive', 'parent', 'material_path', 'prefab_path', 'object_path', 'shader', 'shape', 'mesh_path']) copyString(key)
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
  if (payload.action === 'add_object' && !('save' in payload)) payload.save = true
  if (payload.action === 'create_scene' && !('save' in payload)) payload.save = true
  if (payload.action === 'assign_material' && !('save' in payload)) payload.save = true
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
  return payload
}

export async function runUnityEditorAction(project, workspace, input, options = {}) {
  const ws = resolveWorkspace(workspace)
  const action = input?.action
  const payload = buildRequestPayload(action, input)
  const bridge = ensureUnityBridge(project, ws)
  const dir = path.join(bridgeDir(ws), newBridgeId())
  fs.mkdirSync(dir, { recursive: true })
  const requestPath = path.join(dir, 'request.json')
  const responsePath = path.join(dir, 'response.json')
  fs.writeFileSync(requestPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
  const spec = buildEditorBridgeCommand(project, ws, { requestPath, responsePath, action })
  const timeout = Math.max(5000, Math.min(Number(options.timeout_ms) || 180000, 300000))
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
  } else if (r.scene_path) {
    lines.push(`场景：${r.scene_path}`)
  }
  if (r.asset_path) lines.push(`资源：${r.asset_path}`)
  if (r.object_path) lines.push(`对象：${r.object_path}`)
  if (Array.isArray(r.scene_paths) && r.scene_paths.length) lines.push(`场景：${r.scene_paths.join(' | ')}`)
  return lines.join('\n')
}
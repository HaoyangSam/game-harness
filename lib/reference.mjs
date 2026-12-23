/**
 * Reference-game study pipeline.
 *
 * Turns a legally analyzable reference into an actionable study:
 * - unity-project: static C# / scene / asset / asmdef / package scan
 * - unity-build: REA managed static evidence on Assembly-CSharp & custom DLLs
 * - javascript-app: the existing REA JavaScript Application Graph pipeline
 * - apk: read-only Android APK container/manifest/engine/assembly-name inventory
 *
 * It never copies reference source/assets, never unpacks encrypted/protected
 * containers, and never bypasses DRM/licensing. Output is architecture study,
 * behavior-spec prompts and acceptance-case prompts for independent implementation.
 */
import fs from 'node:fs'
import path from 'node:path'
import { GameHarnessError, resolveWorkspace, harnessDir } from './harness.mjs'
import { analyzeJsReference, runReaJson, resolveReaPackage, REA_PACKAGE } from './rea.mjs'
import { scanApk } from './apk.mjs'

export const REFERENCE_KINDS = ['unity-project', 'unity-build', 'javascript-app', 'apk', 'generic-directory']

const EXCLUDED_ASSEMBLY = /^(?:Assembly-CSharp-Editor|Unity|UnityEngine|UnityEditor|System|mscorlib|netstandard|Mono\.|Microsoft\.|nunit\.framework|JetBrains)/i
const MAX_MANAGED_ASSEMBLIES = 6

const CODE_SIGNALS = [
  ['monobehaviour', 'MonoBehaviour 组件', /\bMonoBehaviour\b/g],
  ['scriptableobject', 'ScriptableObject 数据资产', /\bScriptableObject\b/g],
  ['create_asset_menu', 'CreateAssetMenu 编辑器入口', /\[\s*CreateAssetMenu\b/g],
  ['state_machine', '状态 / 状态机', /\bStateMachine\b|\benum\s+\w*State\b/g],
  ['events', '事件 / UnityEvent / Action', /\bUnityEvent\b|\bevent\s+\w+|\bAction\s*</g],
  ['input_legacy', '旧输入 Input.GetKey/GetAxis', /\bInput\.(?:GetKey|GetAxis|GetMouseButton|GetButton)\w*/g],
  ['input_system', '新输入系统 InputSystem', /\bInputAction\b|\bInputSystem\b/g],
  ['physics3d', '3D 物理 Rigidbody / CharacterController / Physics', /\b(?:Rigidbody|CharacterController)\b|\bPhysics\.\w+/g],
  ['physics2d', '2D 物理 Rigidbody2D / Physics2D', /\bRigidbody2D\b|\bPhysics2D\.\w+/g],
  ['animation', '动画 Animator / Animation', /\b(?:Animator|AnimationClip|Animation)\b/g],
  ['audio', '音频 AudioSource / AudioClip', /\b(?:AudioSource|AudioClip|AudioListener)\b/g],
  ['ui', 'UI（Canvas / RectTransform / IMGUI）', /\b(?:Canvas|RectTransform|UnityEngine\.UI|OnGUI)\b/g],
  ['scene_management', '场景切换 SceneManager', /\bSceneManager\b/g],
  ['save_io', '存档 / 文件 / PlayerPrefs', /\bPlayerPrefs\b|\bJsonUtility\b|\bFile\.(?:Read|Write)\w*/g],
  ['coroutine', '协程 IEnumerator / StartCoroutine', /\bIEnumerator\b|\bStartCoroutine\b/g],
  ['pooling', '对象池 / Instantiate', /\bObjectPool\b|\bInstantiate\s*\(/g],
  ['randomness', '随机 Random', /\b(?:UnityEngine\.)?Random\.\w+|\bSystem\.Random\b/g],
  ['singleton', '全局单例 / DontDestroyOnLoad', /DontDestroyOnLoad|\bstatic\s+\w+\s+Instance\b/g],
  ['serialized_field', 'SerializeField 序列化字段', /\[\s*SerializeField\s*\]/g],
  ['debug_log', 'Debug.Log 日志', /\bDebug\.Log\w*/g],
  ['editor_tools', '编辑器工具（EditorWindow / MenuItem / AssetDatabase）', /\b(?:EditorWindow|MenuItem|AssetDatabase)\b/g],
  ['tests', '自动化测试（[Test] / [UnityTest]）', /\[\s*(?:Test|UnityTest)\b/g],
]

function slugOf(referencePath) {
  const base = path.basename(referencePath).replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '')
  return base || 'reference'
}

function isInside(parent, child) {
  const rel = path.relative(parent, child)
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
}

function posix(p) {
  return p.split(path.sep).join('/')
}

function readTextIfExists(file, maxBytes = 1024 * 1024) {
  try {
    const stat = fs.statSync(file)
    if (stat.size > maxBytes) return fs.readFileSync(file).subarray(0, maxBytes).toString('utf8')
    return fs.readFileSync(file, 'utf8')
  } catch {
    return ''
  }
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
}

function walkFiles(root, options = {}) {
  const out = []
  const maxFiles = options.maxFiles || 20000
  const skipDirs = new Set(options.skipDirs || [])
  const visit = (dir) => {
    if (out.length >= maxFiles) return
    let entries = []
    try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const entry of entries) {
      if (out.length >= maxFiles) return
      if (entry.name === '.git' || entry.name === '.meta' || skipDirs.has(entry.name)) continue
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) visit(full)
      else if (entry.isFile()) out.push(full)
    }
  }
  visit(root)
  return out
}

export function detectReferenceKind(referencePath) {
  let stat
  try { stat = fs.statSync(referencePath) } catch { return null }
  if (stat.isFile()) {
    const lower = referencePath.toLowerCase()
    if (lower.endsWith('.asar')) return 'javascript-app'
    if (lower.endsWith('.apk')) return 'apk'
    return 'generic-directory'
  }
  if (!stat.isDirectory()) return 'generic-directory'
  const hasAssets = fs.existsSync(path.join(referencePath, 'Assets'))
  const hasSettings = fs.existsSync(path.join(referencePath, 'ProjectSettings', 'ProjectVersion.txt'))
    || fs.existsSync(path.join(referencePath, 'ProjectSettings'))
  if (hasAssets && hasSettings) return 'unity-project'
  let entries = []
  try { entries = fs.readdirSync(referencePath, { withFileTypes: true }) } catch { entries = [] }
  const dataDir = entries.find(e => e.isDirectory() && e.name.endsWith('_Data'))
  const buildMarker = ['UnityPlayer.dll', 'GameAssembly.dll', 'UnityPlayer.so', 'UnityPlayer.dylib', 'UnityFramework']
    .some(name => fs.existsSync(path.join(referencePath, name)))
  if (buildMarker || (dataDir && fs.existsSync(path.join(referencePath, dataDir.name, 'Managed')))) return 'unity-build'
  if (fs.existsSync(path.join(referencePath, 'package.json'))) return 'javascript-app'
  if (entries.some(e => e.isFile() && /\.(?:js|cjs|mjs)$/i.test(e.name))) return 'javascript-app'
  return 'generic-directory'
}

function countByExt(files) {
  const byExt = {}
  for (const file of files) {
    const ext = path.extname(file).toLowerCase() || '(none)'
    byExt[ext] = (byExt[ext] || 0) + 1
  }
  return byExt
}

function parseBuildScenes(projectRoot) {
  const text = readTextIfExists(path.join(projectRoot, 'ProjectSettings', 'EditorBuildSettings.asset'))
  const scenes = []
  let enabled = true
  for (const line of text.replace(/\r\n/g, '\n').split('\n')) {
    const m = /^\s*-\s*enabled:\s*([01])\s*$/.exec(line)
    if (m) { enabled = m[1] === '1'; continue }
    const p = /^\s*path:\s*(Assets\/.+\.unity)\s*$/.exec(line)
    if (p) { scenes.push({ path: p[1].trim(), enabled }); enabled = true }
  }
  return scenes
}

function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
}

function parseClasses(source, relPath) {
  const cleaned = stripComments(source)
  const namespace = (/^\s*namespace\s+([\w.]+)/m.exec(cleaned) || [])[1] || ''
  const rows = []
  const re = /\b(class|struct|interface|enum)\s+([A-Za-z_]\w*)(?:\s*<[^>{}]*>)?(?:\s*:\s*([^{]+))?/g
  let m
  while ((m = re.exec(cleaned))) {
    const kind = m[1]
    const name = m[2]
    if (name === 'where') continue
    const bases = (m[3] || '').split(',').map(s => s.trim().replace(/<.*$/, '').replace(/\s+where\b.*$/, '')).filter(Boolean)
    const baseList = bases.join(', ')
    rows.push({
      name,
      kind,
      namespace,
      bases: baseList,
      file: relPath,
      line: cleaned.slice(0, m.index).split('\n').length,
      lines: Math.max(1, source.split('\n').length),
      is_monobehaviour: bases.some(b => b.endsWith('MonoBehaviour')),
      is_scriptableobject: bases.some(b => b.endsWith('ScriptableObject')),
      is_editor: /(^|\/)Editor\//.test(relPath) || bases.some(b => b.endsWith('EditorWindow') || b.endsWith('Editor')),
      is_test: /(^|\/)Tests?\//.test(relPath) || /\[\s*(?:Test|UnityTest)\b/.test(source),
    })
  }
  return rows
}

export function scanUnitySource(referencePath) {
  const assetsRoot = path.join(referencePath, 'Assets')
  const files = fs.existsSync(assetsRoot) ? walkFiles(assetsRoot, { skipDirs: ['Library', 'Temp', 'Obj'] }) : []
  const noMeta = files.filter(f => !f.endsWith('.meta'))
  const byExt = countByExt(noMeta)
  const counts = {
    files: noMeta.length,
    scripts: noMeta.filter(f => f.toLowerCase().endsWith('.cs')).length,
    scenes: byExt['.unity'] || 0,
    prefabs: byExt['.prefab'] || 0,
    materials: byExt['.mat'] || 0,
    textures: (byExt['.png'] || 0) + (byExt['.jpg'] || 0) + (byExt['.jpeg'] || 0) + (byExt['.tga'] || 0) + (byExt['.psd'] || 0),
    models: (byExt['.fbx'] || 0) + (byExt['.obj'] || 0) + (byExt['.glb'] || 0) + (byExt['.gltf'] || 0),
    audio: (byExt['.wav'] || 0) + (byExt['.mp3'] || 0) + (byExt['.ogg'] || 0),
    animations: byExt['.anim'] || 0,
    controllers: byExt['.controller'] || 0,
    shaders: byExt['.shader'] || 0,
    asmdefs: byExt['.asmdef'] || 0,
  }

  const versionText = readTextIfExists(path.join(referencePath, 'ProjectSettings', 'ProjectVersion.txt'))
  const unityVersion = (/m_EditorVersion:\s*(\S+)/.exec(versionText) || [])[1] || ''
  let packages = {}
  const manifestText = readTextIfExists(path.join(referencePath, 'Packages', 'manifest.json'))
  if (manifestText) {
    try {
      const parsed = JSON.parse(manifestText)
      packages = parsed.dependencies && typeof parsed.dependencies === 'object' ? parsed.dependencies : {}
    } catch { packages = {} }
  }

  const assemblies = []
  for (const file of noMeta.filter(f => f.toLowerCase().endsWith('.asmdef'))) {
    let def = {}
    try { def = JSON.parse(fs.readFileSync(file, 'utf8')) } catch { def = {} }
    assemblies.push({
      path: posix(path.relative(referencePath, file)),
      name: typeof def.name === 'string' ? def.name : path.basename(file, '.asmdef'),
      references: Array.isArray(def.references) ? def.references : [],
      include_platforms: Array.isArray(def.includePlatforms) ? def.includePlatforms : [],
    })
  }

  const classRows = []
  const patternStats = new Map(CODE_SIGNALS.map(([id, label]) => [id, { id, label, files: 0, occurrences: 0 }]))
  const dirScripts = new Map()
  let scannedScripts = 0
  let truncated = false
  const scriptFiles = noMeta.filter(f => f.toLowerCase().endsWith('.cs')).sort()
  for (const file of scriptFiles) {
    const rel = posix(path.relative(referencePath, file))
    const dir = posix(path.dirname(path.relative(assetsRoot, file)))
    dirScripts.set(dir, (dirScripts.get(dir) || 0) + 1)
    if (scannedScripts >= 300) { truncated = true; continue }
    const source = readTextIfExists(file, 400 * 1024)
    scannedScripts += 1
    classRows.push(...parseClasses(source, rel))
    for (const [id, , regex] of CODE_SIGNALS) {
      regex.lastIndex = 0
      const matches = source.match(regex)
      if (matches && matches.length) {
        const stat = patternStats.get(id)
        stat.files += 1
        stat.occurrences += matches.length
      }
    }
  }

  const patterns = [...patternStats.values()]
    .filter(row => row.occurrences > 0)
    .sort((a, b) => b.occurrences - a.occurrences || a.id.localeCompare(b.id))
  const modules = [...dirScripts.entries()]
    .map(([dir, count]) => ({ dir: dir === '.' ? 'Assets' : `Assets/${dir}`, scripts: count }))
    .sort((a, b) => b.scripts - a.scripts || a.dir.localeCompare(b.dir))
    .slice(0, 16)

  const classSummary = {
    total: classRows.length,
    monobehaviours: classRows.filter(c => c.is_monobehaviour).length,
    scriptableobjects: classRows.filter(c => c.is_scriptableobject).length,
    editor: classRows.filter(c => c.is_editor).length,
    tests: classRows.filter(c => c.is_test).length,
  }

  const warnings = []
  if (!unityVersion) warnings.push('未找到 ProjectSettings/ProjectVersion.txt')
  if (!scriptFiles.length) warnings.push('Assets 下没有 C# 脚本')
  if (truncated) warnings.push('C# 脚本超过 300 个，只扫描了前 300 个；统计不代表完整工程')

  return {
    unity_version: unityVersion,
    packages: Object.keys(packages).sort(),
    package_count: Object.keys(packages).length,
    build_scenes: parseBuildScenes(referencePath),
    counts,
    assemblies,
    modules,
    classes: classRows.slice(0, 300),
    class_summary: classSummary,
    patterns,
    scan: { scripts_total: scriptFiles.length, scripts_scanned: scannedScripts, truncated },
    warnings,
  }
}

function listDataInventory(dataDir) {
  if (!dataDir || !fs.existsSync(dataDir)) {
    return { levels: 0, shared_assets: 0, asset_files: 0, asset_bytes: 0, resource_files: 0, resource_bytes: 0, streaming_files: 0, streaming_bytes: 0, bundles: 0 }
  }
  let entries = []
  try { entries = fs.readdirSync(dataDir, { withFileTypes: true }) } catch { entries = [] }
  const stats = { levels: 0, shared_assets: 0, asset_files: 0, asset_bytes: 0, resource_files: 0, resource_bytes: 0, streaming_files: 0, streaming_bytes: 0, bundles: 0 }
  for (const entry of entries) {
    if (!entry.isFile()) continue
    const name = entry.name
    let size = 0
    try { size = fs.statSync(path.join(dataDir, name)).size } catch { size = 0 }
    if (/^level\d+$/.test(name)) stats.levels += 1
    if (/^sharedassets\d+\.assets$/.test(name)) stats.shared_assets += 1
    if (name.toLowerCase().endsWith('.assets')) { stats.asset_files += 1; stats.asset_bytes += size }
    if (name.toLowerCase().endsWith('.resource')) { stats.resource_files += 1; stats.resource_bytes += size }
    if (name.toLowerCase().endsWith('.bundle')) stats.bundles += 1
  }
  const streamingDir = path.join(dataDir, 'StreamingAssets')
  if (fs.existsSync(streamingDir)) {
    const files = walkFiles(streamingDir, { maxFiles: 5000 })
    stats.streaming_files = files.length
    stats.streaming_bytes = files.reduce((sum, f) => {
      try { return sum + fs.statSync(f).size } catch { return sum }
    }, 0)
  }
  return stats
}

function summarizeManagedMembers(evidence, fallbackName) {
  const normalized = evidence?.normalized_result && typeof evidence.normalized_result === 'object' ? evidence.normalized_result : {}
  const methods = Array.isArray(normalized.methods) ? normalized.methods : []
  const fields = Array.isArray(normalized.fields) ? normalized.fields : []
  const rawTypes = Array.isArray(normalized.types) ? normalized.types : []
  const methodsByType = new Map()
  const fieldsByType = new Map()
  for (const method of methods) {
    if (!method || typeof method !== 'object') continue
    const declaring = typeof method.declaring_type === 'string' ? method.declaring_type : ''
    if (!declaring) continue
    if (!methodsByType.has(declaring)) methodsByType.set(declaring, [])
    const name = typeof method.name === 'string' ? method.name : '?'
    methodsByType.get(declaring).push(name)
  }
  for (const field of fields) {
    if (!field || typeof field !== 'object') continue
    const declaring = typeof field.declaring_type === 'string' ? field.declaring_type : ''
    if (declaring) fieldsByType.set(declaring, (fieldsByType.get(declaring) || 0) + 1)
  }
  const userTypes = []
  for (const type of rawTypes) {
    if (!type || typeof type !== 'object') continue
    const fullName = typeof type.full_name === 'string' ? type.full_name : (typeof type.name === 'string' ? type.name : '')
    if (!fullName) continue
    if (fullName.startsWith('<') || /UnitySourceGeneratedAssemblyMonoScriptTypes|PrivateImplementationDetails|^__StaticArrayInitTypeSize/.test(fullName)) continue
    const names = methodsByType.get(fullName) || []
    const methodNames = [...new Set(names)].filter(name => !/^\.(?:ctor|cctor)$/.test(name)).slice(0, 48)
    userTypes.push({
      full_name: fullName,
      namespace: typeof type.namespace === 'string' ? type.namespace : '',
      methods: names.length,
      fields: fieldsByType.get(fullName) || 0,
      method_names: methodNames,
    })
  }
  userTypes.sort((a, b) => b.methods - a.methods || a.full_name.localeCompare(b.full_name))
  const hasBody = methods.filter(m => m?.body && typeof m.body === 'object' && m.body.status === 'present').length
  const callEdges = Array.isArray(normalized.call_edges) ? normalized.call_edges.length : 0
  const coverage = normalized.coverage && typeof normalized.coverage === 'object' ? normalized.coverage.state || normalized.coverage.status || null : null
  return {
    name: fallbackName,
    types_total: rawTypes.length,
    user_types_count: userTypes.length,
    methods: methods.length,
    fields: fields.length,
    methods_with_body: hasBody,
    call_edges: callEdges,
    coverage,
    user_types: userTypes.slice(0, 80),
    limitations: Array.isArray(evidence?.limitations) ? evidence.limitations.filter(x => typeof x === 'string') : [],
  }
}

function summarizeManagedArtifact(evidence) {
  const normalized = evidence?.normalized_result && typeof evidence.normalized_result === 'object' ? evidence.normalized_result : {}
  const classification = normalized.classification || {}
  return {
    evidence_id: evidence?.evidence_id || null,
    provider_id: evidence?.provider?.id || null,
    provider_version: evidence?.provider?.version || null,
    sha256: evidence?.subject?.digest?.sha256 || normalized.artifact?.sha256 || null,
    byte_length: normalized.artifact?.byte_length ?? normalized.pe?.byte_length ?? null,
    architecture: normalized.pe?.architecture || evidence?.subject?.architecture || null,
    classification: classification.status || null,
    is_managed: classification.status === 'managed' || Boolean(normalized.pe?.cli),
  }
}

export async function scanUnityBuild(referencePath, options = {}) {
  const {
    rawDir,
    runner,
    env = process.env,
    timeoutMs = 180000,
    workspace,
  } = options
  let rootEntries = []
  try { rootEntries = fs.readdirSync(referencePath, { withFileTypes: true }) } catch { rootEntries = [] }
  const dataDirEntry = rootEntries.find(e => e.isDirectory() && e.name.endsWith('_Data'))
  const dataDir = dataDirEntry ? path.join(referencePath, dataDirEntry.name) : ''
  const managedDir = dataDir ? path.join(dataDir, 'Managed') : ''
  const allDlls = managedDir && fs.existsSync(managedDir)
    ? fs.readdirSync(managedDir).filter(name => name.toLowerCase().endsWith('.dll')).sort()
    : []
  const customDlls = allDlls
    .filter(name => !EXCLUDED_ASSEMBLY.test(name))
    .sort((a, b) => {
      const score = name => name === 'Assembly-CSharp.dll' ? 0 : name === 'Assembly-CSharp-firstpass.dll' ? 1 : 2
      return score(a) - score(b) || a.localeCompare(b)
    })
    .slice(0, MAX_MANAGED_ASSEMBLIES)

  const inventory = listDataInventory(dataDir)
  const hasGameAssembly = fs.existsSync(path.join(referencePath, 'GameAssembly.dll')) || fs.existsSync(path.join(referencePath, 'GameAssembly.so'))
  const il2cpp = hasGameAssembly && customDlls.length === 0
  const warnings = []
  if (!dataDir) warnings.push('未找到 *_Data 目录')
  if (il2cpp) warnings.push('检测到 IL2CPP（GameAssembly）构建：未做脱壳/反编译，托管静态证据不适用；请用开源工程、源码授权的工程或 Mono 构建。')
  if (!allDlls.length) warnings.push('Managed 目录没有托管程序集')
  if (allDlls.length > customDlls.length) warnings.push(`Managed 中共 ${allDlls.length} 个 DLL，已过滤引擎/系统程序集，只分析前 ${customDlls.length} 个用户程序集`)

  const assemblies = []
  if (rawDir) fs.mkdirSync(rawDir, { recursive: true })
  for (const name of customDlls) {
    const dllPath = path.join(managedDir, name)
    const fileSlug = name.replace(/\.dll$/i, '').replace(/[^a-zA-Z0-9._-]+/g, '-')
    const row = { name, path: posix(path.relative(referencePath, dllPath)), artifact: null, members: null, status: 'pending', error: '' }
    try {
      const artifactResult = await runReaJson({
        commandArgs: ['inspect-managed-artifact', dllPath],
        workspace: workspace || referencePath,
        runner,
        env,
        timeoutMs,
      })
      row.artifact = summarizeManagedArtifact(artifactResult.json)
      if (rawDir) writeJson(path.join(rawDir, `${fileSlug}.artifact.json`), artifactResult.json)
      if (row.artifact.is_managed) {
        const membersResult = await runReaJson({
          commandArgs: ['inspect-managed-members', dllPath],
          workspace: workspace || referencePath,
          runner,
          env,
          timeoutMs,
        })
        row.members = summarizeManagedMembers(membersResult.json, name.replace(/\.dll$/i, ''))
        if (rawDir) writeJson(path.join(rawDir, `${fileSlug}.members.json`), membersResult.json)
      } else {
        warnings.push(`${name}: 不是托管 PE/CLI 程序集，跳过成员分析`)
      }
      row.status = 'ok'
    } catch (error) {
      row.status = 'failed'
      row.error = error?.message || String(error)
      warnings.push(`${name}: REA 分析失败：${row.error}`)
    }
    assemblies.push(row)
  }

  const markers = rootEntries.filter(e => e.isFile()).map(e => e.name)
  return {
    build_name: path.basename(referencePath),
    data_dir: dataDirEntry ? dataDirEntry.name : '',
    il2cpp,
    executable_markers: markers.filter(name => /\.(exe|so|dylib)$/i.test(name) || name === 'UnityPlayer.dll').slice(0, 12),
    managed_dll_total: allDlls.length,
    managed_dll_considered: customDlls.length,
    inventory,
    assemblies,
    warnings,
  }
}

function renderChecklist() {
  return [
    '## 它是怎么做成一款游戏的：拆解清单',
    '',
    '> 目标不是“知道用了什么库”，而是能迁移到你自己项目的设计规则与验收标准。逐条回答，并给每条标注证据位置。',
    '',
    '1. **核心循环与节奏**：玩家每 30 秒反复做什么决策？一次成功/失败循环多长？哪些数值调节奏？',
    '2. **系统边界**：把游戏拆成 3–7 个系统（规则、输入、关卡/生成、AI、战斗、资源、UI、存档），标出每个系统读写什么状态、谁调用谁。',
    '3. **内容与数据管线**：关卡、敌人、道具、升级、文本是硬编码、ScriptableObject、JSON 还是表？新增一条内容要改几个文件？',
    '4. **场景与预制体组织**：启动场景是什么？哪些对象是预制体？场景里放什么、运行时动态生成什么？',
    '5. **表现与反馈**：移动/命中/收集/失败时有什么视觉、音效、镜头或 UI 反馈？哪些是纯逻辑、哪些是表现层？',
    '6. **输入、存档与设置**：操作如何映射？存档格式、失败降级、版本迁移怎么做？',
    '7. **数值与难度曲线**：初始值、成长公式、随机种子、失败保护；最小可调参数集是什么？',
    '8. **可迁移 / 不可迁移**：列出 3 条可迁移的设计思路（写成自己的规则）与明确不照搬的部分（代码、素材、命名、界面）。',
    '9. **最小验证切片**：用自己的工程复刻哪一条核心规则？对应哪条 EditMode/黑盒验收用例？',
    '',
    '## 下一步',
    '',
    '1. 先基于本文件与原始证据写 `BEHAVIOR_SPEC.md`：每条格式为“输入 → 分支/规则 → 输出/数值”，标注证据来源；静态观察标为“观察”，推断标为“假设”。',
    '2. 把关键规则改写成自己的 `ACCEPTANCE_CASES.md` 与可执行测试（不依赖参考代码）。',
    '3. 用 `game_unity_scaffold` + 工具层做最小自有实现，跑编译/EditMode/构建验证。',
    '4. 不复制参考程序的源码、美术、音频、关卡数据、内部命名或界面。',
  ].join('\n')
}

function formatBytes(bytes) {
  const n = Number(bytes) || 0
  if (n >= 1024 * 1024 * 1024) return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} MB`
  if (n >= 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${n} B`
}

export function renderReferenceStudyMarkdown(study) {
  const lines = []
  lines.push(`# 参考游戏拆解：${study.subject_name}`, '')
  lines.push('> 合规边界：本文件只整理结构、设计与证据索引，用于产出行为规格和黑盒验收用例；不复制参考源码/素材，不包含破解、去 DRM、绕过付费或加密容器解包。', '')
  lines.push(`- 拆解类型：\`${study.kind}\``)
  lines.push(`- 参考对象：\`${study.reference}\``)
  lines.push(`- REA 包：\`${study.rea_package}\``)
  lines.push(`- 生成时间：${study.generated_at}`, '')

  if (study.kind === 'unity-project') {
    const s = study.source
    lines.push('## 工程概览', '')
    lines.push(`- Unity 版本：${s.unity_version || '未知'}`)
    lines.push(`- 包数量：${s.package_count}${s.packages.length ? `（${s.packages.slice(0, 14).join('、')}${s.packages.length > 14 ? '…' : ''}）` : ''}`)
    lines.push(`- 资源：脚本 ${s.counts.scripts} · 场景 ${s.counts.scenes} · 预制体 ${s.counts.prefabs} · 材质 ${s.counts.materials} · 贴图 ${s.counts.textures} · 模型 ${s.counts.models} · 音频 ${s.counts.audio} · asmdef ${s.counts.asmdefs}`)
    lines.push(`- 类：共 ${s.class_summary.total}（MonoBehaviour ${s.class_summary.monobehaviours}，ScriptableObject ${s.class_summary.scriptableobjects}，Editor ${s.class_summary.editor}，Test ${s.class_summary.tests}）`)
    if (s.build_scenes.length) lines.push(`- 构建场景：${s.build_scenes.map(x => `${x.path}${x.enabled ? '' : ' (off)'}`).join(' | ')}`)
    if (s.assemblies.length) {
      lines.push('', '### 程序集边界', '', '| 程序集 | 平台 | 引用 |', '| --- | --- | --- |')
      for (const a of s.assemblies.slice(0, 30)) {
        lines.push(`| ${a.name} | ${a.include_platforms.join(',') || 'all'} | ${a.references.slice(0, 6).join(', ') || '—'} |`)
      }
    }
    lines.push('', '### 模块分布（按脚本数）', '')
    for (const m of s.modules) lines.push(`- \`${m.dir}\`：${m.scripts} 个脚本`)
    lines.push('', '### 类与职责（静态）', '')
    if (s.classes.length) {
      lines.push('| 类 | 类型/基类 | 文件 | 标记 |', '| --- | --- | --- | --- |')
      for (const c of s.classes.slice(0, 90)) {
        const tags = [c.kind, c.is_monobehaviour ? 'MonoBehaviour' : '', c.is_scriptableobject ? 'ScriptableObject' : '', c.is_editor ? 'Editor' : '', c.is_test ? 'Test' : ''].filter(Boolean).join(' ')
        const bases = c.bases && !tags.includes(c.bases) ? `${tags} : ${c.bases}` : tags
        lines.push(`| \`${c.namespace ? `${c.namespace}.` : ''}${c.name}\` | ${bases} | \`${c.file}:${c.line}\` | ${c.lines} 行 |`)
      }
      if (s.classes.length > 90) lines.push('', `（仅列前 90 个，共 ${s.classes.length} 个；完整清单见 study.json）`)
    } else {
      lines.push('- （未解析到类）')
    }
    lines.push('', '### 设计信号（按代码模式出现次数）', '')
    if (s.patterns.length) {
      lines.push('| 信号 | 出现文件数 | 出现次数 |', '| --- | --- | --- |')
      for (const p of s.patterns) lines.push(`| ${p.label} | ${p.files} | ${p.occurrences} |`)
    } else {
      lines.push('- （未检测到常见信号）')
    }
    lines.push('', '> 源码拆解使用本地静态扫描（类、模块、资源与代码模式）；若需 REA 托管证据，请对 Mono 构建目录运行 `reference-study`。')
  } else if (study.kind === 'unity-build') {
    const b = study.build
    lines.push('## 构建概览', '')
    lines.push(`- 构建名：\`${b.build_name}\` · 数据目录：\`${b.data_dir || '未找到'}\``)
    lines.push(`- 后端：${b.il2cpp ? 'IL2CPP（GameAssembly 原生）' : 'Mono / 托管程序集'}`)
    lines.push(`- 可执行标记：${b.executable_markers.join('、') || '—'}`)
    lines.push(`- 数据清点：关卡 ${b.inventory.levels} · sharedassets ${b.inventory.shared_assets} · .assets ${b.inventory.asset_files} (${(b.inventory.asset_bytes / 1048576).toFixed(2)} MB) · StreamingAssets ${b.inventory.streaming_files} 个 (${(b.inventory.streaming_bytes / 1048576).toFixed(2)} MB)`)
    lines.push(`- 托管 DLL：共 ${b.managed_dll_total} 个，过滤后分析 ${b.managed_dll_considered} 个用户程序集`, '')
    lines.push('## REA 托管静态证据', '')
    if (b.assemblies.length) {
      for (const a of b.assemblies) {
        lines.push(`### ${a.name}`, '')
        if (a.status !== 'ok') {
          lines.push(`- 状态：${a.status}${a.error ? ` — ${a.error}` : ''}`, '')
          continue
        }
        const art = a.artifact || {}
        lines.push(`- Provider：${art.provider_id || '未知'} v${art.provider_version || '?'} · SHA-256：\`${(art.sha256 || '').slice(0, 16)}…\` · 托管：${art.is_managed ? '是' : '否'}`)
        if (a.members) {
          const mem = a.members
          lines.push(`- 类型 ${mem.types_total}（用户类型 ${mem.user_types_count}）· 方法 ${mem.methods}（有 IL 方法体 ${mem.methods_with_body}）· 字段 ${mem.fields} · 调用边 ${mem.call_edges} · 覆盖 ${mem.coverage || '未知'}`)
          if (mem.user_types.length) {
            lines.push('', '| 类型 | 方法数 | 字段数 | 方法名（部分） |', '| --- | --- | --- | --- |')
            for (const t of mem.user_types.slice(0, 35)) {
              lines.push(`| \`${t.full_name}\` | ${t.methods} | ${t.fields} | ${t.method_names.slice(0, 8).join(', ') || '—'} |`)
            }
          }
          if (mem.limitations.length) lines.push('', ...mem.limitations.slice(0, 3).map(x => `- 限制：${x}`))
        }
        lines.push('')
      }
    } else {
      lines.push('- 没有可分析的托管用户程序集。', '')
    }
    lines.push('> REA 只读取 PE/CLI 元数据、类型/方法/字段与 IL 锚点，不加载或执行目标程序，不复制方法体代码。')
  } else if (study.kind === 'javascript-app') {
    const d = study.js
    lines.push('## JS 应用证据摘要', '')
    lines.push(`- 函数 ${d.stats.functions} 个 · 模块依赖 ${d.dependencies.length} 条 · 静态未知项 ${d.stats.static_unknowns} 条 · 解析失败 ${d.stats.parse_failures ?? '?'}`)
    lines.push(`- 覆盖：应用图 ${d.coverage.application_graph || '未知'}；语义图 ${d.coverage.semantic_graph || '未知'}`)
    if (study.js_files?.markdown) lines.push(`- 详细摘要：\`${study.js_files.markdown}\``)
    lines.push('', '### 文件清单', '')
    for (const f of d.files.slice(0, 80)) lines.push(`- \`${f}\``)
    lines.push('', '### 函数（按源位置）', '')
    if (d.functions.length) {
      lines.push('| 函数 | 源位置 |', '| --- | --- |')
      for (const fn of d.functions.slice(0, 60)) lines.push(`| \`${fn.name}\` | \`${fn.file}:${fn.line_start || '?'}\` |`)
    } else lines.push('- （无）')
    lines.push('', '### 静态未知项', '')
    for (const u of d.unknowns.slice(0, 20)) lines.push(`- ${u.family} / ${u.reason}：${u.count}`)
    lines.push('', '### 局限性', '')
    for (const l of d.limitations.slice(0, 12)) lines.push(`- ${l}`)
  } else if (study.kind === 'apk') {
    const a = study.apk
    const e = a.engine
    const ad = a.android
    lines.push('## APK 容器清点', '')
    lines.push(`- 文件：\`${a.file_name}\` · ${formatBytes(a.size_bytes)} · SHA-256：\`${a.sha256.slice(0, 16)}…\``)
    lines.push(`- 包名：${ad.package_name || '未知'}${ad.version_name ? ` · 版本 ${ad.version_name}${ad.version_code != null ? ` (${ad.version_code})` : ''}` : ''}`)
    lines.push(`- SDK：min ${ad.min_sdk ?? '未知'} · target ${ad.target_sdk ?? '未知'} · 权限 ${ad.permissions_count} 项 · Activity ${ad.activities_count} 个${ad.main_activity ? ` · 启动 Activity \`${ad.main_activity}\`` : ''}`)
    lines.push(`- 引擎：${e.name}${e.backend ? `（${e.backend}）` : ''}${e.unity_version ? ` · Unity ${e.unity_version}` : ''}${e.metadata_version ? ` · IL2CPP 元数据 v${e.metadata_version}` : ''}`)
    lines.push(`- 引擎标记：${e.evidence.length ? e.evidence.map(x => `\`${x}\``).join('、') : '—'}`)
    lines.push(`- 压缩包：${a.zip.entries} 个条目，解压总量约 ${formatBytes(a.zip.total_uncompressed_bytes)}；assets ${a.assets.file_count} 个文件约 ${formatBytes(a.assets.total_bytes)}`)
    if (a.abis.length) lines.push(`- ABI / 原生库：${a.abis.map(x => `${x.abi}（${x.lib_count} 个 .so，${formatBytes(x.lib_bytes)}）`).join('；')}`)

    if (a.zip.top_groups.length) {
      lines.push('', '### 顶层目录体积', '', '| 目录 | 条目数 | 解压大小 |', '| --- | --- | --- |')
      for (const g of a.zip.top_groups) lines.push(`| \`${g.name}\` | ${g.count} | ${formatBytes(g.bytes)} |`)
    }
    if (a.native_libs.length) {
      lines.push('', '### 原生库（前 15）', '', '| 库 | 大小 | ABI |', '| --- | --- | --- |')
      for (const lib of a.native_libs.slice(0, 15)) lines.push(`| \`${lib.name}\` | ${formatBytes(lib.bytes)} | ${lib.abis.join(', ')} |`)
    }
    if (a.assets.top_dirs.length) {
      lines.push('', '### 资源目录（assets/）', '')
      for (const d of a.assets.top_dirs.slice(0, 10)) lines.push(`- \`${d.dir}\`：${d.count} 个文件，${formatBytes(d.bytes)}`)
      const exts = Object.entries(a.assets.by_ext).slice(0, 10).map(([k, v]) => `${k}:${v}`).join('、')
      if (exts) lines.push(`- 扩展名分布：${exts}`)
    }
    if (a.large_entries.length) {
      lines.push('', '### 大文件（前 10）', '')
      for (const f of a.large_entries.slice(0, 10)) lines.push(`- \`${f.path}\`：${formatBytes(f.bytes)}`)
    }
    if (e.id === 'unity') {
      lines.push('', '### 脚本程序集名称（仅名字，来自 ScriptingAssemblies.json）', '')
      lines.push(`- 程序集总数：${a.script_assemblies.count}`)
      if (a.script_assemblies.names.length) {
        const architectureSignals = a.script_assemblies.names.filter(n => /Assembly-CSharp|HybridCLR|Hotfix|ILRuntime|xLua|Lua|MCPForUnity|(?:^|\.)(?:Test|Tests)\.dll$/i.test(n))
        const ignored = /^(?:UnityEngine|UnityEditor|Unity\.|Unity Services|System|Microsoft|Mono\.|mscorlib|netstandard|nunit\.|Newtonsoft|TMPro|TextMeshPro|DG\.Tweening|DOTween|Cysharp|UniTask|VYaml|YamlDotNet|Sirenix|Google|Firebase|TapTap|Android|Java\.|Kotlin|ICSharpCode|JetBrains|Spine|Animancer|HybridCLR|MCPForUnity)/i
        const userLike = a.script_assemblies.names.filter(n => !ignored.test(n) && !architectureSignals.includes(n)).slice(0, 25)
        if (architectureSignals.length) lines.push(`- 架构/热更新/测试命名线索（仅命名，不代表实现细节）：${architectureSignals.slice(0, 25).map(n => `\`${n}\``).join('、')}`)
        if (userLike.length) lines.push(`- 排除引擎与常见第三方后的程序集名（前 25 个）：${userLike.map(n => `\`${n}\``).join('、')}`)
        lines.push(`- 前 40 个原始清单（完整见 study.json）：${a.script_assemblies.names.slice(0, 40).map(n => `\`${n}\``).join('、')}`)
      } else {
        lines.push('- （未解析到程序集名称）')
      }
    }
    lines.push('', '> APK 只做容器、清单、引擎指纹、程序集名称与资源体积清点；不反编译、不脱壳、不提取或复制素材/代码，不绕过付费、广告、授权或 DRM。IL2CPP 程序集名称不代表可读实现，静态清点不能替代运行观察与行为规格。')
  } else {
    const g = study.generic || {}
    lines.push('## 目录清点', '')
    lines.push(`- 文件总数：${g.file_count || 0}`)
    lines.push(`- 扩展名分布：${Object.entries(g.by_ext || {}).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => `${k}:${v}`).join('、') || '—'}`)
    lines.push('', '> 该目录未识别为 Unity 工程、Unity 构建或 JS 应用；仅做了文件清点。')
  }

  if (study.warnings && study.warnings.length) {
    lines.push('', '## 警告', '', ...study.warnings.map(w => `- ${w}`))
  }
  lines.push('', renderChecklist(), '')
  return lines.join('\n')
}

export async function studyReference(options = {}) {
  const {
    workspace,
    reference,
    authorized,
    output_dir: outputDirOption,
    timeout_ms: timeoutOption,
    runner,
    env = process.env,
  } = options
  if (authorized !== true) {
    throw new GameHarnessError('需要显式确认你拥有分析该参考程序的合法授权（authorized: true）。本工具只产出拆解研究、行为规格与验收用例，不复制源码/素材。', 'AUTHORIZATION_REQUIRED')
  }
  if (typeof reference !== 'string' || !reference.trim()) {
    throw new GameHarnessError('reference 不能为空（Unity 工程目录、Unity 构建目录、本地 JS 应用/.asar 或 .apk 文件）', 'INVALID_INPUT')
  }
  const ws = resolveWorkspace(workspace)
  const referencePath = path.resolve(ws, reference.trim())
  if (!fs.existsSync(referencePath)) {
    throw new GameHarnessError(`参考对象不存在：${referencePath}`, 'REFERENCE_NOT_FOUND')
  }
  const kind = detectReferenceKind(referencePath)
  const outputDir = outputDirOption
    ? path.resolve(ws, outputDirOption)
    : path.join(harnessDir(ws), 'reference', slugOf(referencePath))
  if (isInside(referencePath, outputDir)) {
    throw new GameHarnessError(`输出目录不能在参考对象内部：${outputDir}。请把 output_dir 指到参考目录之外。`, 'OUTPUT_INSIDE_REFERENCE')
  }
  fs.mkdirSync(outputDir, { recursive: true })
  const timeoutMs = Math.max(5000, Math.min(Number(timeoutOption) || 180000, 600000))
  function buildSubjectName(target) {
    const leaf = path.basename(target)
    let dir = path.dirname(target)
    if (/^(?:builds?|bin|out)$/i.test(path.basename(dir))) dir = path.dirname(dir)
    return `${path.basename(dir)} (${leaf})`
  }
  const study = {
    schema: 'game-harness-reference-study',
    generated_at: new Date().toISOString(),
    kind,
    reference: referencePath,
    subject_name: kind === 'unity-build' ? buildSubjectName(referencePath) : path.basename(referencePath),
    rea_package: resolveReaPackage(env),
    warnings: [],
  }
  let extraFiles = {}

  if (kind === 'unity-project') {
    study.source = scanUnitySource(referencePath)
    study.warnings = study.source.warnings.slice()
  } else if (kind === 'unity-build') {
    study.build = await scanUnityBuild(referencePath, {
      rawDir: path.join(outputDir, 'raw'),
      runner,
      env,
      timeoutMs,
      workspace: ws,
    })
    study.warnings = study.build.warnings.slice()
  } else if (kind === 'javascript-app') {
    const jsOut = path.join(outputDir, 'js')
    const result = await analyzeJsReference({
      workspace: ws,
      reference: referencePath,
      authorized: true,
      output_dir: jsOut,
      timeout_ms: timeoutMs,
      runner,
      env,
    })
    study.js = result.digest
    study.js_files = {
      evidence: result.evidencePath,
      summary: result.summaryPath,
      markdown: result.markdownPath,
    }
    study.warnings = Array.isArray(result.digest.limitations) ? [] : []
    extraFiles = { 'js/rea-summary.md': result.markdownPath }
  } else if (kind === 'apk') {
    study.apk = await scanApk(referencePath)
    study.warnings = study.apk.warnings.slice()
  } else {
    const files = walkFiles(referencePath, { maxFiles: 5000 })
    study.generic = { file_count: files.length, by_ext: countByExt(files) }
    study.warnings = ['未识别为 Unity 工程 / Unity Mono 构建 / JS 应用 / APK，仅做文件清点']
  }

  const studyPath = path.join(outputDir, 'study.json')
  const markdownPath = path.join(outputDir, 'REFERENCE_STUDY.md')
  const markdown = renderReferenceStudyMarkdown(study)
  writeJson(studyPath, study)
  fs.writeFileSync(markdownPath, markdown.endsWith('\n') ? markdown : `${markdown}\n`, 'utf8')
  return { outputDir, studyPath, markdownPath, rawDir: kind === 'unity-build' ? path.join(outputDir, 'raw') : null, study, markdown, extraFiles }
}

export { REA_PACKAGE }
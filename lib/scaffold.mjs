/**
 * Copies the verified Unity first-slice template into a Game Harness workspace.
 * Never overwrites existing project files; merges the Test Framework package into an
 * existing Packages/manifest.json when needed.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { GameHarnessError, readProject, resolveWorkspace } from './harness.mjs'
import { detectEngines, unityProjectPath } from './engines.mjs'

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const SCAFFOLD_TEMPLATES = {
  // 默认模板：俯视角 2D 割草幸存者起手模板（自动攻击 + 波次 + 升级三选一）
  survivor: {
    label: '割草幸存者第一切片（俯视角自动攻击 + 波次 + 升级三选一）',
    root: path.join(PACKAGE_ROOT, 'templates', 'survivor-slice'),
    marker: path.join('Assets', 'Game', 'Runtime', 'Survivor.Runtime.asmdef'),
  },
  tower: {
    label: '塔防第一切片（俯视 2D 网格塔防 + 固定路径 + 5 波）',
    root: path.join(PACKAGE_ROOT, 'templates', 'tower-slice'),
    marker: path.join('Assets', 'Game', 'Runtime', 'Tower.Runtime.asmdef'),
    buildScene: path.join('Assets', 'Game', 'Scenes', 'Main.unity'),
  },
  grid: {
    label: '2D 格子肉鸽模板（规则 + IMGUI）',
    root: path.join(PACKAGE_ROOT, 'templates', 'unity-slice'),
    marker: path.join('Assets', 'Game', 'Runtime', 'Game.Runtime.asmdef'),
  },
  rollball: {
    label: '滚滚收集 3D 物理探针（Rigidbody + 运行时 3D 场景）',
    root: path.join(PACKAGE_ROOT, 'templates', 'rollball-3d'),
    marker: path.join('Assets', 'RollBall', 'Runtime', 'RollBall.Core.asmdef'),
  },
}

function copyDirIfMissing(src, dst, copied) {
  if (!fs.existsSync(src)) return
  fs.mkdirSync(dst, { recursive: true })
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, entry.name)
    const to = path.join(dst, entry.name)
    if (entry.isDirectory()) {
      copyDirIfMissing(from, to, copied)
    } else if (!fs.existsSync(to)) {
      fs.copyFileSync(from, to)
      copied.push(to)
    }
  }
}

function builtinPackageVersion(editorPath, packageName, fallback) {
  if (!editorPath) return fallback
  try {
    const editorRoot = path.resolve(path.dirname(editorPath), '..')
    const pkg = path.join(editorRoot, 'Data', 'Resources', 'PackageManager', 'BuiltInPackages', packageName, 'package.json')
    if (fs.existsSync(pkg)) {
      const version = JSON.parse(fs.readFileSync(pkg, 'utf8')).version
      if (typeof version === 'string' && version.trim()) return version.trim()
    }
  } catch { /* fall back to the version verified on Unity 6000.7 */ }
  return fallback
}

function builtinTestFrameworkVersion(editorPath) {
  return builtinPackageVersion(editorPath, 'com.unity.test-framework', '1.9.0')
}

function builtinUguiVersion(editorPath) {
  return builtinPackageVersion(editorPath, 'com.unity.ugui', '2.7.0')
}

function ensureManifest(unityProject, testFrameworkVersion, uguiVersion = '2.7.0') {
  const file = path.join(unityProject, 'Packages', 'manifest.json')
  fs.mkdirSync(path.dirname(file), { recursive: true })
  let manifest = null
  if (fs.existsSync(file)) {
    try { manifest = JSON.parse(fs.readFileSync(file, 'utf8')) } catch (error) {
      throw new GameHarnessError(`Packages/manifest.json 不是有效 JSON：${error.message}`, 'CORRUPT')
    }
  }
  if (!manifest || typeof manifest !== 'object') manifest = {}
  if (!manifest.dependencies || typeof manifest.dependencies !== 'object') manifest.dependencies = {}
  if (!manifest.dependencies['com.unity.test-framework']) {
    manifest.dependencies['com.unity.test-framework'] = testFrameworkVersion
  }
  if (!manifest.dependencies['com.unity.ugui']) {
    manifest.dependencies['com.unity.ugui'] = uguiVersion
  }
  const defaults = {
    'com.unity.modules.audio': '1.0.0',
    'com.unity.modules.imgui': '1.0.0',
    'com.unity.modules.jsonserialize': '1.0.0',
    'com.unity.modules.physics': '1.0.0',
    'com.unity.modules.physics2d': '1.0.0',
    'com.unity.modules.screencapture': '1.0.0',
    'com.unity.modules.ui': '1.0.0',
    'com.unity.modules.uielements': '1.0.0',
  }
  for (const [name, version] of Object.entries(defaults)) {
    if (!manifest.dependencies[name]) manifest.dependencies[name] = version
  }
  fs.writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
  return manifest
}

export const DEFAULT_SCAFFOLD_TEMPLATE = 'survivor'

export function scaffoldUnityProject(workspace, options = {}) {
  const ws = resolveWorkspace(workspace)
  const project = readProject(ws)
  if (project.engine !== 'unity') {
    throw new GameHarnessError('当前项目 engine 不是 unity，不能套用 Unity 模板', 'UNSUPPORTED_ENGINE')
  }
  const templateKey = options.template || DEFAULT_SCAFFOLD_TEMPLATE
  const template = SCAFFOLD_TEMPLATES[templateKey]
  if (!template) {
    throw new GameHarnessError(
      `未知 Unity 模板：${templateKey}；可用：${Object.keys(SCAFFOLD_TEMPLATES).join(' / ')}`,
      'INVALID_TEMPLATE',
    )
  }
  if (!fs.existsSync(template.root)) {
    throw new GameHarnessError(`找不到 Unity 模板目录：${template.root}`, 'TEMPLATE_MISSING')
  }
  if (options.editor_path) {
    project.editor_path = options.editor_path
    fs.writeFileSync(path.join(ws, '.game-harness', 'project.json'), `${JSON.stringify(project, null, 2)}\n`, 'utf8')
  }
  const unityProject = unityProjectPath(project, ws)
  if (fs.existsSync(unityProject) && fs.readdirSync(unityProject).length > 0) {
    const existing = Object.entries(SCAFFOLD_TEMPLATES)
      .find(([, candidate]) => fs.existsSync(path.join(unityProject, candidate.marker)))
    if (existing) {
      return {
        unityProject,
        template: existing[0],
        requestedTemplate: templateKey,
        copied: [],
        alreadyInitialized: true,
        manifest: null,
      }
    }
  }
  const detection = detectEngines({ projectEditorPath: project.editor_path })
  const editor = detection.unity.selected
  const tfVersion = builtinTestFrameworkVersion(editor?.path)
  const uguiVersion = builtinUguiVersion(editor?.path)
  const copied = []
  copyDirIfMissing(path.join(template.root, 'Assets'), path.join(unityProject, 'Assets'), copied)
  const manifest = ensureManifest(unityProject, tfVersion, uguiVersion)
  if (template.buildScene) {
    const buildSettingsFile = path.join(unityProject, 'ProjectSettings', 'EditorBuildSettings.asset')
    if (!fs.existsSync(buildSettingsFile)) {
      const sceneAbs = path.join(unityProject, ...template.buildScene.split('/').map(part => part.replace(/\//g, path.sep)))
      const metaFile = `${sceneAbs}.meta`
      let guid = null
      try {
        const meta = fs.readFileSync(metaFile, 'utf8')
        const m = /^guid:\s*([0-9a-fA-F]{32})\s*$/m.exec(meta)
        if (m) guid = m[1]
      } catch { /* fall through */ }
      if (guid) {
        fs.mkdirSync(path.dirname(buildSettingsFile), { recursive: true })
        const content = `%YAML 1.1\n%TAG !u! tag:unity3d.com,2011:\n--- !u!1045 &1\nEditorBuildSettings:\n  m_ObjectHideFlags: 0\n  serializedVersion: 2\n  m_Scenes:\n  - enabled: 1\n    path: ${template.buildScene.replace(/\\/g, '/')}\n    guid: ${guid}\n  m_configObjects: {}\n`
        fs.writeFileSync(buildSettingsFile, content, 'utf8')
      }
    }
  }
  const projectVersionFile = path.join(unityProject, 'ProjectSettings', 'ProjectVersion.txt')
  // 没有本机 Unity 时也写入清单目标版本，保证无 Unity 环境能完成 init+scaffold，且 doctor 能识别工程已存在。
  const fallbackUnityVersion = (() => {
    try {
      const manifest = JSON.parse(fs.readFileSync(path.join(PACKAGE_ROOT, 'runtime', 'manifest.json'), 'utf8'))
      if (typeof manifest?.unity?.recommended === 'string' && manifest.unity.recommended.trim()) return manifest.unity.recommended.trim()
    } catch { /* fall through */ }
    return '6000.7.1f1'
  })()
  const unityVersion = editor?.version && editor.version !== 'unknown' ? editor.version : fallbackUnityVersion
  if (!fs.existsSync(projectVersionFile)) {
    fs.mkdirSync(path.dirname(projectVersionFile), { recursive: true })
    fs.writeFileSync(projectVersionFile, `m_EditorVersion: ${unityVersion}\n`, 'utf8')
  }
  return {
    unityProject,
    template: templateKey,
    requestedTemplate: templateKey,
    copied,
    alreadyInitialized: false,
    manifest,
    editor: editor || null,
  }
}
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
const TEMPLATE_ROOT = path.join(PACKAGE_ROOT, 'templates', 'unity-slice')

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

function builtinTestFrameworkVersion(editorPath) {
  if (!editorPath) return '1.9.0'
  try {
    const editorRoot = path.resolve(path.dirname(editorPath), '..')
    const pkg = path.join(editorRoot, 'Data', 'Resources', 'PackageManager', 'BuiltInPackages', 'com.unity.test-framework', 'package.json')
    if (fs.existsSync(pkg)) {
      const version = JSON.parse(fs.readFileSync(pkg, 'utf8')).version
      if (typeof version === 'string' && version.trim()) return version.trim()
    }
  } catch { /* fall back to the version verified on Unity 6000.7 */ }
  return '1.9.0'
}

function ensureManifest(unityProject, testFrameworkVersion) {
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
  const defaults = {
    'com.unity.modules.audio': '1.0.0',
    'com.unity.modules.imgui': '1.0.0',
    'com.unity.modules.jsonserialize': '1.0.0',
    'com.unity.modules.physics2d': '1.0.0',
    'com.unity.modules.ui': '1.0.0',
    'com.unity.modules.uielements': '1.0.0',
  }
  for (const [name, version] of Object.entries(defaults)) {
    if (!manifest.dependencies[name]) manifest.dependencies[name] = version
  }
  fs.writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
  return manifest
}

export function scaffoldUnityProject(workspace, options = {}) {
  const ws = resolveWorkspace(workspace)
  const project = readProject(ws)
  if (project.engine !== 'unity') {
    throw new GameHarnessError('当前项目 engine 不是 unity，不能套用 Unity 切片模板', 'UNSUPPORTED_ENGINE')
  }
  if (!fs.existsSync(TEMPLATE_ROOT)) {
    throw new GameHarnessError(`找不到 Unity 模板目录：${TEMPLATE_ROOT}`, 'TEMPLATE_MISSING')
  }
  if (options.editor_path) {
    project.editor_path = options.editor_path
    fs.writeFileSync(path.join(ws, '.game-harness', 'project.json'), `${JSON.stringify(project, null, 2)}\n`, 'utf8')
  }
  const unityProject = unityProjectPath(project, ws)
  if (fs.existsSync(unityProject) && fs.readdirSync(unityProject).length > 0) {
    const hasTemplate = fs.existsSync(path.join(unityProject, 'Assets', 'Game', 'Runtime', 'Game.Runtime.asmdef'))
    if (hasTemplate) {
      return { unityProject, copied: [], alreadyInitialized: true, manifest: null }
    }
  }
  const detection = detectEngines({ projectEditorPath: project.editor_path })
  const editor = detection.unity.selected
  const tfVersion = builtinTestFrameworkVersion(editor?.path)
  const copied = []
  copyDirIfMissing(path.join(TEMPLATE_ROOT, 'Assets'), path.join(unityProject, 'Assets'), copied)
  const manifest = ensureManifest(unityProject, tfVersion)
  const projectVersionFile = path.join(unityProject, 'ProjectSettings', 'ProjectVersion.txt')
  if (!fs.existsSync(projectVersionFile) && editor?.version) {
    fs.mkdirSync(path.dirname(projectVersionFile), { recursive: true })
    fs.writeFileSync(projectVersionFile, `m_EditorVersion: ${editor.version}\n`, 'utf8')
  }
  return { unityProject, copied, alreadyInitialized: false, manifest, editor: editor || null }
}
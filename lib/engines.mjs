/**
 * Engine discovery and whitelisted Unity command presets.
 * Detects installed editors without launching them; command creation is explicit.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { GameHarnessError } from './harness.mjs'

export const PRESETS = ['unity_compile', 'unity_editmode_tests', 'unity_build_windows', 'unity_open']
export const BUILTIN_PRESETS = ['unity_compile', 'unity_editmode_tests', 'unity_build_windows', 'unity_open']

function exists(file) {
  try {
    // lstat also recognizes Windows App Execution Aliases (MSIX reparse points),
    // for which fs.existsSync can return false even though the alias is usable.
    fs.lstatSync(file)
    return true
  } catch {
    return false
  }
}

function safeReaddir(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return []
  }
}

function normalizePath(value) {
  return typeof value === 'string' ? value.replace(/^["']|["']$/g, '').trim() : ''
}

function versionKey(label) {
  return label.split(/[^0-9A-Za-z.]+/).filter(Boolean).join('.')
}

function addUnityEditor(found, exePath, source) {
  if (!exists(exePath)) return
  let version = ''
  const parts = path.normalize(exePath).split(path.sep)
  const editorIndex = parts.lastIndexOf('Editor')
  if (editorIndex > 0) version = parts[editorIndex - 1]
  version = version.replace(/^Unity\s+/i, '').trim()
  if (!version || version === 'Editor') {
    const meta = path.join(path.dirname(exePath), '..', '..', '..', 'package.json')
    if (exists(meta)) {
      try { version = JSON.parse(fs.readFileSync(meta, 'utf8')).version || '' } catch { /* ignore */ }
    }
  }
  if (found.some(item => path.resolve(item.path).toLowerCase() === path.resolve(exePath).toLowerCase())) return
  found.push({ path: exePath, version: version || 'unknown', source })
}

function addUnrealEditor(found, exePath, source) {
  if (!exists(exePath)) return
  const parts = path.normalize(exePath).split(path.sep)
  const ueIndex = parts.findIndex(part => /^UE_/i.test(part))
  const version = ueIndex >= 0 ? parts[ueIndex].replace(/^UE_/i, '') : 'unknown'
  if (found.some(item => path.resolve(item.path).toLowerCase() === path.resolve(exePath).toLowerCase())) return
  found.push({ path: exePath, version: version || 'unknown', source })
}

function sortByVersion(items) {
  return [...items].sort((a, b) => versionKey(b.version).localeCompare(versionKey(a.version), undefined, { numeric: true }))
}

export function detectEngines(options = {}) {
  const env = options.env ?? process.env
  const platform = options.platform ?? process.platform
  const home = options.home ?? os.homedir()
  const projectEditor = normalizePath(options.projectEditorPath)

  const unityFound = []
  const unrealFound = []
  const unityHubs = []

  const unityExplicit = normalizePath(env.UNITY_EDITOR)
  if (unityExplicit) addUnityEditor(unityFound, unityExplicit, 'env:UNITY_EDITOR')
  const unrealExplicit = normalizePath(env.UNREAL_EDITOR)
  if (unrealExplicit) addUnrealEditor(unrealFound, unrealExplicit, 'env:UNREAL_EDITOR')

  if (projectEditor) {
    addUnityEditor(unityFound, projectEditor, 'project.editor_path')
    addUnrealEditor(unrealFound, projectEditor, 'project.editor_path')
  }

  const defaultEditorRoots = platform === 'win32'
    ? [
        'C:\\Program Files\\Unity\\Hub\\Editor',
        'C:\\Program Files (x86)\\Unity\\Hub\\Editor',
        'C:\\Program Files\\Unity\\Editor',
        'D:\\Unity\\Hub\\Editor',
        'D:\\Program Files\\Unity\\Hub\\Editor',
        'E:\\Unity\\Hub\\Editor',
        path.join(home, 'AppData', 'Local', 'Programs', 'Unity', 'Hub', 'Editor'),
      ]
    : [
        '/Applications/Unity/Hub/Editor',
        path.join(home, 'Unity/Hub/Editor'),
      ]
  const editorRoots = options.editorRoots ?? defaultEditorRoots
  for (const root of editorRoots) {
    if (!exists(root)) continue
    for (const entry of safeReaddir(root)) {
      if (!entry.isDirectory()) continue
      const versionDir = path.join(root, entry.name)
      const candidates = platform === 'win32'
        ? [path.join(versionDir, 'Editor', 'Unity.exe'), path.join(versionDir, 'Unity.exe')]
        : [path.join(versionDir, 'Unity.app', 'Contents', 'MacOS', 'Unity'), path.join(versionDir, 'Editor', 'Unity')]
      for (const candidate of candidates) addUnityEditor(unityFound, candidate, root)
    }
    // Older non-Hub layout: <root>/Editor/Unity.exe
    addUnityEditor(unityFound, path.join(root, 'Editor', 'Unity.exe'), root)
  }

  // Standalone Editor installer layout (no Hub): C:\Program Files\Unity 6000.3.x\Editor\Unity.exe
  const programRoots = options.programRoots ?? (platform === 'win32'
    ? ['C:\\Program Files', 'C:\\Program Files (x86)', 'D:\\Program Files']
    : ['/Applications'])
  for (const programRoot of programRoots) {
    if (!exists(programRoot)) continue
    for (const entry of safeReaddir(programRoot)) {
      if (!entry.isDirectory() || !/^Unity(\s|$)/i.test(entry.name)) continue
      if (/Hub/i.test(entry.name)) continue
      const base = path.join(programRoot, entry.name)
      const candidates = platform === 'win32'
        ? [path.join(base, 'Editor', 'Unity.exe'), path.join(base, 'Unity.exe')]
        : [path.join(base, 'Unity.app', 'Contents', 'MacOS', 'Unity')]
      for (const candidate of candidates) addUnityEditor(unityFound, candidate, programRoot)
    }
  }

  const defaultHubPaths = platform === 'win32'
    ? [
        'C:\\Program Files\\Unity Hub\\Unity Hub.exe',
        'C:\\Program Files (x86)\\Unity Hub\\Unity Hub.exe',
        'D:\\Program Files\\Unity Hub\\Unity Hub.exe',
        path.join(home, 'AppData', 'Local', 'Programs', 'Unity Hub', 'Unity Hub.exe'),
        // Unity Hub 4 ships as an MSIX; the App Execution Alias is stable across package versions.
        path.join(home, 'AppData', 'Local', 'Microsoft', 'WindowsApps', 'unityhub.exe'),
      ]
    : ['/Applications/Unity Hub.app']
  const hubPaths = options.hubPaths ?? defaultHubPaths
  for (const hub of hubPaths) {
    if (exists(hub) && !unityHubs.includes(hub)) unityHubs.push(hub)
  }

  const defaultUnrealRoots = platform === 'win32'
    ? ['C:\\Program Files\\Epic Games', 'D:\\Epic Games', 'D:\\Program Files\\Epic Games', 'E:\\Epic Games']
    : ['/Users/Shared/Epic Games']
  const unrealRoots = options.unrealRoots ?? defaultUnrealRoots
  for (const root of unrealRoots) {
    if (!exists(root)) continue
    for (const entry of safeReaddir(root)) {
      if (!entry.isDirectory() || !/^UE_/i.test(entry.name)) continue
      const candidate = platform === 'win32'
        ? path.join(root, entry.name, 'Engine', 'Binaries', 'Win64', 'UnrealEditor-Cmd.exe')
        : path.join(root, entry.name, 'Engine', 'Binaries', 'Mac', 'UnrealEditor-Cmd')
      addUnrealEditor(unrealFound, candidate, root)
    }
  }

  const unityEditors = sortByVersion(unityFound)
  const unrealEditors = sortByVersion(unrealFound)
  return {
    platform,
    unity: {
      hub: unityHubs[0] || '',
      hubs: unityHubs,
      editors: unityEditors,
      selected: unityEditors[0] || null,
    },
    unreal: {
      editors: unrealEditors,
      selected: unrealEditors[0] || null,
    },
  }
}

export function formatEngineStatus(detection) {
  const lines = []
  const u = detection.unity
  lines.push(`Unity：${u.selected ? `已找到 ${u.selected.version}` : '未找到可用编辑器'}`)
  if (u.hub) lines.push(`- Unity Hub：${u.hub}`)
  else lines.push('- Unity Hub：未找到')
  if (u.editors.length === 0) {
    lines.push('- 安装提示：安装 Unity Hub 后添加 Unity 6 LTS；Windows 平台构建支持通常已内置，无需额外勾选模块。')
  } else {
    for (const item of u.editors) lines.push(`- ${item.version}: ${item.path}（${item.source}）`)
  }
  const r = detection.unreal
  lines.push(`Unreal：${r.selected ? `已找到 ${r.selected.version}` : '未找到（V0.1 暂不启用 Unreal 预设）'}`)
  for (const item of r.editors) lines.push(`- ${item.version}: ${item.path}（${item.source}）`)
  return lines.join('\n')
}

export function unityProjectPath(project, workspace) {
  const rel = project.unity_project || 'UnityProject'
  return path.resolve(workspace, rel)
}

function resolveUnityEditor(project, detection) {
  const configured = normalizePath(project.editor_path)
  if (configured) {
    if (!exists(configured)) throw new GameHarnessError(`项目配置的 editor_path 不存在：${configured}`, 'EDITOR_NOT_FOUND')
    return configured
  }
  if (!detection.unity.selected) {
    throw new GameHarnessError('未找到 Unity 编辑器。请安装 Unity LTS，或先用 game_project_update 设置 editor_path。', 'EDITOR_NOT_FOUND')
  }
  return detection.unity.selected.path
}

export function buildPresetCommand(project, workspace, preset, options = {}) {
  if (!PRESETS.includes(preset)) {
    throw new GameHarnessError(`未知预设 ${preset}；可用：${PRESETS.join(' / ')}`, 'INVALID_PRESET')
  }
  if (project.engine !== 'unity') {
    throw new GameHarnessError(`当前项目引擎为 ${project.engine}；V0.1 只实现 Unity 预设`, 'UNSUPPORTED_ENGINE')
  }
  const detection = options.detection ?? detectEngines({ projectEditorPath: project.editor_path })
  const editor = resolveUnityEditor(project, detection)
  const unityProject = unityProjectPath(project, workspace)
  if (!exists(unityProject)) {
    throw new GameHarnessError(`Unity 工程目录不存在：${unityProject}；先在 V0.2 创建或恢复工程`, 'UNITY_PROJECT_MISSING')
  }
  if (preset === 'unity_open') {
    return {
      preset,
      label: '打开 Unity 编辑器',
      command: editor,
      args: ['-projectPath', unityProject],
      cwd: workspace,
    }
  }
  if (preset === 'unity_compile') {
    return {
      preset,
      label: 'Unity 批处理编译检查',
      command: editor,
      args: ['-batchmode', '-nographics', '-quit', '-projectPath', unityProject, '-logFile', '-'],
      cwd: workspace,
    }
  }
  if (preset === 'unity_build_windows') {
    return {
      preset,
      label: 'Unity Windows x64 构建',
      command: editor,
      args: [
        '-batchmode', '-nographics', '-quit', '-projectPath', unityProject,
        '-executeMethod', 'GameHarness.EditorTools.BuildGame.BuildWindows',
        '-logFile', '-',
      ],
      cwd: workspace,
    }
  }
  const resultsFile = path.resolve(workspace, '.game-harness', 'test-results', 'editmode.xml')
  fs.mkdirSync(path.dirname(resultsFile), { recursive: true })
  return {
    preset,
    label: 'Unity EditMode 测试',
    command: editor,
    args: [
      '-batchmode', '-nographics', '-projectPath', unityProject,
      '-runTests', '-testPlatform', 'EditMode',
      '-testResults', resultsFile, '-logFile', '-',
    ],
    cwd: workspace,
  }
}

export function buildEditorBridgeCommand(project, workspace, options = {}) {
  if (project.engine !== 'unity') {
    throw new GameHarnessError(`当前项目引擎为 ${project.engine}；编辑器桥只支持 Unity`, 'UNSUPPORTED_ENGINE')
  }
  const requestPath = normalizePath(options.requestPath)
  const responsePath = normalizePath(options.responsePath)
  if (!requestPath || !responsePath) {
    throw new GameHarnessError('编辑器桥需要 requestPath 与 responsePath', 'INVALID_INPUT')
  }
  const detection = options.detection ?? detectEngines({ projectEditorPath: project.editor_path })
  const editor = resolveUnityEditor(project, detection)
  const unityProject = unityProjectPath(project, workspace)
  if (!exists(unityProject)) {
    throw new GameHarnessError(`Unity 工程目录不存在：${unityProject}`, 'UNITY_PROJECT_MISSING')
  }
  return {
    preset: 'unity_bridge',
    label: `Unity 编辑器操作：${options.action || 'bridge'}`,
    command: editor,
    args: [
      '-batchmode', '-nographics', '-quit', '-projectPath', unityProject,
      '-executeMethod', 'GameHarness.Bridge.HarnessBridge.Run',
      '-logFile', '-',
    ],
    cwd: workspace,
    env: {
      GAME_HARNESS_BRIDGE_REQUEST: requestPath,
      GAME_HARNESS_BRIDGE_RESPONSE: responsePath,
    },
  }
}
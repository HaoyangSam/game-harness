/**
 * `game-harness setup` 与启动器共用的机器级组件检测、计划与执行实现。
 *
 * 只做官方安装与配置：Node 使用 runtime/manifest.json 中的官方 MSI 地址与 SHA-256；
 * Unity Hub 通过 winget（存在时）或官方下载页；Unity Editor 通过 Unity Hub 官方无头安装
 * （changeset 来自清单或 Unity 官方 Release API）。不镜像、不绕过 Unity 许可、不安装 AI 客户端本体。
 */
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { detectEngines } from './engines.mjs'

const MODULE_ROOT = path.dirname(fileURLToPath(import.meta.url))
export const REPO_ROOT = path.resolve(MODULE_ROOT, '..')

export const SETUP_ACTION_STATUSES = Object.freeze(['ok', 'installed', 'fixed', 'manual', 'skipped', 'failed'])
export const REQUIRED_SETUP_ACTIONS = Object.freeze(['node', 'unity_hub', 'unity_editor', 'unity_license', 'templates'])
export const REQUIRED_TEMPLATES = Object.freeze([
  { id: 'survivor', dir: 'templates/survivor-slice' },
  { id: 'tower', dir: 'templates/tower-slice' },
  { id: 'grid', dir: 'templates/unity-slice' },
  { id: 'rollball', dir: 'templates/rollball-3d' },
])

const UNITY_RELEASE_API = 'https://services.api.unity.com/unity/editor/release/v1/releases'
export const WINGET_HUB_ARGS = Object.freeze(['install', '--id', 'Unity.UnityHub', '--exact', '--accept-package-agreements', '--accept-source-agreements'])

// ---------- 清单与校验 ----------

export function loadManifest(repoRoot = REPO_ROOT) {
  const file = path.join(repoRoot, 'runtime', 'manifest.json')
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

export function sha256File(file) {
  return createHash('sha256').update(fs.readFileSync(file)).digest('hex')
}

export function verifySha256(file, expected, fsImpl = fs) {
  if (!expected) return false
  try {
    const hash = createHash('sha256').update(fsImpl.readFileSync(file)).digest('hex')
    return hash.toLowerCase() === String(expected).toLowerCase()
  } catch {
    return false
  }
}

// ---------- Node：官方 MSI 下载 → SHA-256 校验 → msiexec ----------

export function nodeBootstrapPlan(manifest, { tempDir = os.tmpdir() } = {}) {
  const node = manifest && manifest.node ? manifest.node : {}
  const match = String(node.download_url || '').match(/node-(v[\d.]+)-x64\.msi/)
  const version = String(node.version || (match ? match[1] : 'node'))
  return {
    version,
    url: node.download_url || '',
    sha256: node.sha256 || '',
    size_bytes: Number(node.size_bytes) || 0,
    msiPath: path.join(tempDir, `node-${version}-x64.msi`),
  }
}

export async function downloadNodeInstaller(plan, { fetchImpl = globalThis.fetch, timeoutMs = 300000, fsImpl = fs } = {}) {
  if (!plan || !plan.url) return { ok: false, error: '缺少 Node 下载地址' }
  if (typeof fetchImpl !== 'function') return { ok: false, error: '当前环境没有可用的下载实现' }
  fsImpl.mkdirSync(path.dirname(plan.msiPath), { recursive: true })
  const controller = typeof AbortController === 'function' ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null
  try {
    const response = await fetchImpl(plan.url, controller ? { signal: controller.signal } : {})
    if (!response || response.ok === false) {
      return { ok: false, error: `下载失败：HTTP ${response ? response.status : '无响应'}` }
    }
    const buf = Buffer.from(await response.arrayBuffer())
    if (!buf.length) return { ok: false, error: '下载失败：文件是空的' }
    fsImpl.writeFileSync(plan.msiPath, buf)
    return { ok: true, bytes: buf.length, file: plan.msiPath }
  } catch (error) {
    return { ok: false, error: `下载失败：${error && error.message ? error.message : String(error)}` }
  } finally {
    if (timer) clearTimeout(timer)
  }
}

export function runNodeInstaller(plan, { spawnSyncImpl = spawnSync, platform = process.platform, dryRun = false } = {}) {
  if (platform !== 'win32') return { ok: false, stage: 'unsupported_platform', ran_installer: false, error: '自动安装只支持 Windows；请到 nodejs.org 手动安装' }
  const args = ['/i', plan.msiPath, '/qb', '/norestart']
  if (dryRun) return { ok: true, stage: 'dry_run', ran_installer: false, dry_run: true, command: 'msiexec', args }
  const result = spawnSyncImpl('msiexec', args, { stdio: 'inherit', windowsHide: false })
  if (result && result.error) return { ok: false, stage: 'install_failed', ran_installer: true, command: 'msiexec', args, error: result.error.message }
  if (!result || result.status !== 0) return { ok: false, stage: 'install_failed', ran_installer: true, command: 'msiexec', args, error: `msiexec 退出码 ${result ? result.status : '未知'}` }
  return { ok: true, stage: 'installed', ran_installer: true, command: 'msiexec', args }
}

/** 完整流程：下载到临时目录 → sha256 校验 → msiexec /i <msi> /qb /norestart。任一步失败立刻停，不会运行来历不明的安装包。 */
export async function bootstrapNode(options = {}) {
  const { manifest, fetchImpl, platform = process.platform, dryRun = false, tempDir = os.tmpdir(), timeoutMs = 300000 } = options
  const spawnSyncImpl = options.spawnSyncImpl || options.spawn || spawnSync
  const fsImpl = options.fsImpl || options.fs || fs
  const plan = nodeBootstrapPlan(manifest, { tempDir })
  if (!plan.sha256) return { ok: false, stage: 'no_manifest', plan, ran_installer: false, text: '清单里缺少 Node 安装包指纹，已停止（不会下载或运行安装包）。' }
  const download = await downloadNodeInstaller(plan, { fetchImpl, timeoutMs, fsImpl })
  if (!download.ok) {
    return { ok: false, stage: 'download_failed', plan, ran_installer: false, error: download.error, text: `下载 Node 安装包没成功：${download.error}。可以稍后重试，或到 nodejs.org 手动安装。` }
  }
  if (!verifySha256(plan.msiPath, plan.sha256, fsImpl)) {
    try { fsImpl.rmSync(plan.msiPath, { force: true }) } catch { /* ignore */ }
    return { ok: false, stage: 'hash_failed', plan, ran_installer: false, error: 'sha256 不匹配', text: '文件指纹对不上，已停止安装（没有运行安装包）。请稍后重试，或到 nodejs.org 手动安装。' }
  }
  const install = runNodeInstaller(plan, { spawnSyncImpl, platform, dryRun })
  if (!install.ok) {
    return { ok: false, stage: install.stage || 'install_failed', plan, ran_installer: install.ran_installer, error: install.error, text: `安装程序没有成功：${install.error || '未知原因'}。可以稍后到 nodejs.org 手动安装。` }
  }
  return {
    ok: true,
    stage: install.stage,
    plan,
    ran_installer: install.ran_installer,
    dry_run: !!dryRun,
    bytes: download.bytes,
    command: install.command,
    args: install.args,
    text: dryRun
      ? `下载与指纹校验通过（${download.bytes} 字节）；演练模式没有真的运行：msiexec ${install.args.join(' ')}`
      : `Node 安装包已下载并校验通过（${download.bytes} 字节），已用 msiexec 静默安装完成。请关掉这个窗口，重新双击 GameHarnessLauncher.cmd。`,
  }
}

// ---------- AI 客户端 MCP 配置（改前备份、幂等合并） ----------

export function expandHome(p, home) {
  return String(p || '').replace(/^~(?=$|[\\/])/, home)
}

export function clientTargets({ home = os.homedir(), env = process.env, manifest = loadManifest(), fsImpl = fs } = {}) {
  const appData = env.APPDATA || path.join(home, 'AppData', 'Roaming')
  const expand = p => path.normalize(expandHome(p, home).replace('%APPDATA%', appData))
  return (manifest.mcp.clients || []).map(c => ({
    id: c.id,
    name: c.name,
    kind: c.kind,
    config: c.config ? expand(c.config) : null,
    detect: expand(c.detect),
    plugin_command: c.plugin_command || null,
  }))
}

export function mcpEntry(repoRoot, manifest, workspace) {
  const entry = manifest.mcp.entry
  const args = entry.args.map((item, index) => (index === 0 ? path.join(repoRoot, ...String(item).split('/')) : item))
  if (workspace) args.push('--workspace', workspace)
  return { command: entry.command, args }
}

function stampOf(value) {
  return new Date(value === undefined ? Date.now() : value).toISOString().replace(/[:.]/g, '-')
}

function fileExists(target, fsImpl = fs) {
  try {
    if (typeof fsImpl.lstatSync === 'function') { fsImpl.lstatSync(target); return true }
    return fsImpl.existsSync(target)
  } catch {
    return false
  }
}

/** 在 PATH 与常见目录中查找可执行文件（不启动子进程）。 */
export function findOnPath(names, { env = process.env, fsImpl = fs, platform = process.platform, home = os.homedir() } = {}) {
  const list = Array.isArray(names) ? names : [names]
  const raw = env.PATH || env.Path || env.path || ''
  const dirs = String(raw).split(path.delimiter).map(item => item.trim().replace(/^"|"$/g, '')).filter(Boolean)
  if (platform === 'win32') {
    const localAppData = env.LOCALAPPDATA || path.join(home, 'AppData', 'Local')
    dirs.push(path.join(localAppData, 'Microsoft', 'WindowsApps'))
  }
  const seen = new Set()
  for (const dir of dirs) {
    const key = path.resolve(dir).toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    for (const name of list) {
      const candidate = path.join(dir, name)
      if (fileExists(candidate, fsImpl)) return candidate
    }
  }
  return ''
}

export function isClientInstalled(target, { home, env, platform, fsImpl }) {
  if (fileExists(target.detect, fsImpl)) return true
  if (target.config && fileExists(target.config, fsImpl)) return true
  if (target.id === 'claude_code') {
    const names = platform === 'win32' ? ['claude.exe', 'claude.cmd', 'claude'] : ['claude']
    if (findOnPath(names, { env, fsImpl, platform, home })) return true
  }
  return false
}

/** 把 game-harness 写进某个 JSON 配置的 mcpServers；已有文件先备份；其它内容原样保留。 */
export function writeMcpServerConfig(file, serverName, entry, options = {}) {
  const fsImpl = options.fsImpl || fs
  const exists = fileExists(file, fsImpl)
  let data = {}
  if (exists) {
    const raw = fsImpl.readFileSync(file, 'utf8')
    try {
      data = raw.trim() ? JSON.parse(raw) : {}
    } catch {
      throw new Error(`配置文件不是合法 JSON，已跳过（没改它）：${file}`)
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error(`配置文件格式看不懂，已跳过（没改它）：${file}`)
    }
  }
  const servers = data.mcpServers && typeof data.mcpServers === 'object' && !Array.isArray(data.mcpServers) ? data.mcpServers : {}
  if (JSON.stringify(servers[serverName]) === JSON.stringify(entry)) {
    return { status: 'unchanged', file, backup: null }
  }
  let backup = null
  if (exists) {
    backup = `${file}.bak-${stampOf(options.now)}`
    fsImpl.copyFileSync(file, backup)
  }
  data.mcpServers = { ...servers, [serverName]: entry }
  fsImpl.mkdirSync(path.dirname(file), { recursive: true })
  fsImpl.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
  return { status: exists ? 'updated' : 'created', file, backup }
}

export function inspectMcpConfig(file, serverName, entry, fsImpl = fs) {
  if (!fileExists(file, fsImpl)) return { status: 'missing' }
  let data
  try {
    const raw = fsImpl.readFileSync(file, 'utf8')
    data = raw.trim() ? JSON.parse(raw) : {}
  } catch {
    return { status: 'invalid', message: '配置文件不是合法 JSON' }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { status: 'invalid', message: '配置文件格式看不懂' }
  }
  const servers = data.mcpServers && typeof data.mcpServers === 'object' && !Array.isArray(data.mcpServers) ? data.mcpServers : {}
  return JSON.stringify(servers[serverName]) === JSON.stringify(entry) ? { status: 'current' } : { status: 'needs_write' }
}

/** 对检测到的 AI 工具逐个写入接入配置；没装的客户端跳过。调用方确认交互后传 yes: true（向导逐步确认，不走 setup 的确认问句）。 */
export function applyMcpConfigs({ repoRoot = REPO_ROOT, workspace = null, home = os.homedir(), env = process.env, manifest = loadManifest(repoRoot), now, platform = process.platform, fsImpl = fs, yes = false } = {}) {
  void yes
  const targets = clientTargets({ home, env, manifest, fsImpl })
  const entry = mcpEntry(repoRoot, manifest, workspace)
  const results = []
  for (const target of targets) {
    const present = isClientInstalled(target, { home, env, platform, fsImpl })
    if (!present) {
      results.push({ id: target.id, name: target.name, status: 'skipped', message: '没检测到（装好后重跑就行）' })
      continue
    }
    if (target.kind === 'mcp_json') {
      try {
        const written = writeMcpServerConfig(target.config, manifest.mcp.server_name, entry, { now, fsImpl })
        const message = written.status === 'unchanged'
          ? '已是最新，没动它'
          : written.status === 'created' ? '写好了（新建配置）' : '写好了（改前已备份）'
        results.push({ id: target.id, name: target.name, ...written, message })
      } catch (error) {
        results.push({ id: target.id, name: target.name, status: 'error', message: error && error.message ? error.message : String(error) })
      }
    } else {
      const cmd = (target.plugin_command || []).map(item => (item === '<repo>' ? repoRoot : item))
      results.push({
        id: target.id, name: target.name, status: 'plugin', command: cmd,
        message: '用官方插件命令接入（本仓库自带插件）：' + cmd.join(' '),
      })
    }
  }
  return results
}

/** DSH：先用 DSH 官方插件命令把本仓库接进去（会先备份它 profile 里的配置文件）。向导已逐步确认，传 yes: true。 */
export function installDshPlugin({ repoRoot = REPO_ROOT, home = os.homedir(), manifest = loadManifest(repoRoot), spawnSyncImpl = spawnSync, now, yes = false } = {}) {
  void yes
  const backups = []
  const stamp = stampOf(now)
  for (const profile of ['web', 'desktop']) {
    for (const name of ['cordis.yml', 'cordis.patch.yml']) {
      const file = path.join(home, '.dsh', 'profiles', profile, name)
      if (fs.existsSync(file)) {
        const backup = `${file}.bak-${stamp}`
        fs.copyFileSync(file, backup)
        backups.push(backup)
      }
    }
  }
  const client = (manifest.mcp.clients || []).find(c => c.id === 'dsh')
  const raw = client && client.plugin_command ? client.plugin_command : ['npx', '-y', '@deepseek-ai/dsh', 'plugin', '--profile', 'web', 'add', '<repo>']
  const cmd = raw.map(item => (item === '<repo>' ? repoRoot : item))
  const res = spawnSyncImpl(cmd[0], cmd.slice(1), { encoding: 'utf8', shell: process.platform === 'win32', timeout: 180000 })
  const output = `${res.stdout || ''}${res.stderr || ''}`.trim()
  return { ok: res.status === 0, status: res.status, backups, output, command: cmd }
}

// ---------- 机器检测 ----------

function defaultLicenseFile(platform = process.platform, env = process.env, home = os.homedir()) {
  if (platform === 'win32') {
    const programData = env.ProgramData || env.PROGRAMDATA || 'C:\\ProgramData'
    return path.join(programData, 'Unity', 'Unity_lic.ulf')
  }
  if (platform === 'darwin') return path.join(home, 'Library', 'Application Support', 'Unity', 'Unity_lic.ulf')
  return path.join(home, '.local', 'share', 'unity3d', 'Unity', 'Unity_lic.ulf')
}

function defaultRegistryQuery() {
  if (process.platform !== 'win32') return ''
  const keys = [
    'HKLM\\SOFTWARE\\Unity Technologies\\Unity Hub',
    'HKCU\\Software\\Unity Technologies\\Unity Hub',
    'HKLM\\SOFTWARE\\WOW6432Node\\Unity Technologies\\Unity Hub',
  ]
  for (const key of keys) {
    const res = spawnSync('reg', ['query', key, '/v', 'InstallLocation'], { encoding: 'utf8', windowsHide: true })
    if (!res || res.status !== 0) continue
    const match = `${res.stdout || ''}`.match(/REG_SZ\s+(.+)$/m)
    if (match) return match[1].trim()
  }
  return ''
}

function detectHub({ detection, env, platform, home, fsImpl, registryQuery }) {
  let hubPath = (detection.unity && detection.unity.hub) || ''
  let source = hubPath ? 'common' : ''
  if (!hubPath) {
    const names = platform === 'win32' ? ['unityhub.exe', 'Unity Hub.exe'] : ['unityhub', 'Unity Hub']
    const found = findOnPath(names, { env, fsImpl, platform, home })
    if (found) { hubPath = found; source = 'where' }
  }
  if (!hubPath && platform === 'win32') {
    let value = ''
    try {
      const query = typeof registryQuery === 'function' ? registryQuery : defaultRegistryQuery
      value = query({ env, fsImpl, platform })
    } catch { value = '' }
    if (value) {
      let candidate = String(value).trim().replace(/^"|"$/g, '')
      if (!/\.exe$/i.test(candidate)) candidate = path.join(candidate, 'Unity Hub.exe')
      if (fileExists(candidate, fsImpl)) { hubPath = candidate; source = 'registry' }
    }
  }
  return { path: hubPath, source: source || null }
}

export function detectMachine(options = {}) {
  const repoRoot = path.resolve(options.repoRoot || REPO_ROOT)
  const manifest = options.manifest || loadManifest(repoRoot)
  const env = options.env ?? process.env
  const platform = options.platform ?? process.platform
  const home = options.home ?? os.homedir()
  const fsImpl = options.fsImpl || options.fs || fs
  const nodeVersion = options.nodeVersion || process.version
  const nodeMajor = Number(String(nodeVersion).replace(/^v/, '').split('.')[0])
  const minMajor = Number(manifest.node?.min_major ?? manifest.harness?.min_node ?? 22)
  const node = {
    ok: nodeMajor >= minMajor,
    version: String(nodeVersion),
    min_major: minMajor,
    path: options.nodePath || process.execPath,
  }

  const engineOptions = { platform, env, home }
  if (options.hubPaths !== undefined) engineOptions.hubPaths = options.hubPaths
  if (options.editorRoots !== undefined) engineOptions.editorRoots = options.editorRoots
  if (options.programRoots !== undefined) engineOptions.programRoots = options.programRoots
  if (options.projectEditorPath !== undefined) engineOptions.projectEditorPath = options.projectEditorPath
  const detection = typeof options.detectEnginesImpl === 'function'
    ? options.detectEnginesImpl(engineOptions)
    : detectEngines(engineOptions)

  const hub = detectHub({ detection, env, platform, home, fsImpl, registryQuery: options.registryQuery })
  let wingetPath = ''
  if (options.wingetPath !== undefined) wingetPath = options.wingetPath || ''
  else {
    const names = platform === 'win32' ? ['winget.exe', 'winget.cmd', 'winget'] : ['winget']
    wingetPath = findOnPath(names, { env, fsImpl, platform, home })
  }
  const unityHub = {
    ok: !!hub.path,
    path: hub.path || null,
    source: hub.source,
    winget_available: !!wingetPath,
    winget_path: wingetPath || null,
  }

  const editors = ((detection.unity && detection.unity.editors) || []).map(item => ({
    version: item.version,
    path: item.path,
    source: item.source || null,
  }))
  const recommended = manifest.unity?.recommended || ''
  const matched = editors.find(item => item.version === recommended) || null
  const selected = (detection.unity && detection.unity.selected) || editors[0] || null
  const unityEditor = {
    ok: !!matched,
    recommended,
    installed_recommended: !!matched,
    version: matched ? matched.version : (selected ? selected.version : null),
    path: matched ? matched.path : (selected ? selected.path : null),
    editors,
  }

  const licenseFile = options.licenseFile || defaultLicenseFile(platform, env, home)
  const licenseOk = options.licenseFound !== undefined ? !!options.licenseFound : fileExists(licenseFile, fsImpl)
  const unityLicense = { ok: licenseOk, file: licenseFile }

  const targets = clientTargets({ home, env, manifest, fsImpl })
  const aiClients = targets.map(target => ({
    id: target.id,
    name: target.name,
    kind: target.kind,
    installed: isClientInstalled(target, { home, env, platform, fsImpl }),
    config: target.config,
    detect_path: target.detect,
  }))

  const templateItems = REQUIRED_TEMPLATES.map(item => ({
    id: item.id,
    dir: item.dir,
    exists: fileExists(path.join(repoRoot, ...item.dir.split('/')), fsImpl),
  }))
  const missingTemplates = templateItems.filter(item => !item.exists).map(item => item.id)
  const templates = {
    ok: missingTemplates.length === 0,
    count: templateItems.filter(item => item.exists).length,
    expected: templateItems.length,
    items: templateItems,
    missing: missingTemplates,
  }

  return {
    node,
    unity_hub: unityHub,
    unity_editor: unityEditor,
    unity_license: unityLicense,
    ai_clients: aiClients,
    templates,
  }
}

/** 启动器 status/wizard 兼容的检测视图；内部复用 detectMachine，不保留第二套检测逻辑。 */
export function checkEnvironment({ manifest, repoRoot = REPO_ROOT, ...options } = {}) {
  const m = manifest || loadManifest(repoRoot)
  const machine = detectMachine({ ...options, manifest: m, repoRoot })
  const editors = machine.unity_editor.editors
  const matched = machine.unity_editor.ok ? { version: machine.unity_editor.version, path: machine.unity_editor.path } : null
  const selected = editors[0] || null
  const picked = matched || selected || null
  return {
    node: { ok: machine.node.ok, version: machine.node.version, min: machine.node.min_major },
    unity: {
      ok: !!picked,
      hub: machine.unity_hub.path,
      editors,
      recommended: m.unity.recommended,
      picked,
      recommended_installed: !!matched,
    },
    license: { file: machine.unity_license.file, found: machine.unity_license.ok },
  }
}

// ---------- Unity changeset 与命令 ----------

export async function queryUnityChangeset(version, { fetchImpl = globalThis.fetch, timeoutMs = 15000 } = {}) {
  if (!version) return { changeset: '', error: '缺少 Unity 版本号' }
  if (typeof fetchImpl !== 'function') return { changeset: '', error: '当前环境没有可用的 fetch' }
  const url = `${UNITY_RELEASE_API}?version=${encodeURIComponent(version)}&limit=20`
  const controller = typeof AbortController === 'function' ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null
  try {
    const response = await fetchImpl(url, controller ? { signal: controller.signal } : {})
    if (!response || response.ok === false) {
      return { changeset: '', error: `Unity Release API 请求失败：HTTP ${response ? response.status : '无响应'}` }
    }
    let data
    if (typeof response.json === 'function') data = await response.json()
    else if (typeof response.text === 'function') data = JSON.parse(await response.text())
    else return { changeset: '', error: 'Unity Release API 返回格式不可读' }
    const results = Array.isArray(data)
      ? data
      : (Array.isArray(data && data.results) ? data.results : (Array.isArray(data && data.releases) ? data.releases : []))
    const hit = results.find(item => item && String(item.version || '') === String(version))
    const changeset = hit && (hit.shortRevision || hit.changeset || hit.revision)
    if (!changeset || !/^[0-9a-zA-Z]+$/.test(String(changeset))) {
      return { changeset: '', error: `Unity Release API 中没有找到 ${version} 的 changeset` }
    }
    return { changeset: String(changeset), source: 'api', api_url: url }
  } catch (error) {
    return { changeset: '', error: `Unity Release API 查询失败：${error && error.message ? error.message : String(error)}` }
  } finally {
    if (timer) clearTimeout(timer)
  }
}

export async function resolveUnityChangeset({ manifest, version, fetchImpl, timeoutMs } = {}) {
  const configured = manifest && manifest.unity ? manifest.unity.changeset : ''
  if (typeof configured === 'string' && configured.trim() && /^[0-9a-zA-Z]+$/.test(configured.trim())) {
    return { changeset: configured.trim(), source: 'manifest' }
  }
  return queryUnityChangeset(version, { fetchImpl, timeoutMs })
}

export function unityHubInstallArgs(version, changeset) {
  return ['--', '--headless', 'install', '--version', String(version), '--changeset', String(changeset)]
}

// ---------- 检测 → 计划 → 执行 ----------

function makeAction(id, status, detail, manualHint, extra = null) {
  if (!SETUP_ACTION_STATUSES.includes(status)) throw new Error(`非法 setup action 状态：${status}`)
  const action = { id, status, detail: String(detail) }
  if (manualHint) action.manual_hint = String(manualHint)
  if (extra && extra.planned === true) action.planned = true
  return action
}

function summarizeSpawnFailure(result) {
  if (!result) return '没有返回结果'
  if (result.error) return result.error.message || String(result.error)
  const output = `${result.stdout || ''}${result.stderr || ''}`.trim()
  if (output) return output.slice(0, 400)
  return `退出码 ${result.status}`
}

/**
 * 执行 setup。选项：
 * { check, dryRun, yes, workspace, repoRoot, manifest, env, fsImpl/fs, spawn/spawnSyncImpl, fetchImpl/fetch,
 *   platform, home, nodeVersion, tempDir, licenseFile, hubPaths, editorRoots, programRoots,
 *   registryQuery, wingetPath, detectEnginesImpl, fetchTimeoutMs, now }
 * 返回 { ok, machine, actions }，不打印、不直接退出。
 */
export async function runSetup(options = {}) {
  const repoRoot = path.resolve(options.repoRoot || REPO_ROOT)
  const manifest = options.manifest || loadManifest(repoRoot)
  const mode = options.check ? 'check' : (options.dryRun ? 'dry_run' : 'fix')
  const env = options.env ?? process.env
  const platform = options.platform ?? process.platform
  const home = options.home ?? os.homedir()
  const fsImpl = options.fsImpl || options.fs || fs
  const spawnImpl = options.spawn || options.spawnSyncImpl || spawnSync
  const fetchImpl = options.fetchImpl || options.fetch || globalThis.fetch
  const tempDir = options.tempDir || os.tmpdir()
  const workspace = options.workspace ? path.resolve(options.workspace) : null
  const detectOptions = { ...options, repoRoot, manifest, env, platform, home, fsImpl }
  const machine = detectMachine(detectOptions)
  const actions = []

  // 1) Node ≥ 22
  const node = machine.node
  if (node.ok) {
    actions.push(makeAction('node', 'ok', `Node ${node.version}（要求 ≥ ${node.min_major}）`))
  } else {
    const plan = nodeBootstrapPlan(manifest, { tempDir })
    const planText = `下载 ${plan.url || '（清单缺少 download_url）'}（sha256 ${plan.sha256 || '（清单缺少 sha256）'}）并执行 msiexec /i "${plan.msiPath}" /qb /norestart`
    if (mode === 'check') {
      actions.push(makeAction('node', 'skipped', `当前 Node ${node.version} 低于要求 ≥ ${node.min_major}；运行 game-harness setup --fix 将${planText}`))
    } else if (mode === 'dry_run') {
      actions.push(makeAction('node', 'skipped', `演练：将${planText}（未下载、未执行）`, null, { planned: true }))
    } else if (!plan.url || !plan.sha256) {
      actions.push(makeAction('node', 'failed', '清单里缺少 Node 安装包地址或 sha256，已停止（不会下载或运行安装包）', `检查 runtime/manifest.json 的 node 段，或打开 ${manifest.node?.download_url || 'https://nodejs.org/zh-cn/download'} 手动安装 Node.js ≥ ${node.min_major}`))
    } else {
      const res = await bootstrapNode({ manifest, fetchImpl, spawnSyncImpl: spawnImpl, platform, dryRun: false, tempDir, fsImpl })
      if (res.ok) {
        actions.push(makeAction('node', 'installed', `已下载并校验 Node 安装包（sha256 匹配，${res.bytes} 字节），已调用 msiexec 安装；请重新打开终端后生效`))
      } else {
        const detail = res.stage === 'hash_failed'
          ? `Node 安装包 sha256 校验不符（期望 ${plan.sha256}），已删除临时文件并终止，未调用安装器`
          : `Node 安装失败：${res.text || res.error || res.stage || '未知原因'}`
        actions.push(makeAction('node', 'failed', detail, `打开 ${manifest.node?.download_url || 'https://nodejs.org/zh-cn/download'} 手动安装 Node.js ≥ ${node.min_major}`))
      }
    }
  }

  // 2) Unity Hub
  let hubPath = machine.unity_hub.path
  if (hubPath) {
    actions.push(makeAction('unity_hub', 'ok', `Unity Hub：${hubPath}${machine.unity_hub.source ? `（${machine.unity_hub.source}）` : ''}`))
  } else if (machine.unity_hub.winget_available) {
    const wingetText = 'winget install --id Unity.UnityHub --exact --accept-package-agreements --accept-source-agreements'
    if (mode === 'check') {
      actions.push(makeAction('unity_hub', 'skipped', `未检测到 Unity Hub；运行 game-harness setup --fix 将执行：${wingetText}`))
    } else if (mode === 'dry_run') {
      actions.push(makeAction('unity_hub', 'skipped', `演练：将执行：${wingetText}（未执行）`, null, { planned: true }))
    } else {
      const res = spawnImpl('winget', [...WINGET_HUB_ARGS], { encoding: 'utf8', timeout: 15 * 60 * 1000 })
      if (res && !res.error && res.status === 0) {
        actions.push(makeAction('unity_hub', 'installed', '已通过 winget 安装 Unity Hub；重新运行 game-harness setup --check 确认'))
        try {
          const fresh = detectMachine(detectOptions)
          if (fresh.unity_hub.path) hubPath = fresh.unity_hub.path
        } catch { /* 重新检测失败不覆盖安装结果 */ }
      } else {
        actions.push(makeAction('unity_hub', 'failed', `winget 安装 Unity Hub 失败：${summarizeSpawnFailure(res)}`, `打开 ${manifest.unity?.hub_download_url || 'https://unity.com/download'} 手动下载并安装 Unity Hub，安装后重新运行 game-harness setup`))
      }
    }
  } else {
    actions.push(makeAction(
      'unity_hub',
      'manual',
      '未检测到 Unity Hub，且未找到 winget（无法自动安装）',
      `打开 ${manifest.unity?.hub_download_url || 'https://unity.com/download'} 下载官方 Unity Hub；安装后重新运行 game-harness setup`,
    ))
  }

  // 3) Unity Editor 6000.7.1f1
  const editor = machine.unity_editor
  if (editor.ok) {
    actions.push(makeAction('unity_editor', 'ok', `Unity ${editor.recommended}：${editor.path}`))
  } else if (!hubPath) {
    actions.push(makeAction(
      'unity_editor',
      'manual',
      `未检测到 Unity ${editor.recommended}${editor.version ? `（当前找到 ${editor.version}）` : ''}，且没有可用的 Unity Hub`,
      `打开 Unity Hub（${manifest.unity?.hub_download_url || 'https://unity.com/download'}），登录 Unity 账号后在 Installs → Install Editor 安装 ${editor.recommended}`,
    ))
  } else if (mode === 'check') {
    actions.push(makeAction('unity_editor', 'skipped', `未检测到 Unity ${editor.recommended}；已找到 Unity Hub，运行 game-harness setup --fix 将通过 Hub 无头安装`))
  } else {
    const cs = await resolveUnityChangeset({ manifest, version: editor.recommended, fetchImpl, timeoutMs: options.fetchTimeoutMs })
    if (!cs.changeset) {
      actions.push(makeAction(
        'unity_editor',
        'manual',
        `无法获取 Unity ${editor.recommended} 的 changeset：${cs.error || '清单未提供且 Release API 查询失败'}`,
        `打开 Unity Hub 登录 Unity 账号，在 Installs → Install Editor 手动安装 Unity ${editor.recommended}`,
      ))
    } else {
      const args = unityHubInstallArgs(editor.recommended, cs.changeset)
      const cmdText = `"${hubPath}" ${args.join(' ')}`
      if (mode === 'dry_run') {
        actions.push(makeAction('unity_editor', 'skipped', `演练：将执行：${cmdText}（未执行）`, null, { planned: true }))
      } else {
        const res = spawnImpl(hubPath, args, { encoding: 'utf8', timeout: 60 * 60 * 1000 })
        if (res && !res.error && res.status === 0) {
          actions.push(makeAction('unity_editor', 'installed', `已通过 Unity Hub 无头安装 Unity ${editor.recommended}（changeset ${cs.changeset}）`))
        } else {
          actions.push(makeAction(
            'unity_editor',
            'failed',
            `Unity Hub 无头安装 Unity ${editor.recommended} 失败：${summarizeSpawnFailure(res)}`,
            `打开 Unity Hub 登录 Unity 账号，在 Installs → Install Editor 手动安装 Unity ${editor.recommended}`,
          ))
        }
      }
    }
  }

  // 4) Unity 许可：只检测与提示
  if (machine.unity_license.ok) {
    actions.push(makeAction('unity_license', 'ok', `检测到许可证文件：${machine.unity_license.file}`))
  } else {
    actions.push(makeAction(
      'unity_license',
      'manual',
      `未检测到许可证文件（${machine.unity_license.file}）`,
      '打开 Unity Hub 登录 Unity 账号，在 许可/Licenses 页激活免费的 Personal 许可；首次打开 Unity 时也会提示登录。',
    ))
  }

  // 5) AI 客户端接入：复用现有 MCP 配置写入；不安装客户端本体；DSH 只给官方插件提示
  const targets = clientTargets({ home, env, manifest, fsImpl })
  const entry = mcpEntry(repoRoot, manifest, workspace)
  let fixResults = null
  if (mode === 'fix' && machine.ai_clients.some(client => client.installed && client.kind === 'mcp_json')) {
    fixResults = new Map(applyMcpConfigs({ repoRoot, workspace, home, env, manifest, now: options.now, platform, fsImpl }).map(item => [item.id, item]))
  }
  for (const client of machine.ai_clients) {
    const actionId = `ai_${client.id}`
    const target = targets.find(item => item.id === client.id)
    if (!client.installed) {
      actions.push(makeAction(actionId, 'skipped', `未检测到 ${client.name}（不会自动安装）`))
      continue
    }
    if (client.kind === 'dsh_plugin') {
      const cmd = (target && target.plugin_command ? target.plugin_command : ['npx', '-y', '@deepseek-ai/dsh', 'plugin', '--profile', 'web', 'add', '<repo>'])
        .map(item => (item === '<repo>' ? repoRoot : item))
      actions.push(makeAction(actionId, 'manual', `检测到 ${client.name}；按官方插件命令接入`, `运行：${cmd.join(' ')}`))
      continue
    }
    const configFile = target.config
    const inspected = inspectMcpConfig(configFile, manifest.mcp.server_name, entry, fsImpl)
    if (mode === 'fix') {
      const result = fixResults ? fixResults.get(client.id) : null
      if (!result) {
        actions.push(makeAction(actionId, 'failed', `没有生成 ${client.name} 的配置写入结果`, `检查 ${configFile} 后重新运行 game-harness setup`))
      } else if (result.status === 'unchanged') {
        actions.push(makeAction(actionId, 'ok', `MCP 配置已是最新：${configFile}`))
      } else if (result.status === 'created' || result.status === 'updated') {
        actions.push(makeAction(actionId, 'fixed', `已写入 MCP 配置：${configFile}${result.backup ? `（改前备份：${result.backup}）` : '（新建配置）'}`))
      } else {
        actions.push(makeAction(actionId, 'failed', `写入 MCP 配置失败：${result.message || result.status}`, `检查并修正 ${configFile} 后重新运行 game-harness setup`))
      }
    } else if (inspected.status === 'current') {
      actions.push(makeAction(actionId, 'ok', `MCP 配置已是最新：${configFile}`))
    } else if (inspected.status === 'invalid') {
      actions.push(makeAction(actionId, 'failed', `${configFile} ${inspected.message}`, `修正或删除无效 JSON 后重新运行 game-harness setup`))
    } else if (mode === 'check') {
      actions.push(makeAction(actionId, 'skipped', `已检测到 ${client.name}；MCP 配置需要写入（--fix 会先备份再写入 ${configFile}）`))
    } else {
      actions.push(makeAction(actionId, 'skipped', `演练：将写入 MCP 配置 ${configFile}（改前备份；已一致则不重写）`, null, { planned: true }))
    }
  }

  // 6) 模板：只报告缺失，不自动下载
  if (machine.templates.ok) {
    actions.push(makeAction('templates', 'ok', `4 个模板齐全：${REQUIRED_TEMPLATES.map(item => item.id).join('、')}`))
  } else {
    actions.push(makeAction(
      'templates',
      'manual',
      `缺少模板：${machine.templates.missing.join('、')}（不会自动下载）`,
      `重新获取完整仓库并确认 templates/ 下 4 个模板目录存在：${REQUIRED_TEMPLATES.map(item => item.dir).join('、')}`,
    ))
  }

  const report = { ok: false, machine, actions }
  report.ok = setupExitCode(report) === 0
  return report
}

export function setupExitCode(report) {
  const actions = report && Array.isArray(report.actions) ? report.actions : []
  if (actions.some(action => action.status === 'failed')) return 1
  if (actions.some(action => action.status === 'manual')) return 2
  if (actions.some(action => REQUIRED_SETUP_ACTIONS.includes(action.id) && !['ok', 'installed', 'fixed'].includes(action.status))) return 2
  return 0
}

/** 把 dry-run 报告里的计划动作转成确认清单（每项一行：命令或 MCP 配置文件路径）。 */
export function setupChangeLines(report) {
  const lines = []
  for (const action of (report && Array.isArray(report.actions) ? report.actions : [])) {
    if (action.planned !== true) continue
    let text = String(action.detail || '')
      .replace(/^演练：将/, '')
      .replace(/（未下载、未执行）$/, '')
      .replace(/（未执行）$/, '')
      .replace(/^执行：/, '')
    if (String(action.id || '').startsWith('ai_')) {
      text = text.replace(/^写入 MCP 配置 /, 'MCP 配置：').replace(/（改前备份；已一致则不重写）$/, '')
    }
    lines.push(text)
  }
  return lines
}

/**
 * 带确认语义的 setup 执行入口：
 * - --check / --dry-run / --yes：直接执行（或只检测/演练），不询问；
 * - 默认 --fix 且无 --yes：先做 dry-run 计划；TTY 下打印变更清单并询问一次 `确认执行以上 N 项变更？[y/N]`（默认 N）；
 *   非 TTY 不做任何变更并返回退出码 2；取消/非 TTY 返回的 report 带 `confirmation_required: true` 与 `message`，可安全 JSON 序列化。
 * 依赖可注入：isTTY / ask / onPlan，便于单测。
 */
export async function runSetupWithConfirmation(options = {}) {
  const check = options.check === true
  const dryRun = options.dryRun === true
  const yes = options.yes === true
  if (check || dryRun || yes) {
    const report = await runSetup(options)
    return { report, exitCode: setupExitCode(report), confirmed: yes && !check && !dryRun, changes: [] }
  }
  const plan = await runSetup({ ...options, check: false, dryRun: true, yes: false })
  const changes = setupChangeLines(plan)
  const isTTY = options.isTTY !== undefined ? !!options.isTTY : !!((options.input || process.stdin) && (options.input || process.stdin).isTTY)
  if (!isTTY) {
    const message = '非交互环境需要 --yes'
    const report = { ...plan, ok: false, confirmation_required: true, message }
    return { report, exitCode: 2, blocked: 'non_tty', changes, message }
  }
  if (!changes.length) {
    const report = await runSetup(options)
    return { report, exitCode: setupExitCode(report), confirmed: true, changes: [] }
  }
  if (typeof options.onPlan === 'function') options.onPlan(changes)
  const question = `确认执行以上 ${changes.length} 项变更？[y/N]`
  let raw = ''
  if (typeof options.ask === 'function') raw = await options.ask(question)
  const answer = String(raw ?? '').trim().toLowerCase()
  if (answer === 'y' || answer === 'yes') {
    const report = await runSetup({ ...options, yes: true })
    return { report, exitCode: setupExitCode(report), confirmed: true, changes }
  }
  const message = '已取消，未做任何变更。加 --yes 可跳过确认。'
  const report = { ...plan, ok: false, confirmation_required: true, cancelled: true, message }
  return { report, exitCode: 2, cancelled: true, changes, message }
}

const ACTION_LABELS = {
  node: 'Node.js',
  unity_hub: 'Unity Hub',
  unity_editor: 'Unity Editor',
  unity_license: 'Unity 许可',
  ai_claude_code: 'AI 客户端 · Claude Code',
  ai_claude_desktop: 'AI 客户端 · Claude Desktop',
  ai_cursor: 'AI 客户端 · Cursor',
  ai_dsh: 'AI 客户端 · DeepSeek Harness',
  templates: '模板',
}

const STATUS_LABELS = {
  ok: '正常',
  installed: '已安装',
  fixed: '已修复',
  manual: '需手动',
  skipped: '跳过',
  failed: '失败',
}

function actionLabel(id) {
  return ACTION_LABELS[id] || id
}

function escapeCell(text) {
  return String(text || '').replace(/\r?\n/g, ' ').replace(/\|/g, '\\|')
}

export function formatSetupReport(report) {
  const actions = report.actions || []
  const lines = []
  lines.push('组件 | 状态 | 版本/路径/说明')
  lines.push('--- | --- | ---')
  for (const action of actions) {
    const label = action.planned ? '计划' : (STATUS_LABELS[action.status] || action.status)
    lines.push(`${actionLabel(action.id)} | ${label}（${action.status}） | ${escapeCell(action.detail)}`)
  }
  const manual = actions.filter(action => action.status === 'manual')
  lines.push('')
  lines.push('还需你手动')
  if (!manual.length) {
    lines.push('- 无')
  } else {
    for (const action of manual) {
      lines.push(`- ${actionLabel(action.id)}：${action.manual_hint || action.detail}`)
    }
  }
  lines.push('')
  lines.push('下一步')
  if (manual.length) lines.push('- 完成上面的手动步骤后重新运行 game-harness setup --check')
  lines.push('- 运行 game-harness init --name "我的游戏" --genre survivor 初始化项目（详见 docs/getting-started.md）')
  lines.push('- 运行 game-harness doctor 检查当前工作区')
  return lines.join('\n')
}
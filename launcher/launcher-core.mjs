#!/usr/bin/env node
/**
 * Game Harness 一键启动器 v1（引导 + 管理；Windows 优先；零第三方依赖）。
 *
 * 双击 `launcher/GameHarnessLauncher.cmd` 会走到这里（找不到 Node 时 .cmd 自己会下载官方安装包装好再回来）。
 * 流程：检测 Node → 检测 Unity Hub / 编辑器（只引导官方安装，不镜像、不静默装）→ 提示登录激活许可
 *      → 把 AI 工具接入写好（Claude Code / Claude Desktop / Cursor 改 mcpServers 前先备份；DSH 用官方插件命令）
 *      → 选择起手模板（默认 survivor）→ 打开 studio。
 *
 * 命令：
 *   node launcher/launcher-core.mjs [wizard] [--workspace <dir>] [--template survivor|grid] [--home <dir>]
 *                                   [--yes] [--no-open] [--dsh-plugin]
 *   node launcher/launcher-core.mjs status [--json] [--home <dir>]
 *   node launcher/launcher-core.mjs fix [--workspace <dir>] [--home <dir>]      （= game-harness doctor --fix）
 *   node launcher/launcher-core.mjs update [--repo <dir>]                       （= git pull --ff-only）
 *   node launcher/launcher-core.mjs help
 */
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { createHash } from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { createInterface } from 'node:readline/promises'
import { fileURLToPath } from 'node:url'
import { initProject, readProject } from '../lib/harness.mjs'
import { scaffoldUnityProject } from '../lib/scaffold.mjs'
import { detectEngines } from '../lib/engines.mjs'
import { startStudio } from '../lib/studio.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
export const REPO_ROOT = path.resolve(HERE, '..')

// ---------- 清单与校验 ----------

export function loadManifest(repoRoot = REPO_ROOT) {
  const file = path.join(repoRoot, 'runtime', 'manifest.json')
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}

export function sha256File(file) {
  return createHash('sha256').update(fs.readFileSync(file)).digest('hex')
}

export function verifySha256(file, expected) {
  if (!expected) return false
  try { return sha256File(file).toLowerCase() === String(expected).toLowerCase() } catch { return false }
}

// ---------- 没有 Node 时：下载 → 校验指纹 → 调 msiexec（抽成可注入函数，单测可 mock，不真的装到开发机） ----------

export function nodeBootstrapPlan(manifest, { tempDir = os.tmpdir() } = {}) {
  const node = manifest && manifest.node ? manifest.node : {}
  const version = String(node.version || String(node.download_url || '').match(/node-v([\d.]+)-x64\.msi/)?.[1] || 'node')
  return {
    version,
    url: node.download_url || '',
    sha256: node.sha256 || '',
    size_bytes: Number(node.size_bytes) || 0,
    msiPath: path.join(tempDir, `node-${version}-x64.msi`),
  }
}

export async function downloadNodeInstaller(plan, { fetchImpl = globalThis.fetch, timeoutMs = 300000 } = {}) {
  if (!plan || !plan.url) return { ok: false, error: '缺少 Node 下载地址' }
  if (typeof fetchImpl !== 'function') return { ok: false, error: '当前环境没有可用的下载实现' }
  fs.mkdirSync(path.dirname(plan.msiPath), { recursive: true })
  const controller = typeof AbortController === 'function' ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null
  try {
    const response = await fetchImpl(plan.url, controller ? { signal: controller.signal } : {})
    if (!response || response.ok === false) {
      return { ok: false, error: `下载失败：HTTP ${response ? response.status : '无响应'}` }
    }
    const buf = Buffer.from(await response.arrayBuffer())
    if (!buf.length) return { ok: false, error: '下载失败：文件是空的' }
    fs.writeFileSync(plan.msiPath, buf)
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
  const { manifest, fetchImpl, spawnSyncImpl, platform = process.platform, dryRun = false, tempDir = os.tmpdir(), timeoutMs = 300000 } = options
  const plan = nodeBootstrapPlan(manifest, { tempDir })
  if (!plan.sha256) return { ok: false, stage: 'no_manifest', plan, ran_installer: false, text: '清单里缺少 Node 安装包指纹，已停止（不会下载或运行安装包）。' }
  const download = await downloadNodeInstaller(plan, { fetchImpl, timeoutMs })
  if (!download.ok) {
    return { ok: false, stage: 'download_failed', plan, ran_installer: false, error: download.error, text: `下载 Node 安装包没成功：${download.error}。可以稍后重试，或到 nodejs.org 手动安装。` }
  }
  if (!verifySha256(plan.msiPath, plan.sha256)) {
    try { fs.rmSync(plan.msiPath, { force: true }) } catch { /* ignore */ }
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

// ---------- 客户端配置（AI 工具接入） ----------

export function expandHome(p, home) {
  return String(p || '').replace(/^~(?=$|[\\/])/, home)
}

export function clientTargets({ home, env = process.env, manifest }) {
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

/** 把 game-harness 写进某个 JSON 配置的 mcpServers；已有文件先备份；其它内容原样保留。 */
export function writeMcpServerConfig(file, serverName, entry, options = {}) {
  const exists = fs.existsSync(file)
  let data = {}
  if (exists) {
    const raw = fs.readFileSync(file, 'utf8')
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
    fs.copyFileSync(file, backup)
  }
  data.mcpServers = { ...servers, [serverName]: entry }
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
  return { status: exists ? 'updated' : 'created', file, backup }
}

/** 对检测到的 AI 工具逐个写入接入配置；没装的客户端跳过。 */
export function applyMcpConfigs({ repoRoot = REPO_ROOT, workspace = null, home = os.homedir(), env = process.env, manifest = loadManifest(repoRoot), now } = {}) {
  const targets = clientTargets({ home, env, manifest })
  const entry = mcpEntry(repoRoot, manifest, workspace)
  const results = []
  for (const target of targets) {
    const present = fs.existsSync(target.detect) || (target.config && fs.existsSync(target.config))
    if (!present) {
      results.push({ id: target.id, name: target.name, status: 'skipped', message: '没检测到（装好后重跑就行）' })
      continue
    }
    if (target.kind === 'mcp_json') {
      try {
        const written = writeMcpServerConfig(target.config, manifest.mcp.server_name, entry, { now })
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

/** DSH：先用 DSH 官方插件命令把本仓库接进去（会先备份它 profile 里的配置文件）。 */
export function installDshPlugin({ repoRoot = REPO_ROOT, home = os.homedir(), manifest = loadManifest(repoRoot), spawnSyncImpl = spawnSync, now } = {}) {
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

// ---------- 环境检测 ----------

export function checkEnvironment({ manifest, repoRoot = REPO_ROOT } = {}) {
  const m = manifest || loadManifest(repoRoot)
  const detection = detectEngines({})
  const unity = detection.unity || {}
  const nodeVersion = process.version
  const nodeMajor = Number(String(nodeVersion).replace(/^v/, '').split('.')[0])
  const editors = (unity.editors || []).map(e => ({ version: e.version, path: e.path }))
  const matched = editors.find(e => e.version === m.unity.recommended) || null
  const selected = unity.selected ? { version: unity.selected.version, path: unity.selected.path } : null
  const picked = matched || selected || editors[0] || null
  const licenseFile = 'C:\\ProgramData\\Unity\\Unity_lic.ulf'
  return {
    node: { ok: nodeMajor >= Number(m.node.min_major), version: nodeVersion, min: m.node.min_major },
    unity: {
      ok: !!picked,
      hub: unity.hub || null,
      editors,
      recommended: m.unity.recommended,
      picked,
      recommended_installed: !!matched,
    },
    license: { file: licenseFile, found: fs.existsSync(licenseFile) },
  }
}

export function defaultGamesDir(home = os.homedir()) {
  return path.join(home, 'Documents', 'GameHarnessGames')
}

export function defaultWorkspaceFor(home, templateId, manifest) {
  const folder = templateId === 'survivor' ? 'my-survivor-game' : `my-${templateId}-game`
  return path.join(defaultGamesDir(home), folder)
}

// ---------- 本机状态（上次用的游戏目录） ----------

export function launcherStateFile(home = os.homedir()) {
  return path.join(home, '.game-harness', 'launcher.json')
}

export function readLauncherState(home = os.homedir()) {
  try {
    const data = JSON.parse(fs.readFileSync(launcherStateFile(home), 'utf8'))
    return data && typeof data === 'object' ? data : { last_workspace: null }
  } catch {
    return { last_workspace: null }
  }
}

export function writeLauncherState(home, patch) {
  const file = launcherStateFile(home)
  const next = { ...readLauncherState(home), ...patch, updated_at: new Date().toISOString() }
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
  return next
}

// ---------- 起手模板（新建游戏目录） ----------

const BOARD_DEFAULTS = {
  survivor: {
    name: '我的割草幸存者',
    genre: '俯视角割草幸存者',
    core_loop: 'WASD 走位躲怪 → 武器自动攻击最近的敌人 → 捡经验球升级三选一 → 活过 5 分钟',
    target_slice_minutes: 10,
  },
  grid: {
    name: '我的格子肉鸽',
    genre: '格子肉鸽',
    core_loop: '走格子、选升级、打下一层',
    target_slice_minutes: 10,
  },
  tower: {
    name: '我的塔防切片',
    genre: '俯视角 2D 网格塔防',
    core_loop: '花金币在路边建塔 → 拦住固定路径上的敌人 → 守过 5 波',
    target_slice_minutes: 10,
  },
}

export function ensureBoard({ workspace, template = 'survivor', repoRoot = REPO_ROOT }) {
  const manifest = loadManifest(repoRoot)
  const known = manifest.templates.items.find(item => item.id === template)
  if (!known) throw new Error(`没有这个模板：${template}（可选：${manifest.templates.items.map(i => i.id).join(' / ')}）`)
  const projectFile = path.join(workspace, '.game-harness', 'project.json')
  if (fs.existsSync(projectFile)) {
    const project = readProject(workspace)
    return { created: false, workspace, template, name: project.name }
  }
  fs.mkdirSync(workspace, { recursive: true })
  const input = BOARD_DEFAULTS[template] || { name: '我的游戏', genre: '', core_loop: '', target_slice_minutes: 10 }
  initProject(workspace, input)
  scaffoldUnityProject(workspace, { template })
  return { created: true, workspace, template, name: input.name }
}

// ---------- 修复 / 更新 / 打开 ----------

export function runDoctorFix({ repoRoot = REPO_ROOT, workspace, home, spawnSyncImpl = spawnSync }) {
  const bin = path.join(repoRoot, 'bin', 'game-harness.mjs')
  const args = [bin, 'doctor', '--fix', '--workspace', workspace]
  const res = spawnSyncImpl(process.execPath, args, { encoding: 'utf8', env: { ...process.env, ...(home ? { USERPROFILE: home, HOME: home } : {}) } })
  return { ok: res.status === 0, status: res.status, text: `${res.stdout || ''}${res.stderr || ''}`.trim() }
}

export function updateHarness({ repoRoot = REPO_ROOT, spawnSyncImpl = spawnSync }) {
  if (!fs.existsSync(path.join(repoRoot, '.git'))) {
    return { ok: false, text: '当前不是 git 仓库安装（没有 .git），没法一键更新：请重新下载最新版覆盖这个目录' }
  }
  const res = spawnSyncImpl('git', ['-C', repoRoot, 'pull', '--ff-only'], { encoding: 'utf8' })
  if (res.status !== 0) {
    return { ok: false, text: `更新没成功：${(res.stderr || res.stdout || '').trim() || 'git pull --ff-only 失败'}` }
  }
  const check = spawnSyncImpl(process.execPath, [path.join(repoRoot, 'bin', 'game-harness.mjs'), '--version'], { encoding: 'utf8' })
  const version = (check.stdout || '').trim()
  return { ok: true, text: `${(res.stdout || '').trim() || '已经是最新'}\n${version ? `当前版本：${version}` : ''}`.trim() }
}

export function openUrl(url, platform = process.platform) {
  try {
    if (platform === 'win32') spawn('rundll32', ['url.dll,FileProtocolHandler', url], { stdio: 'ignore', detached: true }).unref()
    else if (platform === 'darwin') spawn('open', [url], { stdio: 'ignore', detached: true }).unref()
    else spawn('xdg-open', [url], { stdio: 'ignore', detached: true }).unref()
    return true
  } catch {
    return false
  }
}

export function openPath(target, platform = process.platform) {
  try {
    if (platform === 'win32') spawn(target, [], { stdio: 'ignore', detached: true }).unref()
    else return openUrl(target, platform)
    return true
  } catch {
    return false
  }
}

// ---------- 状态文本 ----------

export function formatStatus({ manifest, home = os.homedir(), workspace = null } = {}) {
  const m = manifest || loadManifest()
  const info = checkEnvironment({ manifest: m })
  const state = readLauncherState(home)
  const ws = workspace || state.last_workspace || defaultWorkspaceFor(home, m.templates.default, m)
  const lines = []
  lines.push('== Game Harness 检查 ==')
  lines.push(`Node：${info.node.ok ? '✓' : '✗'} ${info.node.version}（要求 ≥ ${info.node.min}）`)
  if (info.unity.ok) {
    lines.push(`Unity 编辑器：✓ ${info.unity.picked.version}${info.unity.recommended_installed ? '（推荐版本）' : '（不是推荐版本 ' + info.unity.recommended + '，一般也能用）'}`)
    lines.push(`  位置：${info.unity.picked.path}`)
  } else {
    lines.push(`Unity 编辑器：✗ 没找到（推荐 ${info.unity.recommended}）`)
  }
  lines.push(`Unity Hub：${info.unity.hub ? '✓ ' + info.unity.hub : '✗ 没找到'}`)
  lines.push(`许可证文件：${info.license.found ? '✓ ' + info.license.file : '· 还没看到（需要你在 Unity Hub 登录并激活）'}`)
  lines.push(`游戏目录：${ws}（${fs.existsSync(path.join(ws, '.game-harness', 'project.json')) ? '已有' : '还没有，首次运行会新建'}）`)
  const manifestOk = [m.templates.items.every(item => fs.existsSync(path.join(REPO_ROOT, ...item.dir.split('/'))))]
  lines.push(`模板：${m.templates.items.map(item => `${item.id}(${item.version})${manifestOk[0] ? '' : ' 缺失'}`).join('、')}；默认 ${m.templates.default}`)
  lines.push(`rea-agents 预下载：${m.rea_agents && m.rea_agents.preinstall ? '是（不应该！）' : '否（永远不预下载）'}`)
  return lines.join('\n')
}

// ---------- 引导流程 ----------

const STATUS_ICON = { created: '✓', updated: '✓', unchanged: '✓', skipped: '·', plugin: '·', error: '✗' }

export function describeMcpResult(r) {
  if (r.status === 'created' || r.status === 'updated') return r.message + (r.backup ? `（备份：${r.backup}）` : '')
  if (r.status === 'unchanged') return r.message
  if (r.status === 'plugin') return r.message
  return `${r.status === 'skipped' ? '' : '出错了：'}${r.message}`
}

/**
 * 走一遍引导。options: { repoRoot, home, env, platform, yes, open, workspace, template, dshPlugin, input, output, log }
 * 返回 { studio, workspace, template }；studio 需要调用方保持进程活着。
 */
export async function runWizard(options = {}) {
  const repoRoot = options.repoRoot || REPO_ROOT
  const home = options.home || os.homedir()
  const platform = options.platform || process.platform
  const manifest = options.manifest || loadManifest(repoRoot)
  const yes = !!options.yes
  const log = options.log || (line => console.log(line))
  const progress = options.onProgress || (() => {})
  const rl = yes ? null : createInterface({ input: options.input || process.stdin, output: options.output || process.stdout })
  const ask = async (question, fallback = '') => {
    if (yes || !rl) return fallback
    try {
      const answer = (await rl.question(question)).trim()
      return answer === '' ? fallback : answer
    } catch {
      return fallback
    }
  }

  log('== Game Harness 启动器 ==')
  log('我会一步步检查，缺什么就告诉你怎么办；不会替你静默装 Unity（它要登录账号和许可）。')
  log('')

  // 计划中的游戏目录（给 AI 工具接入用）
  const state = readLauncherState(home)
  const plannedWorkspace = options.workspace
    ? path.resolve(options.workspace)
    : (state.last_workspace || defaultWorkspaceFor(home, options.template || manifest.templates.default, manifest))

  // [1/6] Node
  let info = checkEnvironment({ manifest, repoRoot })
  log('[1/6] 检查 Node')
  if (info.node.ok) log(`  ✓ Node ${info.node.version}（要求 ≥ ${info.node.min}）`)
  else log(`  ✗ Node 版本太低（当前 ${info.node.version}，要求 ≥ ${info.node.min}）：请到 ${manifest.node.download_url} 安装新版本`)

  // [2/6] Unity
  log('[2/6] 检查 Unity')
  let unity = info.unity
  if (unity.ok) {
    log(`  ✓ 找到 Unity ${unity.picked.version}：${unity.picked.path}`)
    if (unity.hub) log(`  ✓ 找到 Unity Hub：${unity.hub}`)
  } else {
    let skipped = false
    while (!unity.ok && !skipped) {
      log(`  ✗ 没找到 Unity 编辑器（推荐 ${unity.recommended}）`)
      log(unity.hub ? `  已找到 Unity Hub：${unity.hub}` : '  也还没找到 Unity Hub')
      if (yes) { skipped = true; break }
      const answer = await ask('  输入 o 打开官方下载页 ｜ 输入 h 打开 Unity Hub ｜ 装好后输入 r 重新检测 ｜ Enter 先跳过: ', 's')
      if (answer === 'o') { openUrl(manifest.unity.hub_download_url, platform); log('  已在浏览器打开官方下载页；装好后回到这里输入 r') }
      else if (answer === 'h') { if (unity.hub) { openPath(unity.hub, platform); log('  已打开 Unity Hub：在 Installs → Install Editor 里装 ' + unity.recommended) } else log('  还没装 Unity Hub：先输入 o 打开官方下载页') }
      else if (answer === 'r') { info = checkEnvironment({ manifest, repoRoot }); unity = info.unity; if (unity.ok) log(`  ✓ 找到 Unity ${unity.picked.version}：${unity.picked.path}`) }
      else skipped = true
    }
    if (!unity.ok) log('  · 先跳过 Unity：装好 Unity 后重新双击启动器就行')
  }
  progress({ step: 'unity', unity })

  // [3/6] 登录激活
  log('[3/6] 登录并激活 Unity 许可（只需要做一次）')
  if (info.license.found) log(`  ✓ 看到许可证文件：${info.license.file}`)
  else log(`  · 还没看到许可证文件（${info.license.file}）`)
  log('  请在 Unity Hub 里登录 Unity 账号，并在「许可」页激活免费的 Personal 许可；第一次打开 Unity 时也会提示登录。')
  if (!yes && unity.hub) {
    const answer = await ask('  输入 o 打开 Unity Hub 去登录 ｜ Enter 继续（已登录 / 稍后再说）: ', '')
    if (answer === 'o') { openPath(unity.hub, platform); log('  已打开 Unity Hub') }
  }
  progress({ step: 'license' })

  // [4/6] 接入 AI 工具
  log('[4/6] 接入 AI 工具（自动写好配置；改之前会先备份）')
  const mcpResults = applyMcpConfigs({ repoRoot, workspace: plannedWorkspace, home, env: options.env || process.env, manifest })
  for (const result of mcpResults) {
    log(`  ${STATUS_ICON[result.status] || '·'} ${result.name}：${describeMcpResult(result)}`)
  }
  const dshResult = mcpResults.find(r => r.id === 'dsh')
  if (dshResult && dshResult.status === 'plugin') {
    let runDsh = !!options.dshPlugin
    if (!runDsh && !yes) {
      const answer = await ask('  要用 DeepSeek Harness 的话，我可以现在用它的官方命令接入（要联网）。输入 y 执行，Enter 跳过: ', '')
      runDsh = answer.toLowerCase() === 'y'
    }
    if (runDsh) {
      log('  正在执行 DSH 官方插件命令……')
      const res = installDshPlugin({ repoRoot, home, manifest })
      log(res.ok ? `  ✓ 已接入 DSH${res.backups.length ? `（先备份了 ${res.backups.length} 个配置文件）` : ''}` : `  ✗ DSH 接入没成功（不影响其它功能）：${res.output.slice(0, 400)}`)
      if (res.output) log('    ' + res.output.split(/\r?\n/).slice(-4).join('\n    '))
    } else {
      log('  · 先跳过 DSH：想接入时再双击启动器并选 y')
    }
  }
  progress({ step: 'mcp', results: mcpResults })

  // [5/6] 选择起手模板
  log('[5/6] 选择起手模板')
  let workspace = options.workspace ? path.resolve(options.workspace) : null
  let template = options.template || manifest.templates.default
  const existingWs = workspace && fs.existsSync(path.join(workspace, '.game-harness', 'project.json'))
  if (existingWs) {
    const project = readProject(workspace)
    log(`  ✓ 继续用这个游戏目录：${workspace}（${project.name}）`)
  } else if (!workspace && state.last_workspace && fs.existsSync(path.join(state.last_workspace, '.game-harness', 'project.json')) && !options.template) {
    workspace = state.last_workspace
    const project = readProject(workspace)
    log(`  ✓ 继续用上次的游戏目录：${workspace}（${project.name}）`)
  } else {
    if (!options.workspace && !yes && !options.template) {
      const items = manifest.templates.items
      log('  选择一个起手模板：')
      items.forEach((item, i) => log(`    ${i + 1}) ${item.name}${item.id === manifest.templates.default ? '（默认）' : ''} — ${item.description}`))
      const defaultIndex = items.findIndex(item => item.id === manifest.templates.default) + 1
      const answer = await ask(`  输入序号然后回车（直接回车 = ${defaultIndex}）: `, '')
      const picked = items[Number(answer) - 1]
      if (picked) template = picked.id
    }
    if (!workspace) {
      const fallbackWs = defaultWorkspaceFor(home, template, manifest)
      const answer = await ask(`  游戏放在哪里？（直接回车 = ${fallbackWs}）: `, '')
      workspace = answer ? path.resolve(answer) : fallbackWs
    }
    const board = ensureBoard({ workspace, template, repoRoot })
    log(`  ✓ ${board.created ? '建好了' : '已有'}：${board.name}（模板 ${template}）→ ${workspace}`)
  }
  writeLauncherState(home, { last_workspace: workspace, template })
  progress({ step: 'board', workspace, template })

  // [6/6] 打开 studio
  log('[6/6] 打开 studio')
  if (rl) { try { rl.close() } catch { /* ignore */ } }
  const studio = await startStudio(workspace, { open: options.open !== false })
  log(`  ✓ studio 已启动：${studio.url}`)
  log('  在浏览器里打开它；关掉这个窗口（或按 Ctrl+C）就会停。')
  return { studio, workspace, template }
}

// ---------- 命令行入口 ----------

function parseArgs(argv) {
  const positionals = []
  const flags = {}
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg.startsWith('--')) {
      const key = arg.slice(2)
      const next = argv[i + 1]
      if (next === undefined || next.startsWith('--')) flags[key] = true
      else { flags[key] = next; i += 1 }
    } else {
      positionals.push(arg)
    }
  }
  return { positionals, flags }
}

const HELP = `Game Harness 启动器（v1，Windows）

用法：
  GameHarnessLauncher.cmd                         双击：走引导（检查 Node/Unity → 接入 AI 工具 → 选模板 → 打开 studio）
  node launcher/launcher-core.mjs status [--json] [--home <dir>] [--workspace <dir>]
  node launcher/launcher-core.mjs fix [--workspace <dir>] [--home <dir>]     修复环境（= game-harness doctor --fix）
  node launcher/launcher-core.mjs update [--repo <dir>]                      一键更新（= git pull --ff-only）
  node launcher/launcher-core.mjs bootstrap-node [--simulate-no-node]        没有 Node 时（或演练）下载→校验→静默安装 Node
  node launcher/launcher-core.mjs help

引导选项：
  --workspace <dir>     直接指定游戏目录（已有就沿用，没有就新建）
  --template <id>       新建模板：survivor（默认）| tower | grid
  --home <dir>          家目录（测试用；默认当前用户）
  --yes                 不提问，能做的都做（仍不会静默装 Unity、不会预下载 rea-agents）
  --no-open             不自动打开浏览器
  --dsh-plugin          在 --yes 模式下也执行 DSH 官方插件接入命令（需要联网）
`

export async function main(argv = process.argv.slice(2)) {
  const { positionals, flags } = parseArgs(argv)
  const command = positionals[0] || 'wizard'
  const home = typeof flags.home === 'string' ? path.resolve(flags.home) : os.homedir()
  if (command === 'help' || flags.help) { console.log(HELP); return 0 }
  if (command === 'status') {
    const manifest = loadManifest()
    if (flags.json) {
      const info = checkEnvironment({ manifest })
      const state = readLauncherState(home)
      console.log(JSON.stringify({ ok: info.node.ok && info.unity.ok, node: info.node, unity: info.unity, license: info.license, last_workspace: state.last_workspace || null }, null, 2))
    } else {
      console.log(formatStatus({ manifest, home, workspace: typeof flags.workspace === 'string' ? path.resolve(flags.workspace) : null }))
    }
    const info = checkEnvironment({ manifest })
    return info.node.ok && info.unity.ok ? 0 : 1
  }
  if (command === 'fix') {
    const workspace = typeof flags.workspace === 'string' ? path.resolve(flags.workspace) : (readLauncherState(home).last_workspace || process.cwd())
    const res = runDoctorFix({ workspace, home })
    console.log(res.text)
    return res.ok ? 0 : 1
  }
  if (command === 'update') {
    const res = updateHarness({ repoRoot: typeof flags.repo === 'string' ? path.resolve(flags.repo) : REPO_ROOT })
    console.log(res.text)
    return res.ok ? 0 : 1
  }
  if (command === 'bootstrap-node') {
    const manifest = typeof flags.manifest === 'string' ? JSON.parse(fs.readFileSync(path.resolve(flags.manifest), 'utf8')) : loadManifest()
    const mockFile = typeof flags['mock-download'] === 'string' ? path.resolve(flags['mock-download']) : null
    const fetchImpl = mockFile
      ? async () => ({ ok: true, status: 200, arrayBuffer: async () => fs.readFileSync(mockFile) })
      : globalThis.fetch
    const res = await bootstrapNode({ manifest, fetchImpl, dryRun: !!flags['dry-run-install'], tempDir: typeof flags['temp-dir'] === 'string' ? path.resolve(flags['temp-dir']) : os.tmpdir() })
    console.log(res.text)
    return res.ok ? 0 : 1
  }
  if (command === 'wizard') {
    const wizard = await runWizard({
      home,
      yes: !!flags.yes,
      open: !flags['no-open'],
      workspace: typeof flags.workspace === 'string' ? flags.workspace : undefined,
      template: typeof flags.template === 'string' ? flags.template : undefined,
      dshPlugin: !!flags['dsh-plugin'],
    })
    const stop = () => { wizard.studio.close().finally(() => process.exit(0)) }
    process.once('SIGINT', stop)
    process.once('SIGTERM', stop)
    await new Promise(() => {})
    return 0
  }
  console.log(`不认识的命令：${command}\n\n${HELP}`)
  return 2
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  main().then(code => { if (typeof code === 'number' && code !== 0) process.exitCode = code }).catch(error => {
    console.error(error && error.message ? error.message : error)
    process.exitCode = 1
  })
}
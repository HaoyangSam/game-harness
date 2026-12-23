/**
 * Optional Sculta adapter (hard-surface low-poly mesh generation).
 *
 * Sculta is a separate GPL-3.0-or-later tool. Game Harness never bundles,
 * links against, or redistributes its source or binaries: this module only
 * detects a user-installed native binary or invokes a pinned npm package
 * through npx as a separate process, then copies the generated files into the
 * user's workspace.
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { GameHarnessError, readProject, resolveWorkspace } from './harness.mjs'
import { unityProjectPath } from './engines.mjs'

export const SCULTA_VERSION = '0.4.7'
export const SCULTA_NPM_PACKAGE = `sculta-3d@${SCULTA_VERSION}`
export const SCULTA_LICENSE = 'GPL-3.0-or-later'
export const SCULTA_HOME_URL = 'https://github.com/wrong-nebula/sculta'
export const SCULTA_RELEASES_URL = 'https://github.com/wrong-nebula/sculta/releases'
export const SCULTA_DEFAULT_SOURCE_DIR = 'SourceArt/Sculta'
export const SCULTA_RECIPE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'templates', 'sculta-props')

const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/
const RECIPE_NAME_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/
const MAX_SCRIPT_BYTES = 1024 * 1024

function nowIso() {
  return new Date().toISOString()
}

function isInside(parent, child) {
  const rel = path.relative(parent, child)
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
}

function relPosix(parent, child) {
  return path.relative(parent, child).split(path.sep).join('/')
}

function writeFileAtomic(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`
  fs.writeFileSync(tmp, content, 'utf8')
  fs.renameSync(tmp, file)
}

export function listScultaRecipes() {
  const manifestPath = path.join(SCULTA_RECIPE_DIR, 'recipes.json')
  let raw
  try {
    raw = fs.readFileSync(manifestPath, 'utf8')
  } catch (error) {
    throw new GameHarnessError(`读取内置 Sculta 配方清单失败：${error.message}`, 'SCULTA_RECIPES_UNAVAILABLE')
  }
  let manifest
  try {
    manifest = JSON.parse(raw)
  } catch (error) {
    throw new GameHarnessError(`解析内置 Sculta 配方清单失败：${error.message}`, 'SCULTA_RECIPES_UNAVAILABLE')
  }
  const entries = manifest?.recipes && typeof manifest.recipes === 'object' && !Array.isArray(manifest.recipes)
    ? Object.entries(manifest.recipes)
    : []
  if (!entries.length) {
    throw new GameHarnessError('内置 Sculta 配方清单为空', 'SCULTA_RECIPES_UNAVAILABLE')
  }
  return entries.map(([name, meta]) => {
    if (!RECIPE_NAME_RE.test(name) || !meta || typeof meta !== 'object' || Array.isArray(meta)) {
      throw new GameHarnessError(`内置 Sculta 配方清单存在无效条目：${name}`, 'SCULTA_RECIPES_UNAVAILABLE')
    }
    const file = typeof meta.file === 'string' && meta.file.trim() ? meta.file.trim() : `${name}.sculta`
    if (path.basename(file) !== file || !file.endsWith('.sculta')) {
      throw new GameHarnessError(`内置 Sculta 配方 ${name} 的 file 必须是同目录下的 .sculta 文件名`, 'SCULTA_RECIPES_UNAVAILABLE')
    }
    const filePath = path.join(SCULTA_RECIPE_DIR, file)
    if (!isInside(SCULTA_RECIPE_DIR, filePath)) {
      throw new GameHarnessError(`内置 Sculta 配方 ${name} 的 file 越出模板目录`, 'SCULTA_RECIPES_UNAVAILABLE')
    }
    let stat
    try { stat = fs.statSync(filePath) } catch {
      throw new GameHarnessError(`内置 Sculta 配方 ${name} 缺少脚本文件：${file}`, 'SCULTA_RECIPES_UNAVAILABLE')
    }
    if (!stat.isFile()) {
      throw new GameHarnessError(`内置 Sculta 配方 ${name} 的脚本路径不是文件：${file}`, 'SCULTA_RECIPES_UNAVAILABLE')
    }
    return { ...meta, name, file, path: filePath }
  })
}

export function getScultaRecipe(name) {
  const key = typeof name === 'string' ? name.trim() : ''
  if (!key || !RECIPE_NAME_RE.test(key)) {
    throw new GameHarnessError('recipe 必须是内置配方名称（小写字母、数字、下划线或连字符）', 'INVALID_INPUT')
  }
  const recipes = listScultaRecipes()
  const recipe = recipes.find(entry => entry.name === key)
  if (!recipe) {
    throw new GameHarnessError(
      `未知的内置 Sculta 配方：${key}；可用配方：${recipes.map(entry => entry.name).join('、')}`,
      'INVALID_INPUT',
    )
  }
  let content
  try {
    content = fs.readFileSync(recipe.path, 'utf8')
  } catch (error) {
    throw new GameHarnessError(`读取内置 Sculta 配方 ${key} 失败：${error.message}`, 'SCULTA_RECIPES_UNAVAILABLE')
  }
  if (!content.trim()) {
    throw new GameHarnessError(`内置 Sculta 配方 ${key} 的脚本为空`, 'SCULTA_RECIPES_UNAVAILABLE')
  }
  if (Buffer.byteLength(content, 'utf8') > MAX_SCRIPT_BYTES) {
    throw new GameHarnessError(`内置 Sculta 配方 ${key} 的脚本超过 1 MB`, 'SCULTA_RECIPES_UNAVAILABLE')
  }
  return { ...recipe, content }
}

export function formatScultaRecipes(recipes = null) {
  let list = recipes
  if (!list) {
    try {
      list = listScultaRecipes()
    } catch (error) {
      return `Sculta 内置配方不可用：${error.message}`
    }
  }
  const lines = []
  lines.push(`Sculta 内置硬表面道具配方（${list.length} 个）`)
  lines.push('模板脚本许可：MIT（由 Game Harness 编写）；运行时调用的 Sculta 为 GPL-3.0-or-later 外部工具，不随仓库分发。')
  lines.push('约定：单位米，Z-up，脚本末尾 align(z, min, 0) 贴地；导入 Unity 时绕 X 轴 -90°。')
  for (const recipe of list) {
    const size = Array.isArray(recipe.expected?.size)
      ? ` · 约 ${recipe.expected.size.map(n => Number(n).toFixed(2)).join('×')}m`
      : ''
    const tris = Number.isFinite(recipe.expected?.tris) ? ` · ${recipe.expected.tris} 三角` : ''
    lines.push(`- ${recipe.name}（${recipe.label || recipe.name}）${size}${tris} · ${recipe.file}`)
    if (recipe.description) lines.push(`  ${recipe.description}`)
  }
  lines.push('用法：')
  lines.push('  game-harness sculta recipes')
  lines.push('  game-harness sculta <name> --recipe <recipe> --workspace <dir>')
  lines.push('  或调用 game_sculta_generate({ recipe: "<recipe>", name: "<可选输出名>" })')
  lines.push('  recipe 与 script / script_path 三选一；只传 recipe 时输出名默认为 recipe 名。')
  return lines.join('\n')
}

function resolveNpxInvocation(env) {
  const override = env.GAME_HARNESS_NPX_CLI
  if (typeof override === 'string' && override.trim()) {
    if (!fs.existsSync(override.trim())) {
      throw new GameHarnessError(`GAME_HARNESS_NPX_CLI 不存在：${override}`, 'SCULTA_UNAVAILABLE')
    }
    return { command: process.execPath, prefixArgs: [override.trim()] }
  }
  const localNpxCli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npx-cli.js')
  if (fs.existsSync(localNpxCli)) {
    return { command: process.execPath, prefixArgs: [localNpxCli] }
  }
  if (process.platform !== 'win32') {
    return { command: 'npx', prefixArgs: [] }
  }
  throw new GameHarnessError(
    '找不到随 Node 安装的 npm npx-cli.js。请安装完整 npm，或把 GAME_HARNESS_NPX_CLI 设为 npx-cli.js 的绝对路径。',
    'SCULTA_UNAVAILABLE',
  )
}

function findCommandOnPath(name, env) {
  const pathValue = env.PATH || env.Path || process.env.PATH || process.env.Path || ''
  const dirs = pathValue.split(path.delimiter).filter(Boolean)
  const exts = process.platform === 'win32'
    ? (env.PATHEXT || process.env.PATHEXT || '.EXE;.CMD;.BAT;.COM').split(';').filter(Boolean)
    : ['']
  for (const dir of dirs) {
    for (const ext of exts) {
      const candidate = path.join(dir, process.platform === 'win32' ? `${name}${ext}` : name)
      try {
        if (fs.statSync(candidate).isFile()) return candidate
      } catch { /* keep looking */ }
    }
  }
  // Fallback for shells with unusual PATH casing/tooling.
  const lookup = process.platform === 'win32'
    ? spawnSync('where.exe', [name], { env, windowsHide: true, encoding: 'utf8' })
    : spawnSync('which', [name], { env, windowsHide: true, encoding: 'utf8' })
  if (lookup.status === 0) {
    for (const line of String(lookup.stdout || '').split(/\r?\n/)) {
      const candidate = line.trim()
      if (candidate) return candidate
    }
  }
  return null
}

const SEMVER_RE = /\bv?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/

function probeBinaryVersion(invocation, env) {
  let run
  try {
    run = spawnSync(invocation.command, [...invocation.prefixArgs, '--version'], {
      env,
      windowsHide: true,
      encoding: 'utf8',
      timeout: 5000,
    })
  } catch (error) {
    return { version: '', output: '', error: error.message }
  }
  const output = `${run.stdout || ''}\n${run.stderr || ''}`.trim()
  if (run.error) return { version: '', output, error: run.error.code === 'ETIMEDOUT' ? '版本检查超时' : run.error.message }
  if (run.status !== 0) return { version: '', output, error: `exit=${run.status}` }
  const match = output.match(SEMVER_RE)
  if (!match) return { version: '', output, error: '未在 --version 输出中找到 x.y.z 版本号' }
  return { version: match[1], output, error: '' }
}

function checkBinaryInvocation(file, env) {
  const inv = binaryInvocationFromPath(file)
  if (!inv) {
    return {
      ok: false,
      error: `不是可直接执行的二进制：${file}（Windows 下 .cmd/.bat 请改用默认 npx 方式或原生 sculta.exe）`,
    }
  }
  const probe = probeBinaryVersion(inv, env)
  if (probe.version !== SCULTA_VERSION) {
    const got = probe.version ? `版本 ${probe.version}` : '版本未知'
    const detail = probe.error ? `（${probe.error}）` : ''
    return {
      ok: false,
      error: `原生 sculta 只支持固定版本 ${SCULTA_VERSION}，检测到${got}${detail}；输出：${probe.output.slice(0, 160) || '无'}`,
    }
  }
  return { ok: true, inv, version: probe.version }
}

function binaryInvocationFromPath(file) {
  if (!file) return null
  let stat
  try { stat = fs.statSync(file) } catch { return null }
  if (!stat.isFile()) return null
  const ext = path.extname(file).toLowerCase()
  if (ext === '.js' || ext === '.mjs' || ext === '.cjs') {
    return { command: process.execPath, prefixArgs: [file], display: `node ${path.basename(file)}` }
  }
  if (process.platform === 'win32' && (ext === '.cmd' || ext === '.bat')) return null
  return { command: file, prefixArgs: [], display: file }
}

export function detectSculta(options = {}) {
  const env = options.env || process.env
  const explicit = options.sculta_bin || env.SCULTA_BIN
  if (explicit) {
    const raw = String(explicit).trim()
    const file = path.resolve(raw)
    if (!fs.existsSync(file)) {
      return {
        available: false,
        runner: null,
        error: `SCULTA_BIN/sculta_bin 指向的路径不存在：${raw}`,
      }
    }
    if (process.platform === 'win32' && ['.cmd', '.bat'].includes(path.extname(file).toLowerCase())) {
      return {
        available: false,
        runner: null,
        error: `SCULTA_BIN/sculta_bin 不是可直接执行的二进制：${raw}（Windows 下 .cmd/.bat 请改用默认 npx 方式或原生 sculta.exe）`,
      }
    }
    const checked = checkBinaryInvocation(file, env)
    if (!checked.ok) return { available: false, runner: null, error: checked.error }
    return {
      available: true,
      runner: 'binary',
      source: file,
      label: checked.inv.display,
      command: checked.inv.command,
      baseArgs: checked.inv.prefixArgs,
      binary_version: checked.version,
      explicit: true,
    }
  }

  const pathBinary = findCommandOnPath('sculta', env)
  let nativeRejected = ''
  // On Windows npm global shims are .cmd files; prefer npx in that case.
  if (pathBinary) {
    const ext = path.extname(pathBinary).toLowerCase()
    if (!(process.platform === 'win32' && (ext === '.cmd' || ext === '.bat'))) {
      const checked = checkBinaryInvocation(pathBinary, env)
      if (checked.ok) {
        return {
          available: true,
          runner: 'binary',
          source: pathBinary,
          label: checked.inv.display,
          command: checked.inv.command,
          baseArgs: checked.inv.prefixArgs,
          binary_version: checked.version,
        }
      }
      nativeRejected = `已忽略 PATH 中不兼容的 sculta（${pathBinary}）：${checked.error}`
    }
  }

  try {
    const npx = resolveNpxInvocation(env)
    return {
      available: true,
      runner: 'npx',
      source: SCULTA_NPM_PACKAGE,
      label: `npx ${SCULTA_NPM_PACKAGE}`,
      command: npx.command,
      baseArgs: [...npx.prefixArgs, '-y', SCULTA_NPM_PACKAGE],
      pinned_version: SCULTA_VERSION,
      ...(nativeRejected ? { native_rejected: nativeRejected } : {}),
      first_run_note: `首次通过 npx 调用可能需要联网下载固定版本 sculta-3d@${SCULTA_VERSION}`,
    }
  } catch (error) {
    return {
      available: false,
      runner: null,
      error: nativeRejected
        ? `${nativeRejected}；同时无法回退 npx：${error?.message || String(error)}`
        : (error?.message || String(error)),
    }
  }
}

function killChildTree(child) {
  if (!child || !child.pid) return
  try {
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
    } else {
      child.kill('SIGKILL')
    }
  } catch { /* process may already be gone */ }
}

export function runScultaProcess({ invocation, args, cwd, env = process.env, timeoutMs = 120000 }) {
  return new Promise((resolve) => {
    let child
    try {
      child = spawn(invocation.command, [...invocation.baseArgs, ...args], {
        cwd,
        env: { ...env, npm_config_update_notifier: 'false' },
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    } catch (error) {
      resolve({ exitCode: null, stdout: '', stderr: '', timedOut: false, spawnError: error.message })
      return
    }
    const out = []
    const err = []
    let timedOut = false
    let spawnError = ''
    const timer = setTimeout(() => {
      timedOut = true
      killChildTree(child)
    }, Math.max(1000, Number(timeoutMs) || 120000))
    child.stdout.on('data', chunk => out.push(chunk))
    child.stderr.on('data', chunk => err.push(chunk))
    child.on('error', error => {
      spawnError = error.message
      clearTimeout(timer)
      resolve({ exitCode: null, stdout: '', stderr: '', timedOut, spawnError })
    })
    child.on('close', code => {
      clearTimeout(timer)
      resolve({
        exitCode: typeof code === 'number' ? code : null,
        stdout: Buffer.concat(out).toString('utf8'),
        stderr: Buffer.concat(err).toString('utf8'),
        timedOut,
        spawnError,
      })
    })
  })
}

function parseScultaJson(stdout) {
  const text = String(stdout || '').trim()
  if (!text) return null
  try { return JSON.parse(text) } catch { /* maybe mixed with log lines */ }
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    if (!lines[i].startsWith('{')) continue
    try { return JSON.parse(lines[i]) } catch { /* keep looking */ }
  }
  return null
}

function summarizeScultaResult(raw) {
  const parts = raw?.parts && typeof raw.parts === 'object' ? raw.parts : {}
  const entries = Object.entries(parts).map(([key, value]) => ({
    part: key,
    verts: value?.verts ?? null,
    edges: value?.edges ?? null,
    faces: value?.faces ?? null,
    tris: value?.tris ?? null,
    watertight: value?.watertight === true,
    non_manifold_edges: value?.non_manifold_edges ?? null,
    boundary_edges: value?.boundary_edges ?? null,
    components: value?.components ?? null,
    volume: value?.volume ?? null,
    bbox_min: value?.bbox_min ?? null,
    bbox_max: value?.bbox_max ?? null,
    size: value?.size ?? null,
  }))
  const sum = (key) => entries.reduce((total, e) => total + (Number.isFinite(Number(e[key])) ? Number(e[key]) : 0), 0)
  return {
    parts: entries,
    part_count: entries.length,
    verts: sum('verts'),
    edges: sum('edges'),
    faces: sum('faces'),
    tris: sum('tris'),
    watertight: entries.length > 0 && entries.every(e => e.watertight),
    warnings: Array.isArray(raw?.warnings) ? raw.warnings : [],
  }
}

export async function getScultaStatus(options = {}) {
  const detection = detectSculta(options)
  const result = {
    ...detection,
    license: SCULTA_LICENSE,
    home: SCULTA_HOME_URL,
    releases: SCULTA_RELEASES_URL,
    supported_version: SCULTA_VERSION,
    version: detection.binary_version || null,
    version_output: '',
    version_error: '',
  }
  if (!detection.available || !options.check_version) return result
  const run = await runScultaProcess({
    invocation: detection,
    args: ['--version'],
    cwd: options.workspace ? resolveWorkspace(options.workspace) : process.cwd(),
    env: options.env || process.env,
    timeoutMs: 15000,
  })
  result.version_output = String(run.stdout || '').trim().split(/\r?\n/)[0] || ''
  if (run.spawnError) result.version_error = run.spawnError
  else if (run.timedOut) result.version_error = '版本检查超时（15000 ms）'
  else if (run.exitCode !== 0) result.version_error = (run.stderr || run.stdout || `exit=${run.exitCode}`).trim().slice(0, 300)
  else {
    result.version = result.version_output || 'OK'
    const match = result.version_output.match(SEMVER_RE)
    if (!match) result.version_error = `版本输出中未找到 ${SCULTA_VERSION}`
    else if (match[1] !== SCULTA_VERSION) result.version_error = `检测到 ${match[1]}，但适配器只支持 ${SCULTA_VERSION}`
  }
  return result
}

export function formatScultaStatus(status) {
  const lines = []
  lines.push('Sculta 可选建模工具状态')
  if (status.available) {
    if (status.runner === 'binary') lines.push(`状态：可用（原生二进制：${status.source}）`)
    else lines.push(`状态：可用（通过 npx 按需运行固定版本 ${SCULTA_NPM_PACKAGE}${status.first_run_note ? '；首次可能需要联网下载' : ''}）`)
  } else {
    lines.push(`状态：当前不可用${status.error ? `（${status.error}）` : ''}`)
  }
  lines.push(`许可证：${SCULTA_LICENSE}（外部可选工具；Game Harness 不捆绑、不复制、不修改其源码或二进制）`)
  lines.push(`适配版本：${SCULTA_VERSION}（原生二进制须 --version 报告该版本，否则不使用；npx 固定使用 ${SCULTA_NPM_PACKAGE}）`)
  lines.push(`主页：${SCULTA_HOME_URL}`)
  if (status.native_rejected) lines.push(`原生二进制提示：${status.native_rejected}`)
  if (status.version) lines.push(`版本：${status.version}`)
  if (status.version_error) lines.push(`版本检查：${status.version_error}`)
  try {
    const recipes = listScultaRecipes()
    lines.push(`内置道具配方：${recipes.length} 个（${recipes.map(recipe => recipe.name).join('、')}）；CLI: game-harness sculta recipes`)
  } catch (error) {
    lines.push(`内置道具配方：不可用（${error.message}）`)
  }
  lines.push('推荐使用方式：')
  lines.push('- 快速使用：直接调用 game_sculta_generate；工具会优先用本机原生 sculta，否则用 npx 按需运行固定版本。')
  lines.push(`- 离线/稳定使用：从 ${SCULTA_RELEASES_URL} 下载原生二进制，加入 PATH，或设置 SCULTA_BIN / 传 sculta_bin。`)
  lines.push('- 不随 Game Harness 分发 Sculta；生成物写入你的项目目录。商业再分发前请自行核对 GPL 义务。')
  return lines.join('\n')
}

function validateName(name) {
  if (typeof name !== 'string' || !NAME_RE.test(name)) {
    throw new GameHarnessError('name 必须是 1–64 位字母、数字、下划线或连字符，且以字母或数字开头（例如 Crate 或 barrel_a）；使用内置 recipe 时可在省略 name 时默认取 recipe 名', 'INVALID_INPUT')
  }
  return name
}

function realPathInside(ws, target) {
  const realWs = fs.realpathSync(ws)
  let probe = path.resolve(target)
  while (!fs.existsSync(probe)) {
    const parent = path.dirname(probe)
    if (parent === probe) return false
    probe = parent
  }
  const realProbe = fs.realpathSync(probe)
  return isInside(realWs, realProbe) || realProbe === realWs
}

function resolveSourceDir(ws, value) {
  if (value === undefined || value === null || value === '') return path.join(ws, SCULTA_DEFAULT_SOURCE_DIR)
  if (typeof value !== 'string' || !value.trim()) {
    throw new GameHarnessError('source_dir 必须是非空的相对 workspace 路径', 'INVALID_INPUT')
  }
  if (path.isAbsolute(value.trim())) {
    throw new GameHarnessError('source_dir 必须是相对 workspace 的路径，不能使用绝对路径', 'INVALID_INPUT')
  }
  const resolved = path.resolve(ws, value.trim())
  if (!isInside(ws, resolved)) {
    throw new GameHarnessError('source_dir 不能离开当前 workspace', 'INVALID_INPUT')
  }
  if (!realPathInside(ws, resolved)) {
    throw new GameHarnessError('source_dir 不能通过符号链接离开当前 workspace', 'INVALID_INPUT')
  }
  return resolved
}

function resolveScriptInput(ws, options) {
  const rawRecipe = options.recipe
  if (rawRecipe !== undefined && rawRecipe !== null && typeof rawRecipe !== 'string') {
    throw new GameHarnessError('recipe 必须是内置配方名称字符串', 'INVALID_INPUT')
  }
  const hasRecipe = typeof rawRecipe === 'string' && rawRecipe.trim().length > 0
  const hasInline = typeof options.script === 'string' && options.script.trim().length > 0
  const hasPath = typeof options.script_path === 'string' && options.script_path.trim().length > 0
  const selected = [hasRecipe, hasInline, hasPath].filter(Boolean).length
  if (selected > 1) {
    throw new GameHarnessError('recipe、script 与 script_path 只能三选一', 'INVALID_INPUT')
  }
  if (selected === 0) {
    throw new GameHarnessError('需要提供 recipe（内置配方名）、script（Sculta-Pipe 脚本内容）或 script_path（.sculta 文件路径）', 'INVALID_INPUT')
  }
  if (hasRecipe) {
    const recipe = getScultaRecipe(rawRecipe.trim())
    return {
      content: recipe.content,
      origin: 'recipe',
      sourcePath: recipe.path,
      recipe: recipe.name,
      recipeMeta: {
        name: recipe.name,
        label: recipe.label || recipe.name,
        file: recipe.file,
        category: recipe.category || null,
      },
    }
  }
  if (hasInline) {
    const content = options.script
    if (Buffer.byteLength(content, 'utf8') > MAX_SCRIPT_BYTES) {
      throw new GameHarnessError('Sculta 脚本超过 1 MB，请精简后再生成', 'INVALID_INPUT')
    }
    return { content, origin: 'inline', sourcePath: null }
  }
  const raw = options.script_path.trim()
  const file = path.resolve(ws, raw)
  if (!isInside(ws, file)) {
    throw new GameHarnessError('script_path 必须位于当前 workspace 内（不能使用越界绝对路径或 ../ 逃逸）', 'INVALID_INPUT')
  }
  if (path.extname(file).toLowerCase() !== '.sculta') {
    throw new GameHarnessError('script_path 只接受 .sculta 后缀的 Sculta-Pipe 脚本', 'INVALID_INPUT')
  }
  let stat
  try { stat = fs.statSync(file) } catch {
    throw new GameHarnessError(`找不到 Sculta 脚本文件：${raw}`, 'NOT_FOUND')
  }
  if (!stat.isFile()) throw new GameHarnessError(`Sculta 脚本路径不是文件：${raw}`, 'INVALID_INPUT')
  if (!realPathInside(ws, file)) {
    throw new GameHarnessError('script_path 不能通过符号链接离开当前 workspace', 'INVALID_INPUT')
  }
  if (stat.size > MAX_SCRIPT_BYTES) throw new GameHarnessError('Sculta 脚本超过 1 MB，请精简后再生成', 'INVALID_INPUT')
  let content
  try { content = fs.readFileSync(file, 'utf8') } catch (error) {
    throw new GameHarnessError(`读取 Sculta 脚本失败：${error.message}`, 'INVALID_INPUT')
  }
  if (!content.trim()) throw new GameHarnessError('Sculta 脚本为空', 'INVALID_INPUT')
  return { content, origin: 'file', sourcePath: file }
}

function resolveUnityProject(ws) {
  try {
    const project = readProject(ws)
    if (project?.engine === 'unity') {
      const root = unityProjectPath(project, ws)
      if (fs.existsSync(path.join(root, 'Assets'))) return root
    }
  } catch { /* allow non-initialized workspaces too */ }
  const fallback = path.join(ws, 'UnityProject')
  return fs.existsSync(path.join(fallback, 'Assets')) ? fallback : null
}

function removeDirQuiet(dir) {
  try { fs.rmSync(dir, { recursive: true, force: true }) } catch { /* best effort */ }
}

function unavailableMessage(detection) {
  return [
    `Sculta 不可用：${detection.error || '未找到可用的 sculta 二进制或 npx'}`,
    '推荐二选一：',
    '1) 保持自动方式：调用 game_sculta_generate，工具会使用 npx -y sculta-3d@0.4.7 按需运行（需要 Node/npm 与网络）；',
    `2) 离线/固定安装：从 ${SCULTA_RELEASES_URL} 下载原生 sculta 二进制，加入 PATH，或设置 SCULTA_BIN / 传 sculta_bin。`,
    'Game Harness 不捆绑 Sculta（GPL-3.0-or-later），只调用你环境中的独立程序。',
  ].join('\n')
}

export async function generateWithSculta(options = {}) {
  const ws = resolveWorkspace(options.workspace)
  const sourceDir = resolveSourceDir(ws, options.source_dir)
  const scriptInput = resolveScriptInput(ws, options)
  const requestedName = typeof options.name === 'string' && options.name.trim() ? options.name.trim() : options.name
  const name = validateName(requestedName || scriptInput.recipe || '')
  const detection = detectSculta({ sculta_bin: options.sculta_bin, env: options.env || process.env })
  if (!detection.available) {
    throw new GameHarnessError(unavailableMessage(detection), 'SCULTA_UNAVAILABLE')
  }

  const strict = options.strict !== false
  const preview = options.preview !== false
  const includeGlb = options.include_glb === true
  const importToUnity = options.import_to_unity !== false
  const overwrite = options.overwrite === true
  const timeoutMs = Math.max(5000, Math.min(Number(options.timeout_ms) || 120000, 300000))

  const scriptFinal = path.join(sourceDir, `${name}.sculta`)
  const objFinal = path.join(sourceDir, `${name}.obj`)
  const pngFinal = path.join(sourceDir, `${name}.png`)
  const glbFinal = path.join(sourceDir, `${name}.glb`)
  const reportFinal = path.join(sourceDir, `${name}.sculta-report.json`)
  const unityRoot = importToUnity ? resolveUnityProject(ws) : null
  const unityDestDir = unityRoot ? path.join(unityRoot, 'Assets', 'Art', 'Sculta') : null
  const unityObjFinal = unityDestDir ? path.join(unityDestDir, `${name}.obj`) : null
  const plannedTargets = [
    scriptFinal,
    objFinal,
    reportFinal,
    ...(preview ? [pngFinal] : []),
    ...(includeGlb ? [glbFinal] : []),
    ...(unityObjFinal ? [unityObjFinal] : []),
  ]
  const existingTargets = plannedTargets.filter(file => fs.existsSync(file))
  if (existingTargets.length > 0 && !overwrite) {
    const relative = existingTargets.map(file => relPosix(ws, file)).join('、')
    throw new GameHarnessError(
      `目标文件已存在：${relative}。默认不覆盖已有产物；确认重生成请传 overwrite: true（会先把旧文件备份为同目录 .bak-<时间戳>）。`,
      'SCULTA_TARGET_EXISTS',
    )
  }

  fs.mkdirSync(sourceDir, { recursive: true })
  const tempDir = path.join(sourceDir, `.tmp-${process.pid}-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`)
  fs.mkdirSync(tempDir, { recursive: false })

  try {
    const scriptFile = `${name}.sculta`
    fs.writeFileSync(path.join(tempDir, scriptFile), scriptInput.content, 'utf8')
    const args = ['eval', strict ? '--strict' : '--no-strict', '--json', '--out', `${name}.obj`]
    if (includeGlb) args.push('--out', `${name}.glb`)
    if (preview) args.push('--render', `${name}.png`)
    args.push(scriptFile)

    const run = await runScultaProcess({
      invocation: detection,
      args,
      cwd: tempDir,
      env: options.env || process.env,
      timeoutMs,
    })
    if (run.timedOut) {
      throw new GameHarnessError(`Sculta 生成超时（${timeoutMs} ms）；可提高 timeout_ms 后重试`, 'SCULTA_TIMEOUT')
    }
    if (run.spawnError) {
      throw new GameHarnessError(`无法启动 Sculta：${run.spawnError}`, 'SCULTA_UNAVAILABLE')
    }
    const raw = parseScultaJson(run.stdout)
    if (run.exitCode !== 0 || !raw || raw.ok !== true) {
      const detail = raw?.error || (run.stderr || run.stdout || '').trim().slice(-600) || `exit=${run.exitCode}`
      throw new GameHarnessError(`Sculta 生成失败：${detail}`, 'SCULTA_FAILED')
    }

    const summary = summarizeScultaResult(raw)
    if (summary.part_count === 0) {
      throw new GameHarnessError('Sculta 返回成功但没有任何几何部件', 'SCULTA_FAILED')
    }
    const objTemp = path.join(tempDir, `${name}.obj`)
    if (!fs.existsSync(objTemp) || fs.statSync(objTemp).size === 0) {
      throw new GameHarnessError('Sculta 未写出有效的 OBJ 文件', 'SCULTA_FAILED')
    }

    const warnings = [...summary.warnings]
    if (detection.native_rejected) warnings.push(detection.native_rejected)
    if (preview && !fs.existsSync(path.join(tempDir, `${name}.png`))) warnings.push('Sculta 未生成预览 PNG。')
    if (includeGlb && !fs.existsSync(path.join(tempDir, `${name}.glb`))) warnings.push('Sculta 未生成 GLB 文件。')
    if (summary.watertight === false) warnings.push('存在非水密部件（strict 模式下应已失败；请检查脚本或显式 strict=false）。')

    const backups = []
    const backupStamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
    const backupExisting = targets => {
      for (const target of targets) {
        if (!fs.existsSync(target)) continue
        let backup = `${target}.bak-${backupStamp}`
        let n = 1
        while (fs.existsSync(backup)) backup = `${target}.bak-${backupStamp}-${n++}`
        fs.copyFileSync(target, backup)
        backups.push(backup)
      }
    }
    if (overwrite) {
      backupExisting(plannedTargets)
      const staleTargets = [
        ...(preview ? [] : [pngFinal]),
        ...(includeGlb ? [] : [glbFinal]),
      ].filter(file => fs.existsSync(file))
      if (staleTargets.length > 0) {
        backupExisting(staleTargets)
        for (const stale of staleTargets) fs.rmSync(stale, { force: true })
        warnings.push(`已备份并移除本次未生成的旧产物：${staleTargets.map(file => relPosix(ws, file)).join('、')}`)
      }
    }

    writeFileAtomic(scriptFinal, scriptInput.content)
    fs.copyFileSync(objTemp, objFinal)
    let previewPath = null
    if (preview && fs.existsSync(path.join(tempDir, `${name}.png`))) {
      fs.copyFileSync(path.join(tempDir, `${name}.png`), pngFinal)
      previewPath = pngFinal
    }
    let glbPath = null
    if (includeGlb && fs.existsSync(path.join(tempDir, `${name}.glb`))) {
      fs.copyFileSync(path.join(tempDir, `${name}.glb`), glbFinal)
      glbPath = glbFinal
    }

    let unityObjPath = null
    let unityMeshPath = null
    if (importToUnity) {
      if (unityRoot && unityDestDir && unityObjFinal) {
        fs.mkdirSync(unityDestDir, { recursive: true })
        unityObjPath = unityObjFinal
        fs.copyFileSync(objTemp, unityObjPath)
        unityMeshPath = `Assets/Art/Sculta/${name}.obj`
      } else {
        warnings.push('未找到 UnityProject/Assets；OBJ 只生成在 SourceArt，未复制到 Unity 工程。')
      }
    }

    const result = {
      workspace: ws,
      name,
      source_dir: sourceDir,
      script_path: scriptFinal,
      script_origin: scriptInput.origin,
      script_source_path: scriptInput.sourcePath,
      recipe: scriptInput.recipe || null,
      recipe_label: scriptInput.recipeMeta?.label || null,
      recipe_file: scriptInput.recipeMeta?.file || null,
      obj_path: objFinal,
      preview_path: previewPath,
      glb_path: glbPath,
      report_path: reportFinal,
      unity_obj_path: unityObjPath,
      unity_mesh_path: unityMeshPath,
      backups,
      runner: {
        kind: detection.runner,
        label: detection.label,
        package: detection.runner === 'npx' ? SCULTA_NPM_PACKAGE : null,
        source: detection.source,
      },
      license: SCULTA_LICENSE,
      strict,
      elapsed_ms: raw?.elapsed_ms ?? null,
      summary,
      warnings,
      sculta: raw,
      generated_at: nowIso(),
    }

    const report = {
      generated_at: result.generated_at,
      generator: 'sculta',
      runner: result.runner,
      backups: backups.map(file => relPosix(ws, file)),
      license: SCULTA_LICENSE,
      license_note: 'Sculta 是外部 GPL-3.0-or-later 工具；Game Harness 只调用独立进程，未捆绑其源码或二进制。',
      recipe: result.recipe
        ? {
            name: result.recipe,
            label: result.recipe_label,
            file: `templates/sculta-props/${result.recipe_file}`,
            license: 'MIT',
          }
        : null,
      source_script: relPosix(ws, scriptFinal),
      outputs: {
        obj: relPosix(ws, objFinal),
        png: previewPath ? relPosix(ws, previewPath) : null,
        glb: glbPath ? relPosix(ws, glbPath) : null,
        unity_obj: unityObjPath ? relPosix(ws, unityObjPath) : null,
      },
      summary: { ...summary, sculta: undefined },
      warnings,
      sculta: raw,
    }
    writeFileAtomic(reportFinal, `${JSON.stringify(report, null, 2)}\n`)
    return result
  } finally {
    removeDirQuiet(tempDir)
  }
}

export function formatScultaResult(result) {
  const s = result.summary
  const size = s.parts.find(p => Array.isArray(p.size))?.size
  const lines = []
  lines.push(`Sculta 生成完成：${result.name}`)
  if (result.recipe) lines.push(`配方：${result.recipe_label || result.recipe}（${result.recipe}）· 模板文件 ${result.recipe_file}`)
  lines.push(`调用方式：${result.runner.label}${result.elapsed_ms !== null ? ` · ${result.elapsed_ms} ms` : ''}`)
  lines.push(`几何摘要：部件 ${s.part_count} · 顶点 ${s.verts} · 面 ${s.faces} · 三角 ${s.tris} · 水密 ${s.watertight ? '是' : '否'}${size ? ` · 尺寸 ${size.map(n => Number(n).toFixed(2)).join('×')} m` : ''}`)
  lines.push(`源脚本：${result.script_path}`)
  lines.push(`OBJ：${result.obj_path}`)
  if (result.preview_path) lines.push(`预览 PNG：${result.preview_path}`)
  if (result.glb_path) lines.push(`GLB：${result.glb_path}`)
  lines.push(`诊断 JSON：${result.report_path}`)
  if (result.backups?.length) {
    lines.push(`覆盖前已备份 ${result.backups.length} 个旧文件：`)
    for (const file of result.backups.slice(0, 10)) lines.push(`- ${file}`)
  }
  if (result.unity_mesh_path) {
    lines.push(`Unity 资产：${result.unity_obj_path}`)
    lines.push('下一步建议：先运行 game_art_inspect，再用 game_unity_editor add_object 放入场景，例如：')
    lines.push(`  {"scene_path":"Assets/.../YourScene.unity","name":"${result.name}","mesh_path":"${result.unity_mesh_path}","rotation":[-90,0,0],"add_collider":true}`)
    lines.push('轴向提示：Sculta 默认 Z-up，Unity 为 Y-up；脚本用 align(z, min, 0) 贴地后，绕 X 轴 -90° 可立起并让底面落在 y=0。')
  } else {
    lines.push('Unity：未复制到 Unity 工程（未找到 UnityProject/Assets 或 import_to_unity=false）。')
  }
  lines.push('OBJ 限制：默认不含 UV/法线，适合纯色、扁平/低模硬表面占位与原型；贴图或有机精细模型请用 GLB（需 glTFast/转换）或 Blender/外部导入并做材质配置。')
  if (result.warnings.length) {
    lines.push('提醒：')
    for (const warning of result.warnings.slice(0, 10)) lines.push(`- ${warning}`)
  }
  lines.push(`许可边界：Sculta 为 ${SCULTA_LICENSE} 外部工具；Game Harness 未打包其代码/二进制。${result.recipe ? '本次使用内置模板脚本（MIT 许可，由 Game Harness 编写）。' : ''}生成文件保留在本项目目录，建议在 docs/assets/ASSETS.md 记录来源与许可。`)
  return lines.join('\n')
}
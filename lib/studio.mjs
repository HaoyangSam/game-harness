/**
 * Studio v1：本机 127.0.0.1 上的单页控制台（零第三方依赖，Node 原生 http + 一张静态页）。
 *
 * 面向编程小白：一屏看完「我的游戏 · 第 N 版」、阶段、最新截图（可看上一版）、这一轮改了什么、
 * 三个按钮（试玩 / 回到上一版 / 发给朋友占位）、已确认清单、底部一句话输入框 + 快捷词。
 *
 * HTTP API（全部本机回环）：
 *   GET  /                    单页
 *   GET  /api/state           页面需要的全部状态
 *   GET  /api/snapshots       快照与版本列表
 *   POST /api/snapshots/restore  { seq } 回退到某份快照（文件回到快照时的状态）
 *   POST /api/playtests       { fun, minutes, stuck, bored, wish, note, build_label } 记一次试玩
 *   POST /api/launch          启动打包好的游戏并开始计时
 *   GET  /api/doctor          环境自检（人话）
 *   POST /api/inbox           { text, kind } 底部输入框 / 让 AI 修：写进 .game-harness/studio/inbox.jsonl 交给下一轮
 *   GET  /api/shot?which=latest|previous  截图原图
 */
import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import { spawn } from 'node:child_process'
import { resolveWorkspace, readProject, harnessDir } from './harness.mjs'
import { detectEngines, unityProjectPath } from './engines.mjs'
import { listSnapshots, restoreSnapshot } from './snapshots.mjs'
import { listVersions, listPlaytests, appendPlaytestRecord } from './playtests.mjs'
import { listJobs, readJobLog } from './jobs.mjs'
import { renderStudioPage } from './studio-page.mjs'

export const STUDIO_STAGES = ['刚起步', '能玩了', '有内容了', '好玩了', '可以分享了']
export const STUDIO_SHORTCUTS = ['太难了', '太简单了', '加个新东西', '挺好']

// 只把这些预设的运行当作「能编译 / 测试 / 能打包」的依据（编辑器桥的临时动作不算）。
const RUN_PRESETS = ['unity_compile', 'unity_editmode_tests', 'unity_playmode_tests', 'unity_build_windows']

function errText(error) {
  return error && error.message ? error.message : String(error)
}

function jobTime(job) {
  const t = Date.parse(String((job && (job.finished_at || job.started_at)) || '').replace(/\//g, '-'))
  return Number.isFinite(t) ? t : 0
}

export function studioExePath(workspace, project) {
  return path.join(unityProjectPath(project, workspace), 'Builds', 'Windows', 'GameHarness.exe')
}

/** 找所有能当「游戏画面」的 png：先看 .game-harness/previews，再看 docs/screenshots，按修改时间从新到旧。 */
export function collectScreenshots(workspace) {
  const ws = resolveWorkspace(workspace)
  const roots = [
    path.join(harnessDir(ws), 'previews'),
    path.join(ws, 'docs', 'screenshots'),
  ]
  const found = []
  const walk = (dir, depth) => {
    if (depth > 4) return
    let entries = []
    try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const ent of entries) {
      const abs = path.join(dir, ent.name)
      if (ent.isDirectory()) { walk(abs, depth + 1); continue }
      if (!ent.isFile() || !/\.png$/i.test(ent.name)) continue
      let stat
      try { stat = fs.statSync(abs) } catch { continue }
      found.push({ abs, rel: path.relative(ws, abs).replace(/\\/g, '/'), mtime_ms: stat.mtimeMs })
    }
  }
  for (const root of roots) walk(root, 1)
  found.sort((a, b) => (b.mtime_ms - a.mtime_ms) || b.rel.localeCompare(a.rel))
  return found
}

function inboxFile(ws) {
  return path.join(harnessDir(ws), 'studio', 'inbox.jsonl')
}

function readInboxCount(ws) {
  try {
    return fs.readFileSync(inboxFile(ws), 'utf8').split('\n').filter(line => line.trim()).length
  } catch { return 0 }
}

function appendInbox(ws, text, kind) {
  const file = inboxFile(ws)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const record = { at: new Date().toISOString(), kind: kind || 'say', text }
  fs.appendFileSync(file, `${JSON.stringify(record)}\n`, 'utf8')
  return readInboxCount(ws)
}

function slimPlaytest(pt) {
  if (!pt) return null
  return {
    id: pt.id, seq: pt.seq, created_at: pt.created_at, fun: pt.fun, minutes: pt.minutes,
    stuck: pt.stuck || '', bored: pt.bored || '', wish: pt.wish || '', note: pt.note || '', build_label: pt.build_label || '',
  }
}

function computeStage(project, facts) {
  const gatePassed = id => Array.isArray(project.gates) && project.gates.some(g => g && g.id === id && g.status === 'passed')
  let index = 0
  if (gatePassed('G2') || facts.playable) index = 1
  if (index >= 1 && (gatePassed('G4') || facts.contentReady)) index = 2
  if (index >= 2 && (gatePassed('G3') || facts.goodPlaytests >= 3)) index = 3
  if (gatePassed('G5')) index = 4
  return { index, label: STUDIO_STAGES[index], stages: [...STUDIO_STAGES] }
}

function computeRestoreTarget(versions, snapshots) {
  const hasSnapshot = seq => snapshots.some(item => item.seq === seq)
  if (versions.length >= 2) {
    const prev = versions[versions.length - 2]
    const seq = Number(prev.snapshot_id)
    if (Number.isInteger(seq) && seq >= 1 && hasSnapshot(seq)) return { seq, label: `第 ${prev.seq} 版` }
  }
  if (snapshots.length >= 2) {
    const prev = snapshots[snapshots.length - 2]
    return { seq: prev.seq, label: `存档 ${prev.seq}` }
  }
  return null
}

/** 组装 /api/state 的全部内容。每次请求都重新读盘，保证页面永远看到当前真实状态。 */
export function buildStudioState(workspace, launcher) {
  const ws = resolveWorkspace(workspace)
  const project = readProject(ws)
  const versions = [...listVersions(ws)].sort((a, b) => a.seq - b.seq)
  const version = versions.length ? versions[versions.length - 1] : null
  const playtests = listPlaytests(ws)
  const snapshots = listSnapshots(ws)
  const jobs = listJobs(ws, 60)
  const shots = collectScreenshots(ws)

  const unityProject = unityProjectPath(project, ws)
  const exePath = studioExePath(ws, project)
  const exeExists = fs.existsSync(exePath)
  const contentFile = path.join(unityProject, 'Assets', 'Game', 'Resources', 'survivor-content.json')
  const contentReady = fs.existsSync(contentFile) || fs.existsSync(path.join(unityProject, 'Assets', 'Resources', 'grid-content.json'))

  const runJobs = jobs.filter(job => RUN_PRESETS.includes(job.preset)).sort((a, b) => jobTime(b) - jobTime(a))
  const newestRun = runJobs[0] || null
  const latestTestsJob = runJobs.find(job => (job.preset === 'unity_editmode_tests' || job.preset === 'unity_playmode_tests') && job.tests) || null
  const latestBuildJob = runJobs.find(job => job.preset === 'unity_build_windows') || null

  const tests = latestTestsJob && latestTestsJob.tests
    ? {
        passed: Number(latestTestsJob.tests.passed) || 0,
        failed: Number(latestTestsJob.tests.failed) || 0,
        total: Number(latestTestsJob.tests.total) || 0,
        result: latestTestsJob.tests.result || '',
      }
    : null

  const compileOk = !!newestRun && newestRun.status === 'passed'
  const testsOk = !!tests && tests.total > 0 && tests.failed === 0 && tests.passed === tests.total
  const buildOk = exeExists && (!latestBuildJob || latestBuildJob.status === 'passed')
  const shotOk = shots.length > 0

  const confidence = [
    { key: 'compile', label: '能编译', ok: compileOk },
    { key: 'tests', label: tests ? `测试 ${tests.passed}/${tests.total}` : '测试', ok: testsOk },
    { key: 'build', label: '能打包', ok: buildOk },
    { key: 'shot', label: '截图已看', ok: shotOk },
  ]

  let error = null
  if (newestRun && (newestRun.status === 'failed' || newestRun.status === 'timed_out')) {
    let tail = ''
    try { tail = readJobLog(ws, newestRun.id, 12) } catch { tail = '' }
    const statusText = newestRun.status === 'timed_out' ? '等太久超时了' : '没跑成功'
    error = {
      human: `上次运行${statusText}。多半是代码里有个小错，或者电脑上的环境还没准备好——点“让 AI 修”就行。`,
      detail: `任务 ${newestRun.id} · ${newestRun.label || newestRun.preset} · ${newestRun.status}${newestRun.exit_code === null || newestRun.exit_code === undefined ? '' : ` · exit=${newestRun.exit_code}`}\n${tail || '(没有日志)'}`,
    }
  }

  const lastPt = playtests.length ? playtests[playtests.length - 1] : null
  const prevPt = playtests.length >= 2 ? playtests[playtests.length - 2] : null
  const goodPlaytests = playtests.filter(pt => pt && pt.fun >= 3 && pt.seq >= 1 && versions.some(v => v.seq === pt.seq)).length

  const stage = computeStage(project, { playable: compileOk && buildOk, contentReady, goodPlaytests })
  const restore = computeRestoreTarget(versions, snapshots)
  const launch = launcher ? launcher.view() : { active: false, started_ms: null, finished_ms: null, elapsed_ms: 0, minutes: null, exit_code: null, error: null }

  return {
    ok: true,
    workspace: ws,
    game: { name: project.name || '我的游戏', genre: project.genre || '', core_loop: project.core_loop || '' },
    version: version ? { seq: version.seq, title: version.title, summary: [...version.summary], created_at: version.created_at } : null,
    version_number: version ? version.seq : 0,
    changes: version ? version.summary.slice(0, 3) : [],
    stage,
    last_playtest: slimPlaytest(lastPt),
    playtest_delta: lastPt && prevPt ? lastPt.fun - prevPt.fun : null,
    playtest_count: playtests.length,
    confidence,
    shots: {
      latest: shots[0] ? `/api/shot?which=latest&v=${Math.round(shots[0].mtime_ms)}` : null,
      previous: shots[1] ? `/api/shot?which=previous&v=${Math.round(shots[1].mtime_ms)}` : null,
      count: shots.length,
    },
    restore,
    launch,
    error,
    shortcuts: [...STUDIO_SHORTCUTS],
    inbox_count: readInboxCount(ws),
    facts: { exe_exists: exeExists, content_ready: contentReady, tests, compile_ok: compileOk, build_ok: buildOk, shot_count: shots.length },
  }
}

function createLauncher(workspace, options = {}) {
  const ws = resolveWorkspace(workspace)
  let current = null

  function target() {
    if (options.launchCommand) {
      return { command: options.launchCommand.command, args: options.launchCommand.args || [], label: '测试程序', cwd: ws, isTest: true }
    }
    const project = readProject(ws)
    const exe = studioExePath(ws, project)
    if (!fs.existsSync(exe)) return null
    return { command: exe, args: [], label: exe, cwd: path.dirname(exe), isTest: false }
  }

  function view() {
    if (!current) return { active: false, started_ms: null, finished_ms: null, elapsed_ms: 0, minutes: null, exit_code: null, error: null, label: null }
    const end = current.finished_ms || Date.now()
    const duration = Math.max(0, end - current.started_ms)
    return {
      active: !current.finished_ms,
      started_ms: current.started_ms,
      finished_ms: current.finished_ms || null,
      elapsed_ms: duration,
      minutes: Math.round(duration / 6000) / 10,
      exit_code: current.exit_code,
      error: current.error,
      label: current.label,
    }
  }

  function start() {
    const info = target()
    if (!info) {
      return { ok: false, message: '还没有打包好的游戏可以试玩。先让 AI 打包一次，再来点“试玩”。' }
    }
    if (current && !current.finished_ms && current.child) {
      return { ok: true, already: true, launch: view() }
    }
    const startedMs = Date.now()
    current = { started_ms: startedMs, label: info.label, child: null, finished_ms: null, exit_code: null, error: null }
    try {
      const child = spawn(info.command, info.args, { cwd: info.cwd, stdio: 'ignore' })
      current.child = child
      child.on('error', error => {
        current.error = errText(error)
        current.child = null
        if (!current.finished_ms) current.finished_ms = Date.now()
      })
      child.on('exit', code => {
        current.child = null
        if (!current.finished_ms) current.finished_ms = Date.now()
        current.exit_code = code === null || code === undefined ? null : code
      })
    } catch (error) {
      current.error = errText(error)
      current.finished_ms = Date.now()
    }
    return { ok: true, already: false, launch: view() }
  }

  function stop() {
    if (current && current.child) {
      try { current.child.kill() } catch { /* 已经退出了 */ }
      current.child = null
    }
  }

  return { start, view, stop }
}

function sendJson(res, status, payload) {
  if (res.headersSent) { try { res.end() } catch { /* ignore */ } return }
  const body = JSON.stringify(payload)
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(body)
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = ''
    req.on('data', chunk => {
      raw += chunk
      if (raw.length > 1_000_000) { reject(new Error('请求内容太大了')); req.destroy() }
    })
    req.on('end', () => {
      if (!raw.trim()) { resolve({}); return }
      try {
        const data = JSON.parse(raw)
        resolve(data && typeof data === 'object' && !Array.isArray(data) ? data : {})
      } catch {
        reject(new Error('请求内容不是合法的 JSON'))
      }
    })
    req.on('error', reject)
  })
}

function doctorReport(workspace) {
  const ws = resolveWorkspace(workspace)
  const project = readProject(ws)
  const detection = detectEngines({ projectEditorPath: project.editor_path })
  const unityProject = unityProjectPath(project, ws)
  const versionFile = path.join(unityProject, 'ProjectSettings', 'ProjectVersion.txt')
  const exe = studioExePath(ws, project)
  const unityOk = !!(detection.unity && detection.unity.selected)
  const items = [
    { key: 'node', label: 'Node 环境', ok: true, hint: `Node ${process.version}` },
    { key: 'editor', label: 'Unity 编辑器', ok: unityOk, hint: unityOk ? `${detection.unity.selected.version} · ${detection.unity.selected.path}` : '没找到。请先安装 Unity Hub，并在里面装好 Unity 编辑器' },
    { key: 'project', label: '游戏工程', ok: fs.existsSync(versionFile), hint: fs.existsSync(versionFile) ? unityProject : '工程目录不完整，让 AI 重新搭一次' },
    { key: 'build', label: '能运行的包', ok: fs.existsSync(exe), hint: fs.existsSync(exe) ? exe : '还没打包过，让 AI 打包一次' },
  ]
  return { ok: items.every(item => item.ok), items }
}

async function handleRequest(ctx, req, res) {
  const url = new URL(req.url || '/', 'http://127.0.0.1')
  const pathname = url.pathname
  const method = (req.method || 'GET').toUpperCase()

  if (method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(renderStudioPage())
    return
  }

  if (method === 'GET' && pathname === '/api/state') {
    sendJson(res, 200, buildStudioState(ctx.ws, ctx.launcher))
    return
  }

  if (method === 'GET' && pathname === '/api/snapshots') {
    const snapshots = listSnapshots(ctx.ws).map(item => ({
      seq: item.seq, created_at: item.created_at, reason: item.reason, summary: item.summary || '',
      file_count: item.file_count, bytes: item.bytes, parent: item.parent ?? null,
    }))
    const versions = [...listVersions(ctx.ws)].sort((a, b) => a.seq - b.seq).map(v => ({
      seq: v.seq, title: v.title, summary: v.summary, created_at: v.created_at, snapshot_id: v.snapshot_id, playtest_id: v.playtest_id || null,
    }))
    sendJson(res, 200, { ok: true, snapshots, versions })
    return
  }

  if (method === 'POST' && pathname === '/api/snapshots/restore') {
    const body = await readJsonBody(req)
    const seq = Number(body.seq)
    if (!Number.isInteger(seq) || seq < 1) {
      sendJson(res, 400, { ok: false, message: '要回到哪一版？请给一个正整数编号。' })
      return
    }
    const result = restoreSnapshot(ctx.ws, seq)
    sendJson(res, 200, {
      ok: true,
      restored_seq: seq,
      before_seq: result && result.before ? result.before.seq : null,
      file_count: result ? result.file_count : null,
      message: `已经回到第 ${seq} 版。回退前的内容也自动存了一份，不会丢。`,
    })
    return
  }

  if (method === 'POST' && pathname === '/api/playtests') {
    const body = await readJsonBody(req)
    const before = listPlaytests(ctx.ws)
    const record = appendPlaytestRecord(ctx.ws, {
      fun: body.fun,
      minutes: body.minutes,
      stuck: body.stuck,
      bored: body.bored,
      wish: body.wish,
      note: body.note,
      build_label: body.build_label,
    })
    const prev = before.length ? before[before.length - 1] : null
    sendJson(res, 200, {
      ok: true,
      playtest: record,
      compare: {
        fun_before: prev ? prev.fun : null,
        fun_after: record.fun,
        delta: prev ? record.fun - prev.fun : null,
      },
    })
    return
  }

  if (method === 'POST' && pathname === '/api/launch') {
    const result = ctx.launcher.start()
    sendJson(res, result.ok ? 200 : 409, result)
    return
  }

  if (method === 'GET' && pathname === '/api/doctor') {
    sendJson(res, 200, doctorReport(ctx.ws))
    return
  }

  if (method === 'POST' && pathname === '/api/inbox') {
    const body = await readJsonBody(req)
    const text = String(body.text === undefined || body.text === null ? '' : body.text).trim().slice(0, 2000)
    if (!text) {
      sendJson(res, 400, { ok: false, message: '先说一句想让游戏变成什么样吧。' })
      return
    }
    const kind = body.kind === 'fix' ? 'fix' : 'say'
    const count = appendInbox(ctx.ws, text, kind)
    sendJson(res, 200, { ok: true, count, message: kind === 'fix' ? '已记下：请 AI 先修上次的问题。' : `已记下：${text}` })
    return
  }

  if (method === 'GET' && pathname === '/api/shot') {
    const which = url.searchParams.get('which') === 'previous' ? 1 : 0
    const shots = collectScreenshots(ctx.ws)
    const pick = shots[which]
    if (!pick) {
      sendJson(res, 404, { ok: false, message: '还没有这一张截图' })
      return
    }
    let bytes
    try { bytes = fs.readFileSync(pick.abs) } catch {
      sendJson(res, 404, { ok: false, message: '截图文件不见了' })
      return
    }
    res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' })
    res.end(bytes)
    return
  }

  sendJson(res, 404, { ok: false, message: '没有这个地址' })
}

export function openBrowser(url) {
  try {
    if (process.platform === 'win32') {
      spawn('rundll32', ['url.dll,FileProtocolHandler', url], { stdio: 'ignore', detached: true }).unref()
    } else if (process.platform === 'darwin') {
      spawn('open', [url], { stdio: 'ignore', detached: true }).unref()
    } else {
      spawn('xdg-open', [url], { stdio: 'ignore', detached: true }).unref()
    }
  } catch { /* 打不开浏览器不算错：地址会打印在终端里 */ }
}

/**
 * 启动 studio。options: { port=0, host='127.0.0.1', open=true, launchCommand? }
 * 返回 { url, port, server, close() }。
 */
export async function startStudio(workspace, options = {}) {
  const ws = resolveWorkspace(workspace)
  readProject(ws) // 不是 Game Harness 项目就先报错，别起一个空壳页面
  const host = options.host || '127.0.0.1'
  const port = options.port === undefined || options.port === null ? 0 : Number(options.port)
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error(`端口号不对：${JSON.stringify(options.port)}`)
  const launcher = createLauncher(ws, options)
  const ctx = { ws, launcher }

  const server = http.createServer((req, res) => {
    handleRequest(ctx, req, res).catch(error => {
      sendJson(res, 400, { ok: false, message: errText(error) })
    })
  })

  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, () => resolve())
  })
  const actualPort = server.address().port
  const url = `http://${host}:${actualPort}/`
  if (options.open !== false) openBrowser(url)

  let closed = false
  return {
    url,
    port: actualPort,
    server,
    launchView: () => launcher.view(),
    close: () => new Promise(resolve => {
      if (closed) { resolve(); return }
      closed = true
      launcher.stop()
      if (typeof server.closeAllConnections === 'function') server.closeAllConnections()
      server.close(() => resolve())
    }),
  }
}
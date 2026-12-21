/**
 * Background job runner for long-running engine commands.
 * Each job = one JSON status file + one combined stdout/stderr log file.
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawn } from 'node:child_process'
import { GameHarnessError, jobsDir, resolveWorkspace } from './harness.mjs'

function nowIso() {
  return new Date().toISOString()
}

function newJobId() {
  const stamp = Date.now().toString(36)
  const rand = crypto.randomBytes(2).toString('hex')
  return `job-${stamp}-${rand}`
}

function jobBase(ws, id) {
  return path.join(jobsDir(ws), id)
}

function writeJob(ws, job) {
  const file = `${jobBase(ws, job.id)}.json`
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`
  fs.writeFileSync(tmp, `${JSON.stringify(job, null, 2)}\n`, 'utf8')
  fs.renameSync(tmp, file)
}

export function assertJobId(id) {
  if (typeof id !== 'string' || !/^job-[a-z0-9]{4,40}-[a-f0-9]{4}$/.test(id)) {
    throw new GameHarnessError('无效的 job id', 'INVALID_ID')
  }
  return id
}

function safeEnv(extra) {
  if (!extra || typeof extra !== 'object') return {}
  const out = {}
  for (const [key, value] of Object.entries(extra)) {
    if (typeof value === 'string' && /^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) out[key] = value
  }
  return out
}

export function startJob(workspace, spec) {
  const ws = resolveWorkspace(workspace)
  if (!spec || typeof spec.command !== 'string' || !spec.command) {
    throw new GameHarnessError('任务缺少启动命令', 'INVALID_JOB')
  }
  const args = Array.isArray(spec.args) ? spec.args.map(String) : []
  const id = newJobId()
  const logPath = `${jobBase(ws, id)}.log`
  fs.mkdirSync(path.dirname(logPath), { recursive: true })
  const env = safeEnv(spec.env)
  const job = {
    id,
    preset: spec.preset || 'custom',
    label: spec.label || spec.preset || '后台任务',
    command: spec.command,
    args,
    env_keys: Object.keys(env),
    cwd: spec.cwd ? path.resolve(spec.cwd) : ws,
    status: 'running',
    exit_code: null,
    error: '',
    started_at: nowIso(),
    finished_at: null,
    log_path: logPath,
  }
  writeJob(ws, job)

  const log = fs.createWriteStream(logPath, { flags: 'a' })
  let child
  let settled = false
  const finish = (patch) => {
    if (settled) return
    settled = true
    const next = { ...job, ...patch, finished_at: nowIso() }
    try { writeJob(ws, next) } catch { /* keep original status file if disk failed */ }
    job.status = next.status
    job.exit_code = next.exit_code
    log.end()
  }
  try {
    child = spawn(spec.command, args, {
      cwd: job.cwd,
      env: { ...process.env, ...env },
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  } catch (error) {
    fs.writeFileSync(logPath, `spawn failed: ${error.message}\n`, 'utf8')
    finish({ status: 'failed', error: error.message })
    return job
  }
  child.stdout.on('data', chunk => log.write(chunk))
  child.stderr.on('data', chunk => log.write(chunk))
  child.on('error', error => {
    log.write(`\n[game-harness] process error: ${error.message}\n`)
    finish({ status: 'failed', error: error.message })
  })
  child.on('close', (code, signal) => {
    const exitCode = typeof code === 'number' ? code : null
    const status = exitCode === 0 ? 'passed' : 'failed'
    finish({
      status,
      exit_code: exitCode,
      error: exitCode === 0 ? '' : `exited with ${exitCode ?? signal ?? 'unknown'}`,
    })
  })
  return job
}

export function readJob(workspace, id) {
  const ws = resolveWorkspace(workspace)
  const file = `${jobBase(ws, assertJobId(id))}.json`
  if (!fs.existsSync(file)) throw new GameHarnessError(`找不到任务 ${id}`, 'NOT_FOUND')
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (error) {
    throw new GameHarnessError(`任务状态文件损坏：${error.message}`, 'CORRUPT')
  }
}

export function readJobLog(workspace, id, tail = 80) {
  const ws = resolveWorkspace(workspace)
  assertJobId(id)
  const file = `${jobBase(ws, id)}.log`
  if (!fs.existsSync(file)) return ''
  const count = Number.isInteger(tail) && tail > 0 ? Math.min(tail, 500) : 80
  const lines = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n').split('\n')
  return lines.slice(-count).join('\n')
}

export async function waitForJob(workspace, id, options = {}) {
  const ws = resolveWorkspace(workspace)
  const timeoutMs = options.timeoutMs ?? 120000
  const intervalMs = options.intervalMs ?? 50
  const started = Date.now()
  for (;;) {
    const job = readJob(ws, id)
    if (job.status !== 'running') return job
    if (Date.now() - started > timeoutMs) return job
    await new Promise(resolve => setTimeout(resolve, intervalMs))
  }
}

export function listJobs(workspace, limit = 20) {
  const ws = resolveWorkspace(workspace)
  const dir = jobsDir(ws)
  if (!fs.existsSync(dir)) return []
  const rows = []
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith('.json')) continue
    try {
      rows.push(JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')))
    } catch { /* skip corrupt job files */ }
  }
  rows.sort((a, b) => String(b.started_at || '').localeCompare(String(a.started_at || '')))
  return rows.slice(0, Math.max(1, Math.min(Number(limit) || 20, 200)))
}

export function formatJob(job) {
  const lines = [
    `job: ${job.id} · ${job.label}`,
    `预设: ${job.preset} · 状态: ${job.status}${job.exit_code === null ? '' : ` · exit=${job.exit_code}`}`,
    `开始: ${job.started_at}${job.finished_at ? ` · 结束: ${job.finished_at}` : ''}`,
    `日志: ${job.log_path}`,
  ]
  if (job.error) lines.push(`错误: ${job.error}`)
  return lines.join('\n')
}
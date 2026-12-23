/**
 * Background job runner for long-running engine commands.
 * Each job = one JSON status file + one combined stdout/stderr log file.
 * Supports pid tracking, cancellation, timeout, per-job test XML and locks.
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { GameHarnessError, jobsDir, resolveWorkspace } from './harness.mjs'
import { signJobRecord, sha256File } from './ledger.mjs'

const RUNNER_PATH = fileURLToPath(new URL('./job-runner.mjs', import.meta.url))

function nowIso() {
  return new Date().toISOString()
}

export function newJobId() {
  const stamp = Date.now().toString(36)
  const rand = crypto.randomBytes(2).toString('hex')
  return `job-${stamp}-${rand}`
}

function jobBase(ws, id) {
  return path.join(jobsDir(ws), id)
}

function renameWithRetry(from, to) {
  const deadline = Date.now() + 2000
  for (;;) {
    try {
      fs.renameSync(from, to)
      return
    } catch (error) {
      if (!['EPERM', 'EBUSY', 'EACCES'].includes(error?.code) || Date.now() >= deadline) {
        try { fs.unlinkSync(from) } catch { /* ignore */ }
        throw error
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20)
    }
  }
}

function writeJob(ws, job) {
  const file = `${jobBase(ws, job.id)}.json`
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`
  fs.writeFileSync(tmp, `${JSON.stringify(signJobRecord(job), null, 2)}\n`, 'utf8')
  renameWithRetry(tmp, file)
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

function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error?.code === 'EPERM'
  }
}

function lockFile(ws, key) {
  const hash = crypto.createHash('sha1').update(String(key)).digest('hex').slice(0, 16)
  return path.join(path.dirname(jobsDir(ws)), 'locks', `${hash}.lock`)
}

function readLock(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}

function lockIsActive(ws, lock) {
  if (!lock) return false
  if (pidAlive(lock.pid)) return true
  const started = Date.parse(lock.started_at || '')
  const young = Number.isFinite(started) && (Date.now() - started) < 30000
  if (lock.job_id) {
    try {
      const job = readJob(ws, lock.job_id)
      if (job.status !== 'running') return false
      if (pidAlive(job.pid)) return true
      if (job.pid) return false
      // Job JSON written but pid not recorded yet: treat as active only briefly.
      return young
    } catch {
      // Tiny window between writing the lock and the job JSON; treat as active briefly.
      return young
    }
  }
  return false
}

function acquireLock(ws, key, jobId, label) {
  const file = lockFile(ws, key)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const fd = fs.openSync(file, 'wx')
      try {
        fs.writeSync(fd, `${JSON.stringify({ key, job_id: jobId, pid: null, label, started_at: nowIso() }, null, 2)}\n`)
      } finally {
        fs.closeSync(fd)
      }
      return { file, key, jobId }
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error
      const existing = readLock(file)
      if (lockIsActive(ws, existing)) {
        const pidText = existing?.pid ? `（pid ${existing.pid}）` : ''
        throw new GameHarnessError(
          `启动互斥：${key} 已有正在运行的任务 ${existing?.job_id || '未知'}${pidText}；请等待完成或调用 game_job_cancel 取消后再启动`,
          'JOB_LOCKED',
        )
      }
      try { fs.unlinkSync(file) } catch { /* race with another releaser */ }
    }
  }
  throw new GameHarnessError(`无法获取启动锁：${key}`, 'JOB_LOCKED')
}


function releaseLock(ws, key, jobId) {
  if (!key) return
  const file = lockFile(ws, key)
  const current = readLock(file)
  if (current && current.job_id !== jobId) return
  try { fs.unlinkSync(file) } catch { /* already released */ }
}

function killPidTree(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false
  if (!pidAlive(pid)) return false
  if (process.platform === 'win32') {
    const result = spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], {
      windowsHide: true,
      stdio: 'ignore',
    })
    return result.status === 0
  }
  try {
    process.kill(-pid, 'SIGKILL')
    return true
  } catch {
    try { process.kill(pid, 'SIGKILL'); return true } catch { return false }
  }
}

function readJobFile(file, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return fallback
  }
}

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
}

export function startJob(workspace, spec) {
  const ws = resolveWorkspace(workspace)
  if (!spec || typeof spec.command !== 'string' || !spec.command) {
    throw new GameHarnessError('任务缺少启动命令', 'INVALID_JOB')
  }
  const id = newJobId()
  const args = (Array.isArray(spec.args) ? spec.args.map(String) : [])
    .map(arg => arg.replaceAll('{{jobId}}', id))
  const testResultsPath = spec.test_results_path
    ? path.resolve(ws, String(spec.test_results_path).replaceAll('{{jobId}}', id))
    : ''
  const logPath = `${jobBase(ws, id)}.log`
  const specFile = `${jobBase(ws, id)}.spec.json`
  const env = safeEnv(spec.env)
  const timeoutRaw = Number(spec.timeout_ms)
  const timeoutMs = Number.isFinite(timeoutRaw) && timeoutRaw > 0 ? Math.trunc(timeoutRaw) : null
  const lockKey = typeof spec.lock === 'string' && spec.lock.trim() ? spec.lock.trim() : ''

  let lock = null
  if (lockKey) lock = acquireLock(ws, lockKey, id, spec.label || spec.preset || '后台任务')

  const jobFile = `${jobBase(ws, id)}.json`
  const cwd = spec.cwd ? path.resolve(spec.cwd) : ws
  const job = {
    id,
    preset: spec.preset || 'custom',
    label: spec.label || spec.preset || '后台任务',
    command: spec.command,
    args,
    env_keys: Object.keys(env),
    cwd,
    status: 'running',
    exit_code: null,
    error: '',
    pid: null,
    timeout_ms: timeoutMs,
    lock_key: lockKey,
    test_results_path: testResultsPath,
    tests: null,
    cancel_requested: false,
    cancel_requested_at: null,
    started_at: nowIso(),
    finished_at: null,
    log_path: logPath,
  }
  try {
    fs.mkdirSync(path.dirname(logPath), { recursive: true })
    writeJob(ws, job)
    fs.writeFileSync(specFile, `${JSON.stringify({
      id,
      jobFile,
      logPath,
      command: job.command,
      args,
      cwd,
      timeoutMs,
      preset: job.preset,
      testResultsPath,
      lockFile: lock?.file || '',
      lockKey,
    }, null, 2)}\n`, 'utf8')
  } catch (error) {
    try { fs.unlinkSync(specFile) } catch { /* not written */ }
    if (lock) releaseLock(ws, lockKey, id)
    throw error
  }

  let runner
  let runnerError = null
  try {
    runner = spawn(process.execPath, [RUNNER_PATH, ws, id], {
      cwd: ws,
      env: { ...process.env, ...env },
      detached: true,
      windowsHide: true,
      stdio: 'ignore',
    })
  } catch (error) {
    runnerError = error
  }

  if (runner) {
    runner.on('error', error => {
      runnerError = error
      const latest = readJobFile(jobFile, job) || job
      if (latest.status === 'running' && !latest.pid) {
        const failed = {
          ...latest,
          status: 'failed',
          exit_code: null,
          error: `job runner failed: ${error.message}`,
          finished_at: nowIso(),
        }
        try { writeJob(ws, failed) } catch { /* ignore */ }
      }
      releaseLock(ws, lockKey, id)
    })
    runner.unref()
  }

  // The supervisor publishes the child pid (usually within a few dozen ms).
  const POLL_MS = 20
  const START_WAIT_MS = 5000
  const waitStarted = Date.now()
  let latest = job
  for (;;) {
    latest = readJobFile(jobFile, job) || job
    if (latest.pid || latest.status !== 'running' || runnerError) break
    if (Date.now() - waitStarted >= START_WAIT_MS) break
    sleepSync(POLL_MS)
  }
  if (latest.status === 'running' && !latest.pid) {
    if (runner && Number.isInteger(runner.pid)) killPidTree(runner.pid)
    const failed = {
      ...latest,
      status: 'failed',
      exit_code: null,
      error: `job runner did not start: ${runnerError?.message || `no pid within ${START_WAIT_MS} ms`}`,
      finished_at: nowIso(),
    }
    try { writeJob(ws, failed) } catch { /* ignore */ }
    try { fs.unlinkSync(specFile) } catch { /* runner may have consumed it */ }
    releaseLock(ws, lockKey, id)
    return failed
  }
  return latest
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

export async function cancelJob(workspace, id, options = {}) {
  const ws = resolveWorkspace(workspace)
  const job = readJob(ws, id)
  if (job.status !== 'running') return job
  const at = nowIso()
  const requested = { ...job, cancel_requested: true, cancel_requested_at: at }
  writeJob(ws, requested)
  const killed = killPidTree(job.pid)
  const timeoutMs = Math.max(200, Math.min(Number(options.timeoutMs) || 2500, 10000))
  const started = Date.now()
  for (;;) {
    const current = readJob(ws, id)
    if (current.status !== 'running') return current
    if (Date.now() - started >= timeoutMs) break
    await new Promise(resolve => setTimeout(resolve, 80))
  }
  const current = readJob(ws, id)
  if (current.status === 'running' && (!pidAlive(job.pid) || !killed)) {
    const next = {
      ...current,
      status: 'cancelled',
      exit_code: current.exit_code ?? null,
      error: 'cancelled by user',
      tests: current.tests || null,
      log_sha256: sha256File(current.log_path || `${jobBase(ws, id)}.log`),
      finished_at: nowIso(),
    }
    writeJob(ws, next)
    if (current.lock_key) releaseLock(ws, current.lock_key, id)
    return next
  }
  return current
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
    // Runner specs are transient (<id>.spec.json); crashed runners can leave them behind.
    if (!name.endsWith('.json') || name.endsWith('.spec.json')) continue
    try {
      const job = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'))
      if (!job || typeof job !== 'object' || typeof job.id !== 'string' || typeof job.status !== 'string') continue
      if (`${job.id}.json` !== name) continue
      rows.push(job)
    } catch { /* skip corrupt job files */ }
  }
  rows.sort((a, b) => String(b.started_at || '').localeCompare(String(a.started_at || '')))
  return rows.slice(0, Math.max(1, Math.min(Number(limit) || 20, 200)))
}

export function formatJob(job) {
  const lines = [
    `job: ${job.id} · ${job.label}`,
    `预设: ${job.preset} · 状态: ${job.status}${job.exit_code === null || job.exit_code === undefined ? '' : ` · exit=${job.exit_code}`}`,
    `开始: ${job.started_at}${job.finished_at ? ` · 结束: ${job.finished_at}` : ''}`,
    `进程: pid ${job.pid || '未启动'}${job.timeout_ms ? ` · 超时 ${Math.round(job.timeout_ms / 1000)}s` : ''}`,
    `日志: ${job.log_path}`,
  ]
  if (job.cancel_requested && job.status === 'running') lines.push('取消: 已请求，等待进程退出')
  if (job.tests) {
    lines.push(`测试: ${job.tests.passed}/${job.tests.total} 通过${job.tests.failed ? `，${job.tests.failed} 失败` : ''}${job.tests.skipped ? `，${job.tests.skipped} 跳过` : ''} · result=${job.tests.result || 'unknown'}`)
  }
  if (job.error) lines.push(`错误: ${job.error}`)
  return lines.join('\n')
}
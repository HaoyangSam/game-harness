/**
 * Detached job supervisor. One process per background job so the CLI or MCP
 * server that started it can exit without killing the job, and so status,
 * timeout, cancellation and lock release are still recorded.
 */
import fs from 'node:fs'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { parseNUnitXml, testPresetInfo } from './unity-parsers.mjs'
import { signJobRecord, sha256File, sha256Text } from './ledger.mjs'

const [ws, id] = process.argv.slice(2)
if (!ws || !id) process.exit(2)

const jobsDir = path.join(ws, '.game-harness', 'jobs')
const jobFile = path.join(jobsDir, `${id}.json`)
const specFile = path.join(jobsDir, `${id}.spec.json`)

function readJson(file, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return fallback
  }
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

function writeJob(job) {
  const tmp = `${jobFile}.${process.pid}.tmp`
  fs.writeFileSync(tmp, `${JSON.stringify(signJobRecord(job), null, 2)}\n`, 'utf8')
  renameWithRetry(tmp, jobFile)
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

function releaseLock(spec) {
  if (!spec?.lockFile) return
  const current = readJson(spec.lockFile, null)
  if (current && current.job_id !== id) return
  try { fs.unlinkSync(spec.lockFile) } catch { /* already released */ }
}

const spec = readJson(specFile, null)
try { fs.unlinkSync(specFile) } catch { /* runner owns the spec now */ }
if (!spec) process.exit(0)

let job = readJson(jobFile, null)
if (!job) process.exit(0)

let logFd = null
let child = null
let settled = false
let timedOut = false
let cancelHandled = false
let timer = null
let forceTimer = null
let cancelTimer = null
let cancelPoll = null
let errorTimer = null

function appendLog(text) {
  try {
    if (logFd !== null) fs.writeSync(logFd, text)
    else fs.appendFileSync(spec.logPath, text)
  } catch { /* logging is best effort */ }
}

function compactTests() {
  const presetInfo = testPresetInfo(spec.preset)
  if (!presetInfo || !spec.testResultsPath) return null
  if (!fs.existsSync(spec.testResultsPath)) return null
  try {
    const xmlText = fs.readFileSync(spec.testResultsPath, 'utf8')
    const parsed = parseNUnitXml(xmlText)
    if (!parsed) return null
    return {
      total: parsed.total,
      passed: parsed.passed,
      failed: parsed.failed,
      skipped: parsed.skipped,
      inconclusive: parsed.inconclusive,
      result: parsed.result || '',
      duration: parsed.duration || '',
      platform: parsed.platform || '',
      xml_path: spec.testResultsPath,
      xml_sha256: sha256Text(xmlText),
    }
  } catch {
    return null
  }
}

function finish(patch) {
  if (settled) return
  settled = true
  if (timer) clearTimeout(timer)
  if (forceTimer) clearTimeout(forceTimer)
  if (cancelTimer) clearTimeout(cancelTimer)
  if (cancelPoll) clearInterval(cancelPoll)
  if (errorTimer) clearTimeout(errorTimer)
  if (logFd !== null) {
    try { fs.closeSync(logFd) } catch { /* ignore */ }
    logFd = null
  }
  const latest = readJson(jobFile, job) || job
  const wasCancelled = patch.status !== 'passed' && Boolean(latest.cancel_requested || job.cancel_requested || latest.status === 'cancelled')
  const finalStatus = wasCancelled ? 'cancelled' : patch.status
  const finalError = wasCancelled ? 'cancelled by user' : (patch.error || '')
  const next = {
    ...job,
    ...latest,
    ...patch,
    status: finalStatus,
    error: finalError,
    tests: compactTests(),
    log_sha256: sha256File(spec.logPath),
    finished_at: new Date().toISOString(),
  }
  try { writeJob(next) } catch { /* keep going so the lock is still released */ }
  releaseLock(spec)
  process.exit(0)
}

function updateJob(mutator) {
  const latest = readJson(jobFile, job) || job
  const next = mutator(latest) || latest
  writeJob(next)
  job = next
  return next
}

function updateLockPid(pid) {
  if (!spec.lockFile) return
  const current = readJson(spec.lockFile, null)
  if (!current || current.job_id !== id) return
  try {
    fs.writeFileSync(spec.lockFile, `${JSON.stringify({ ...current, pid }, null, 2)}\n`, 'utf8')
  } catch { /* best effort */ }
}

function requestCancel() {
  if (cancelHandled || settled) return
  cancelHandled = true
  appendLog(`\n[game-harness] cancel requested; terminating pid ${job.pid || 'unknown'}\n`)
  killPidTree(job.pid)
  cancelTimer = setTimeout(() => {
    finish({ status: 'cancelled', exit_code: null, error: 'cancelled by user' })
  }, 1200)
}

process.on('uncaughtException', error => {
  appendLog(`\n[game-harness] job runner error: ${error?.message || String(error)}\n`)
  finish({ status: 'failed', exit_code: null, error: `runner error: ${error?.message || String(error)}` })
})

const initial = readJson(jobFile, job) || job
if (initial.status !== 'running' || initial.cancel_requested) {
  releaseLock(spec)
  process.exit(0)
}

try {
  logFd = fs.openSync(spec.logPath, 'a')
} catch (error) {
  finish({ status: 'failed', exit_code: null, error: `cannot open job log: ${error.message}` })
}

try {
  child = spawn(spec.command, Array.isArray(spec.args) ? spec.args : [], {
    cwd: spec.cwd,
    env: { ...process.env },
    windowsHide: true,
    detached: process.platform !== 'win32',
    stdio: ['ignore', logFd, logFd],
  })
} catch (error) {
  appendLog(`\n[game-harness] spawn failed: ${error.message}\n`)
  finish({ status: 'failed', exit_code: null, error: error.message })
}

const pid = Number.isInteger(child.pid) && child.pid > 0 ? child.pid : null
if (pid) job = { ...job, pid }

// Attach listeners before publishing pid so a very fast exit/cancel cannot race them.
child.on('error', error => {
  appendLog(`\n[game-harness] process error: ${error.message}\n`)
  finish({ status: 'failed', exit_code: null, error: error.message })
})

child.on('close', (code, signal) => {
  const exitCode = typeof code === 'number' ? code : null
  if (timedOut) {
    finish({ status: 'timed_out', exit_code: exitCode, error: `timeout after ${spec.timeoutMs} ms` })
    return
  }
  const status = exitCode === 0 ? 'passed' : 'failed'
  finish({
    status,
    exit_code: exitCode,
    error: exitCode === 0 ? '' : `exited with ${exitCode ?? signal ?? 'unknown'}`,
  })
})

cancelPoll = setInterval(() => {
  if (settled) return
  const latest = readJson(jobFile, job) || job
  if (latest.cancel_requested || latest.status === 'cancelled') requestCancel()
}, 100)

if (pid) {
  if (spec.timeoutMs) {
    timer = setTimeout(() => {
      if (settled) return
      timedOut = true
      appendLog(`\n[game-harness] job timeout after ${spec.timeoutMs} ms; terminating pid ${pid}\n`)
      killPidTree(pid)
      forceTimer = setTimeout(() => {
        finish({ status: 'timed_out', exit_code: null, error: `timeout after ${spec.timeoutMs} ms` })
      }, 3000)
    }, spec.timeoutMs)
  }

  updateJob(latest => ({ ...latest, pid }))
  updateLockPid(pid)
} else {
  // Spawn failed; the 'error' event normally fires immediately, this is a safety net.
  errorTimer = setTimeout(() => {
    finish({ status: 'failed', exit_code: null, error: 'process failed to start' })
  }, 1500)
}
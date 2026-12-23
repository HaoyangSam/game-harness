/**
 * Tamper-evident job ledger helpers.
 *
 * Job records are signed with an HMAC key kept outside the workspace
 * (~/.game-harness/ledger.key by default) and bind the log / test XML digests.
 * This blocks hand-written job JSON and post-hoc edits of workspace artifacts.
 * It is NOT an OS privilege boundary: any process running as the same OS user
 * can read the key file, so a hostile local shell could still re-sign records.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'

const INTEGRITY_ALG = 'hmac-sha256'

export function ledgerKeyPath() {
  if (process.env.GAME_HARNESS_LEDGER_KEY_FILE) return path.resolve(process.env.GAME_HARNESS_LEDGER_KEY_FILE)
  return path.join(os.homedir(), '.game-harness', 'ledger.key')
}

let cachedKey = null
let cachedKeyPath = ''

export function loadOrCreateLedgerKey() {
  const file = ledgerKeyPath()
  if (cachedKey && cachedKeyPath === file) return cachedKey
  try {
    const existing = fs.readFileSync(file, 'utf8').trim()
    if (/^[a-f0-9]{64}$/i.test(existing)) {
      cachedKey = Buffer.from(existing, 'hex')
      cachedKeyPath = file
      return cachedKey
    }
  } catch { /* create below */ }
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const generated = crypto.randomBytes(32)
  try {
    const fd = fs.openSync(file, 'wx', 0o600)
    try {
      fs.writeSync(fd, `${generated.toString('hex')}\n`)
    } finally {
      fs.closeSync(fd)
    }
    cachedKey = generated
  } catch (error) {
    if (error?.code !== 'EEXIST') throw error
    const existing = fs.readFileSync(file, 'utf8').trim()
    if (!/^[a-f0-9]{64}$/i.test(existing)) {
      throw new Error(`账本密钥文件损坏：${file}`)
    }
    cachedKey = Buffer.from(existing, 'hex')
  }
  cachedKeyPath = file
  return cachedKey
}

function bodyOf(job) {
  const body = { ...job }
  delete body.integrity
  return body
}

function signatureFor(body) {
  return crypto.createHmac('sha256', loadOrCreateLedgerKey()).update(JSON.stringify(body)).digest('hex')
}

export function signJobRecord(job) {
  const body = bodyOf(job)
  return {
    ...body,
    integrity: {
      alg: INTEGRITY_ALG,
      value: signatureFor(body),
    },
  }
}

export function verifyJobRecord(job) {
  if (!job || typeof job !== 'object') return { valid: false, reason: 'missing' }
  const integrity = job.integrity
  if (!integrity || integrity.alg !== INTEGRITY_ALG || typeof integrity.value !== 'string' || !/^[a-f0-9]{64}$/i.test(integrity.value)) {
    return { valid: false, reason: 'unsigned' }
  }
  let expected
  try {
    expected = signatureFor(bodyOf(job))
  } catch (error) {
    return { valid: false, reason: 'key_error', error: error.message }
  }
  const given = Buffer.from(integrity.value, 'hex')
  const want = Buffer.from(expected, 'hex')
  if (given.length !== want.length || !crypto.timingSafeEqual(given, want)) {
    return { valid: false, reason: 'mismatch' }
  }
  return { valid: true }
}

export function sha256File(file) {
  try {
    return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
  } catch {
    return null
  }
}

export function sha256Text(text) {
  return crypto.createHash('sha256').update(String(text), 'utf8').digest('hex')
}

export const LEDGER_INTEGRITY_ALG = INTEGRITY_ALG
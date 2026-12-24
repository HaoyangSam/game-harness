/**
 * Evidence verification: every task/gate evidence claim must point at a real
 * passed job, and optional numeric claims must match the job's recorded facts.
 *
 * Reads jobs/<id>.json, the job log and the per-job NUnit XML directly so it
 * has no dependency on the job runner (avoids circular imports).
 */
import fs from 'node:fs'
import path from 'node:path'
import { parseNUnitXml, isPassingTestSummary, testPresetInfo, testPlatformMatches } from './unity-parsers.mjs'
import { verifyJobRecord, sha256File, sha256Text } from './ledger.mjs'

const JOB_ID_RE = /job-[a-z0-9]{4,40}-[a-f0-9]{4}/g
const VALID_JOB_ID_RE = /^job-[a-z0-9]{4,40}-[a-f0-9]{4}$/

function evidenceError(message, code) {
  const error = new Error(message)
  error.name = 'GameHarnessError'
  error.code = code
  return error
}

function nowIso() {
  return new Date().toISOString()
}

function readJsonFile(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (error) {
    throw evidenceError(`无法读取任务记录 ${file}：${error.message}`, 'EVIDENCE_JOB_CORRUPT')
  }
}

function testResultsPathFor(ws, job) {
  if (job.test_results_path) return path.resolve(ws, job.test_results_path)
  const info = testPresetInfo(job.preset)
  const prefix = info?.resultsPrefix || 'editmode'
  return path.join(ws, '.game-harness', 'test-results', `${prefix}-${job.id}.xml`)
}

export function extractJobIds(text) {
  const ids = [...String(text || '').matchAll(JOB_ID_RE)].map(m => m[0])
  return [...new Set(ids)]
}

function parseNumericClaims(text) {
  const source = String(text || '')
  const ratioClaims = []
  const namedClaims = []
  const exitClaims = []
  const ratioPatterns = [
    /(\d+)\s*\/\s*(\d+)\s*(?:通过|passed|pass)/gi,
    /(?:通过|passed|pass|EditMode|PlayMode|测试|用例)\s*[:：]?\s*(\d+)\s*\/\s*(\d+)/gi,
  ]
  for (const re of ratioPatterns) {
    for (const m of source.matchAll(re)) {
      ratioClaims.push({ passed: Number(m[1]), total: Number(m[2]), raw: m[0] })
    }
  }
  const namedPatterns = [
    { key: 'passed', re: /(?:passed|通过)\s*[=:：]\s*(\d+)/gi },
    { key: 'failed', re: /(?:failed|失败)\s*[=:：]\s*(\d+)/gi },
    { key: 'skipped', re: /(?:skipped|跳过)\s*[=:：]\s*(\d+)/gi },
    { key: 'inconclusive', re: /(?:inconclusive|不确定)\s*[=:：]\s*(\d+)/gi },
    { key: 'total', re: /(?:total|总计|总数|共)\s*[=:：]\s*(\d+)/gi },
  ]
  for (const { key, re } of namedPatterns) {
    for (const m of source.matchAll(re)) {
      namedClaims.push({ key, value: Number(m[1]), raw: m[0] })
    }
  }
  for (const m of source.matchAll(/\bexit(?:_code)?\s*[=:：]?\s*(-?\d+)/gi)) {
    exitClaims.push({ value: Number(m[1]), raw: m[0] })
  }
  return { ratioClaims, namedClaims, exitClaims }
}

function matchesTestClaims(tests, claims) {
  for (const claim of claims.ratioClaims) {
    if (claim.passed === tests.passed && claim.total === tests.total) continue
    return false
  }
  for (const claim of claims.namedClaims) {
    if (tests[claim.key] !== claim.value) return false
  }
  return true
}

function claimMismatchMessage(claims, checks) {
  const testChecks = checks.filter(c => c.tests)
  const actual = testChecks.length
    ? testChecks.map(c => `${c.job_id}: passed=${c.tests.passed}/${c.tests.total}, failed=${c.tests.failed}, skipped=${c.tests.skipped}, inconclusive=${c.tests.inconclusive}`).join('；')
    : '引用的 job 不是有效的 EditMode/PlayMode 测试任务（无测试 XML/测试数）'
  const claimed = [
    ...claims.ratioClaims.map(c => c.raw.trim()),
    ...claims.namedClaims.map(c => c.raw.trim()),
  ].join('；') || '（无）'
  return `evidence 的测试数与任务证据不一致：声明 ${claimed}；实际 ${actual}`
}

export function verifyEvidence(workspace, rawText, options = {}) {
  const ws = path.resolve(workspace)
  const text = typeof rawText === 'string' ? rawText.trim() : ''
  if (!text) throw evidenceError('evidence 不能为空', 'EVIDENCE_REQUIRED')
  let notBeforeMs = null
  if (options.after !== undefined && options.after !== null && String(options.after).trim()) {
    notBeforeMs = Date.parse(String(options.after))
    if (!Number.isFinite(notBeforeMs)) {
      throw evidenceError(`无效的证据时效基准时间：${options.after}`, 'INVALID_INPUT')
    }
  }

  const jobIds = extractJobIds(text)
  if (jobIds.length === 0) {
    const mentionsJob = /\bjob-[A-Za-z0-9-]+/i.test(text)
    throw evidenceError(
      mentionsJob
        ? 'evidence 里的 job id 格式无效；必须引用 .game-harness/jobs/*.json 中的真实 job id（格式 job-xxxx-xxxx）'
        : 'evidence 必须包含真实 job id（例如 job-mxxx-1a2b）；自由文本不能作为通过证据',
      'EVIDENCE_JOB_REQUIRED',
    )
  }

  const checks = []
  const claims = parseNumericClaims(text)
  for (const jobId of jobIds) {
    if (!VALID_JOB_ID_RE.test(jobId)) {
      throw evidenceError(`无效的 job id：${jobId}`, 'EVIDENCE_JOB_REQUIRED')
    }
    const jobFile = path.join(ws, '.game-harness', 'jobs', `${jobId}.json`)
    if (!fs.existsSync(jobFile)) {
      throw evidenceError(`evidence 引用的任务 ${jobId} 不存在（找不到 jobs/${jobId}.json）`, 'EVIDENCE_JOB_NOT_FOUND')
    }
    const job = readJsonFile(jobFile)
    if (job.id !== jobId) {
      throw evidenceError(`任务记录 ${jobId} 的 id 字段不一致（${job.id}）`, 'EVIDENCE_JOB_CORRUPT')
    }
    const signature = verifyJobRecord(job)
    if (!signature.valid) {
      if (signature.reason === 'unsigned') {
        throw evidenceError(`任务记录 ${jobId} 没有账本签名（或来自旧版本），不能作为通过证据；请重新运行任务`, 'EVIDENCE_JOB_UNSIGNED')
      }
      if (signature.reason === 'key_error') {
        throw evidenceError(`无法校验任务记录 ${jobId} 的账本签名：${signature.error}`, 'EVIDENCE_JOB_UNSIGNED')
      }
      throw evidenceError(`任务记录 ${jobId} 的账本签名不匹配（文件被改动或伪造），拒绝作为通过证据`, 'EVIDENCE_JOB_SIGNATURE_INVALID')
    }
    if (notBeforeMs !== null) {
      const startedMs = Date.parse(job.started_at || '')
      if (!Number.isFinite(startedMs) || startedMs < notBeforeMs) {
        const label = options.afterLabel ? `${options.afterLabel}（${options.after}）` : String(options.after)
        throw evidenceError(
          `任务 ${jobId} 开始于 ${job.started_at || '未知'}，早于 ${label}；历史任务不能给之后的任务/项目检查点当证据，请重新运行`,
          'EVIDENCE_JOB_STALE',
        )
      }
    }
    if (job.status !== 'passed') {
      throw evidenceError(`evidence 引用的任务 ${jobId} 状态为 ${job.status}，不是 passed`, 'EVIDENCE_JOB_NOT_PASSED')
    }
    if (job.exit_code !== 0) {
      throw evidenceError(`evidence 引用的任务 ${jobId} exit_code=${job.exit_code}，不是 0`, 'EVIDENCE_JOB_EXIT_NONZERO')
    }
    const logPath = job.log_path && fs.existsSync(job.log_path)
      ? job.log_path
      : path.join(ws, '.game-harness', 'jobs', `${jobId}.log`)
    if (!fs.existsSync(logPath)) {
      throw evidenceError(`任务 ${jobId} 缺少日志文件，不能作为通过证据`, 'EVIDENCE_LOG_MISSING')
    }
    const logStat = fs.statSync(logPath)
    if (!logStat.isFile() || logStat.size === 0) {
      throw evidenceError(`任务 ${jobId} 的日志为空，缺少可核对证据`, 'EVIDENCE_LOG_EMPTY')
    }
    if (typeof job.log_sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(job.log_sha256)) {
      throw evidenceError(`任务 ${jobId} 缺少日志摘要 log_sha256，无法核对日志是否被改动；请重新运行任务`, 'EVIDENCE_LOG_UNVERIFIED')
    }
    if (sha256File(logPath) !== job.log_sha256.toLowerCase()) {
      throw evidenceError(`任务 ${jobId} 的日志与任务记录里的 log_sha256 不一致（日志被改动），拒绝通过`, 'EVIDENCE_LOG_MODIFIED')
    }

    let tests = null
    const testInfo = testPresetInfo(job.preset)
    if (testInfo) {
      const xmlPath = testResultsPathFor(ws, job)
      if (!fs.existsSync(xmlPath)) {
        throw evidenceError(`任务 ${jobId} 是 ${testInfo.platform} 测试任务，但缺少本任务的测试结果 XML（${path.basename(xmlPath)}），未验证不能作为通过证据`, 'EVIDENCE_TESTS_MISSING')
      }
      const xmlText = fs.readFileSync(xmlPath, 'utf8')
      const recordedXmlHash = job.tests && typeof job.tests.xml_sha256 === 'string' ? job.tests.xml_sha256.toLowerCase() : ''
      if (!/^[a-f0-9]{64}$/.test(recordedXmlHash)) {
        throw evidenceError(`任务 ${jobId} 缺少测试 XML 摘要 xml_sha256，无法核对测试结果是否被改动；请重新运行任务`, 'EVIDENCE_TESTS_UNVERIFIED')
      }
      if (sha256Text(xmlText) !== recordedXmlHash) {
        throw evidenceError(`任务 ${jobId} 的测试 XML 与任务记录里的 xml_sha256 不一致（XML 被改动），拒绝通过`, 'EVIDENCE_TESTS_MODIFIED')
      }
      let parsed
      try {
        parsed = parseNUnitXml(xmlText)
      } catch (error) {
        throw evidenceError(`任务 ${jobId} 的测试 XML 无法解析：${error.message}`, 'EVIDENCE_TESTS_CORRUPT')
      }
      if (!testPlatformMatches(parsed, job.preset)) {
        throw evidenceError(`任务 ${jobId} 的测试 XML 平台为 ${parsed.platform}，不是 ${testInfo.platform}；拒绝作为 ${job.preset} 通过证据`, 'EVIDENCE_TESTS_PLATFORM_MISMATCH')
      }
      if (!isPassingTestSummary(parsed)) {
        throw evidenceError(`任务 ${jobId} 的测试 XML 不是全部通过（total=${parsed.total}, passed=${parsed.passed}, failed=${parsed.failed}, skipped=${parsed.skipped}, inconclusive=${parsed.inconclusive}, result=${parsed.result || 'unknown'}）`, 'EVIDENCE_TESTS_NOT_PASSED')
      }
      if (job.tests) {
        const recorded = job.tests
        const same = recorded.total === parsed.total
          && recorded.passed === parsed.passed
          && recorded.failed === parsed.failed
          && recorded.skipped === parsed.skipped
          && (recorded.result || '') === (parsed.result || '')
        if (!same) {
          throw evidenceError(`任务 ${jobId} 的 jobs/${jobId}.json 测试数与 XML 不一致（可能被修改），拒绝通过`, 'EVIDENCE_TESTS_MISMATCH')
        }
      }
      tests = {
        total: parsed.total,
        passed: parsed.passed,
        failed: parsed.failed,
        skipped: parsed.skipped,
        inconclusive: parsed.inconclusive,
        result: parsed.result || 'Passed',
        platform: parsed.platform || testInfo.platform,
        xml_path: xmlPath,
      }
    }

    checks.push({
      job_id: jobId,
      preset: job.preset,
      status: job.status,
      exit_code: job.exit_code,
      started_at: job.started_at || '',
      finished_at: job.finished_at || '',
      log_path: logPath,
      tests,
    })
  }

  for (const claim of claims.exitClaims) {
    if (!checks.some(check => check.exit_code === claim.value)) {
      throw evidenceError(`evidence 声明的 ${claim.raw.trim()} 与任务记录不一致（实际 exit_code=0）`, 'EVIDENCE_CLAIM_MISMATCH')
    }
  }
  const hasTestClaims = claims.ratioClaims.length > 0 || claims.namedClaims.length > 0
  if (hasTestClaims) {
    const testChecks = checks.filter(check => check.tests)
    if (testChecks.length === 0) {
      throw evidenceError(claimMismatchMessage(claims, checks), 'EVIDENCE_CLAIM_NO_TESTS')
    }
    if (!testChecks.some(check => matchesTestClaims(check.tests, claims))) {
      throw evidenceError(claimMismatchMessage(claims, checks), 'EVIDENCE_CLAIM_MISMATCH')
    }
  }

  return {
    text,
    job_ids: jobIds,
    checks,
    claims,
    verified_at: nowIso(),
  }
}

export function formatVerifiedEvidence(verified) {
  if (!verified || !Array.isArray(verified.checks)) return ''
  return verified.checks.map(check => {
    const tests = check.tests ? ` ${check.tests.passed}/${check.tests.total} tests` : ''
    return `verified job ${check.job_id}: ${check.status} exit=${check.exit_code}${tests}`
  }).join('; ')
}
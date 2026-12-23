/**
 * Structured diagnostics for Unity batch jobs.
 * Parses editor logs and NUnit XML into compact, actionable records so any
 * model can read file/line errors and failed test names without scanning logs.
 *
 * Evidence rules:
 * - A test job without its own per-job XML is "unverified" -> ok=false.
 * - Missing logs / build marker / test counts never count as passed.
 */
import fs from 'node:fs'
import path from 'node:path'
import { GameHarnessError, resolveWorkspace } from './harness.mjs'
import { readJob, listJobs, readJobLog } from './jobs.mjs'
import { parseUnityLog, parseNUnitXml, isPassingTestSummary, testPresetInfo, testPlatformMatches } from './unity-parsers.mjs'

export { parseUnityLog, parseNUnitXml }

function readLogTail(file, maxBytes = 4 * 1024 * 1024) {
  try {
    const stat = fs.statSync(file)
    if (stat.size <= maxBytes) return fs.readFileSync(file, 'utf8')
    const fd = fs.openSync(file, 'r')
    try {
      const buffer = Buffer.alloc(maxBytes)
      fs.readSync(fd, buffer, 0, maxBytes, stat.size - maxBytes)
      return buffer.toString('utf8')
    } finally {
      fs.closeSync(fd)
    }
  } catch {
    return ''
  }
}

function testResultsPathFor(ws, job) {
  if (job.test_results_path) return path.resolve(ws, job.test_results_path)
  const info = testPresetInfo(job.preset)
  const prefix = info?.resultsPrefix || 'editmode'
  return path.join(ws, '.game-harness', 'test-results', `${prefix}-${job.id}.xml`)
}

function parseBuildScenes(rawLog) {
  const match = String(rawLog || '').match(/\[GameHarness\] Windows build scenes \((\d+)\):\s*([^\r\n]*)/)
  if (!match) return null
  const declared = Number(match[1])
  const scenes = match[2].split(',').map(item => item.trim()).filter(Boolean)
  return { declared, scenes }
}

function parseContentSignal(rawLog) {
  const text = String(rawLog || '')
  const fallback = text.match(/\[GameHarness\] grid-content-fallback id=([^\s]+)(?: reason=([^\r\n]+))?/)
  if (fallback) {
    return { status: 'fallback', id: fallback[1], reason: (fallback[2] || '').trim() }
  }
  const loaded = text.match(/\[GameHarness\] grid-content-loaded id=([^\s]+)(?: schemaVersion=(\d+))?(?: source=([^\s]+))?/)
  if (loaded) {
    return { status: 'loaded', id: loaded[1], schemaVersion: loaded[2] ? Number(loaded[2]) : null, source: loaded[3] || 'resources' }
  }
  const smoke = text.match(/\[GameHarness\] (?:smoke-ok|rollball-smoke-ok)[^\r\n]*\bcontent=([^\s]+)(?:[^\r\n]*\bcontentSource=([^\s]+))?/)
  if (smoke) {
    const source = smoke[2] || ''
    const fallbackSource = /default|fallback|missing/i.test(source)
    return { status: fallbackSource ? 'fallback' : 'loaded', id: smoke[1], source: source || 'unknown' }
  }
  return null
}

export function diagnoseUnityJob(workspace, jobId, options = {}) {
  const ws = resolveWorkspace(workspace)
  let job
  if (jobId) {
    job = readJob(ws, jobId)
  } else {
    const latest = listJobs(ws, 1)
    if (!latest.length) throw new GameHarnessError('还没有可诊断的后台任务', 'NOT_FOUND')
    job = latest[0]
  }

  const logPath = job.log_path && fs.existsSync(job.log_path) ? job.log_path : ''
  const rawLog = logPath ? readLogTail(logPath) : readJobLog(ws, job.id, 500)
  const parsed = parseUnityLog(rawLog)
  const content = parseContentSignal(rawLog)
  const buildScenes = parseBuildScenes(rawLog)
  const reasons = []

  let tests = null
  let testsXmlPath = ''
  const testInfo = testPresetInfo(job.preset)
  if (options.includeTests !== false && testInfo) {
    testsXmlPath = testResultsPathFor(ws, job)
    if (!fs.existsSync(testsXmlPath)) {
      reasons.push(`缺少本任务的测试结果 XML（${path.basename(testsXmlPath)}），测试未验证`)
    } else {
      try {
        const xml = fs.readFileSync(testsXmlPath, 'utf8')
        tests = parseNUnitXml(xml)
        if (!testPlatformMatches(tests, job.preset)) {
          reasons.push(`测试 XML 平台为 ${tests.platform}，不是 ${testInfo.platform}`)
        }
        if (!isPassingTestSummary(tests)) {
          if (tests.total <= 0) reasons.push('测试 XML 没有有效测试用例，测试未验证')
          else if (tests.failed > 0) reasons.push(`测试有 ${tests.failed} 个失败`)
          else if (tests.skipped > 0 || tests.inconclusive > 0) reasons.push(`测试有跳过/不确定项（skipped=${tests.skipped}, inconclusive=${tests.inconclusive}），未全部验证`)
          else if (tests.passed !== tests.total) reasons.push(`通过数 ${tests.passed} 与总数 ${tests.total} 不一致`)
          else if (tests.result && !/^passed$/i.test(String(tests.result))) reasons.push(`测试结果 result=${tests.result} 不是 Passed`)
        }
        if (job.tests) {
          const recorded = job.tests
          const same = recorded.total === tests.total
            && recorded.passed === tests.passed
            && recorded.failed === tests.failed
            && recorded.skipped === tests.skipped
            && (recorded.result || '') === (tests.result || '')
          if (!same) reasons.push('jobs/*.json 中的测试数与 XML 不一致')
        }
      } catch (error) {
        tests = null
        reasons.push(`测试 XML 无法解析：${error.message}`)
      }
    }
  }

  const exitCode = typeof job.exit_code === 'number' ? job.exit_code : null
  if (job.status !== 'passed') reasons.push(`job 状态为 ${job.status}，不是 passed`)
  if (exitCode !== 0) reasons.push(`exit_code=${exitCode}，不是 0`)
  if (!rawLog.trim()) reasons.push('日志为空，缺少可核对证据')
  if (parsed.compileErrors.length > 0) reasons.push(`存在 ${parsed.compileErrors.length} 个编译错误`)
  if (parsed.genericErrors.length > 0) reasons.push(`存在 ${parsed.genericErrors.length} 条失败信号`)
  if (job.preset === 'unity_build_windows') {
    if (!/\[GameHarness\] Windows build succeeded:/i.test(rawLog)) reasons.push('日志缺少 Windows 构建成功标记')
    if (!buildScenes || buildScenes.scenes.length === 0) {
      reasons.push('日志缺少实际打包场景清单（Windows build scenes）')
    } else if (buildScenes.declared !== buildScenes.scenes.length) {
      reasons.push(`打包场景清单数量不一致（声明 ${buildScenes.declared}，实际列出 ${buildScenes.scenes.length}）`)
    }
  }
  if (content?.status === 'fallback') {
    reasons.push(`内容回退到内置默认（id=${content.id}${content.reason ? `，${content.reason}` : ''}）`)
  }
  if (testInfo && !tests) {
    // reasons already include missing/corrupt XML; keep explicit for clarity.
    if (!reasons.some(reason => /测试/.test(reason))) reasons.push('测试未验证')
  }

  const testsPass = Boolean(testInfo) && isPassingTestSummary(tests) && testPlatformMatches(tests, job.preset)
  const ok = job.status === 'passed'
    && exitCode === 0
    && Boolean(rawLog.trim())
    && parsed.compileErrors.length === 0
    && parsed.genericErrors.length === 0
    && (!testInfo || testsPass)
    && (job.preset !== 'unity_build_windows' || (
      /\[GameHarness\] Windows build succeeded:/i.test(rawLog)
      && buildScenes
      && buildScenes.scenes.length > 0
      && buildScenes.declared === buildScenes.scenes.length
    ))
    && content?.status !== 'fallback'

  return {
    job: {
      id: job.id,
      preset: job.preset,
      label: job.label,
      status: job.status,
      exit_code: exitCode,
      test_platform: testInfo?.platform || '',
      started_at: job.started_at,
      finished_at: job.finished_at,
      log_path: job.log_path || '',
      test_results_path: testsXmlPath || job.test_results_path || '',
    },
    ok,
    verified: ok,
    reasons: [...new Set(reasons)],
    compileErrors: parsed.compileErrors,
    warnings: parsed.warnings.slice(0, 20),
    genericErrors: parsed.genericErrors,
    tests,
    content,
    buildScenes,
    testRunLine: parsed.testRunLine,
    logTail: rawLog.split('\n').slice(-20).join('\n'),
  }
}

export function formatDiagnosis(diag) {
  const lines = []
  const statusLabel = diag.ok ? '通过' : (diag.job.status === 'running' ? '运行中/未验证' : '未通过/未验证')
  lines.push(`诊断：${statusLabel} · job ${diag.job.id} · ${diag.job.preset} · ${diag.job.status}${diag.job.exit_code === null ? '' : ` (exit=${diag.job.exit_code})`}`)
  if (diag.reasons?.length) {
    lines.push(`未通过/未验证原因：${diag.reasons.join('；')}`)
  }
  if (diag.compileErrors.length) {
    lines.push(`编译错误（${diag.compileErrors.length}）：`)
    for (const err of diag.compileErrors) {
      const loc = err.file ? `${err.file}(${err.line},${err.column})` : '（无文件位置）'
      lines.push(`- ${loc} ${err.code ? `[${err.code}] ` : ''}${err.message}`)
    }
  } else {
    lines.push('编译错误：0')
  }
  const testLabel = diag.job.test_platform || testPresetInfo(diag.job.preset)?.platform || 'EditMode'
  if (diag.tests) {
    const t = diag.tests
    const passText = isPassingTestSummary(t) && testPlatformMatches(t, diag.job.preset) ? '通过' : '未全部通过/未验证'
    lines.push(`${testLabel} 测试：${t.passed}/${t.total} ${passText}${t.failed ? `，${t.failed} 失败` : ''}${t.skipped ? `，${t.skipped} 跳过` : ''}${t.inconclusive ? `，${t.inconclusive} 不确定` : ''} · result=${t.result || 'unknown'}`)
    for (const failure of t.failures) {
      lines.push(`- 失败：${failure.fullname || failure.name}${failure.message ? ` — ${failure.message.replace(/\s+/g, ' ').slice(0, 300)}` : ''}`)
      for (const top of failure.stackTop) lines.push(`  ${top}`)
    }
  } else if (testPresetInfo(diag.job.preset)) {
    lines.push(`${testLabel} 测试：未验证（缺少或无法解析本任务的测试结果 XML）`)
  }
  if (diag.buildScenes) {
    lines.push(`打包场景（${diag.buildScenes.scenes.length}）：${diag.buildScenes.scenes.join(', ')}`)
  }
  if (diag.content) {
    const c = diag.content
    if (c.status === 'loaded') {
      lines.push(`内容：id=${c.id}${c.schemaVersion ? ` · schemaVersion=${c.schemaVersion}` : ''} · 来源 ${c.source || 'resources'}`)
    } else {
      lines.push(`内容：回退内置默认 id=${c.id}${c.reason ? ` · ${c.reason}` : ''}${c.source ? ` · 来源 ${c.source}` : ''}`)
    }
  }
  if (diag.genericErrors.length) {
    lines.push(`其他错误信号（${diag.genericErrors.length}）：`)
    for (const line of diag.genericErrors.slice(0, 8)) lines.push(`- ${line}`)
  }
  if (diag.warnings.length) {
    lines.push(`编译警告（前 ${diag.warnings.length} 条）：`)
    for (const warn of diag.warnings.slice(0, 5)) {
      lines.push(`- ${warn.file || '?'}(${warn.line || 0}) [${warn.code}] ${warn.message}`)
    }
  }
  lines.push(`日志：${diag.job.log_path || '（无）'}`)
  if (diag.job.test_results_path) lines.push(`测试结果：${diag.job.test_results_path}`)
  return lines.join('\n')
}
/**
 * Structured diagnostics for Unity batch jobs.
 * Parses editor logs and NUnit XML into compact, actionable records so any
 * model can read file/line errors and failed test names without scanning logs.
 */
import fs from 'node:fs'
import path from 'node:path'
import { GameHarnessError, resolveWorkspace } from './harness.mjs'
import { readJob, listJobs, readJobLog } from './jobs.mjs'

function decodeXml(value) {
  return String(value || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      try { return String.fromCodePoint(parseInt(hex, 16)) } catch { return '' }
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      try { return String.fromCodePoint(Number(dec)) } catch { return '' }
    })
}

function attr(raw, name) {
  const match = new RegExp(`${name}="([^"]*)"`).exec(raw)
  return match ? decodeXml(match[1]) : ''
}

export function parseUnityLog(text) {
  const source = String(text || '').replace(/\r\n/g, '\n')
  const lines = source.split('\n')
  const compileErrors = []
  const warnings = []
  const seen = new Set()
  const genericPatterns = [
    /Scripts have compiler errors/i,
    /\[GameHarness\][^\n]*(?:failed|error)/i,
    /Build (?:completed|finished) with a result of ['"]?Failed/i,
    /Aborting batchmode due to failure/i,
    /Execution of method .* failed/i,
    /Error building Player:/i,
  ]
  const genericErrors = []
  const fileErrorRe = /^\s*([^\n]*?\.(?:cs|asmdef))\((\d+),(\d+)\):\s*(error|warning)\s+([A-Z]+\d+):\s*(.+?)\s*$/
  const bareErrorRe = /^\s*(?:error|Error):\s+(.+?)\s*$/
  const bareCompilerRe = /^\s*(error\s+[A-Z]+\d+:\s*.+?)\s*$/

  for (const line of lines) {
    const fileMatch = fileErrorRe.exec(line)
    if (fileMatch) {
      const entry = {
        file: fileMatch[1].trim(),
        line: Number(fileMatch[2]),
        column: Number(fileMatch[3]),
        code: fileMatch[5],
        message: fileMatch[6].trim(),
      }
      if (fileMatch[4] === 'error') {
        const key = `${entry.file}:${entry.line}:${entry.column}:${entry.code}:${entry.message}`
        if (!seen.has(key)) { seen.add(key); compileErrors.push(entry) }
      } else {
        const warnKey = `warn:${entry.file}:${entry.line}:${entry.column}:${entry.code}:${entry.message}`
        if (!seen.has(warnKey)) { seen.add(warnKey); warnings.push(entry) }
      }
      continue
    }
    const compilerMatch = bareCompilerRe.exec(line)
    if (compilerMatch) {
      const entry = { file: '', line: 0, column: 0, code: '', message: compilerMatch[1].trim() }
      const key = `bare:${entry.message}`
      if (!seen.has(key)) { seen.add(key); compileErrors.push(entry) }
      continue
    }
    if (genericPatterns.some(re => re.test(line))) {
      const trimmed = line.trim()
      if (trimmed && !genericErrors.includes(trimmed)) genericErrors.push(trimmed)
      continue
    }
    if (bareErrorRe.test(line) && /error CS\d+|error:|Build failed|not found/i.test(line)) {
      const trimmed = line.trim()
      if (trimmed && !genericErrors.includes(trimmed)) genericErrors.push(trimmed)
    }
  }

  const testRunLine = lines.find(line => /Test run (?:completed|finished)|Test Runner.*(?:passed|failed)/i.test(line)) || ''
  return {
    compileErrors,
    warnings,
    genericErrors,
    testRunLine: testRunLine.trim(),
    hasCompilerErrors: compileErrors.length > 0 || genericErrors.some(line => /compiler errors/i.test(line)),
  }
}

export function parseNUnitXml(xml) {
  const source = String(xml || '')
  const runMatch = /<test-run\b([^>]*)>/i.exec(source)
  const summary = {
    total: 0,
    passed: 0,
    failed: 0,
    skipped: 0,
    inconclusive: 0,
    result: '',
    duration: '',
    failures: [],
  }
  if (runMatch) {
    const attrs = runMatch[1]
    summary.total = Number(attr(attrs, 'total')) || 0
    summary.passed = Number(attr(attrs, 'passed')) || 0
    summary.failed = Number(attr(attrs, 'failed')) || 0
    summary.skipped = Number(attr(attrs, 'skipped')) || 0
    summary.inconclusive = Number(attr(attrs, 'inconclusive')) || 0
    summary.result = attr(attrs, 'result')
    summary.duration = attr(attrs, 'duration')
  }
  const caseRe = /<test-case\b([^>]*?)(?:\/>|>([\s\S]*?)<\/test-case>)/gi
  let match
  while ((match = caseRe.exec(source))) {
    const attrs = match[1]
    const body = match[2] || ''
    const result = attr(attrs, 'result')
    if (result !== 'Failed' && result !== 'Error') continue
    const failureBlock = /<failure>([\s\S]*?)<\/failure>/i.exec(body)
    const messageMatch = /<message>([\s\S]*?)<\/message>/i.exec(failureBlock?.[1] || '')
    const stackMatch = /<stack-trace>([\s\S]*?)<\/stack-trace>/i.exec(failureBlock?.[1] || '')
    const stackLines = decodeXml(stackMatch?.[1] || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean)
    summary.failures.push({
      name: attr(attrs, 'name'),
      fullname: attr(attrs, 'fullname'),
      result,
      message: decodeXml(messageMatch?.[1] || '').trim(),
      stackTop: stackLines.slice(0, 3),
    })
  }
  if (!runMatch && summary.total === 0) {
    // Some NUnit outputs omit <test-run>; count test-case results directly.
    const cases = [...source.matchAll(/<test-case\b([^>]*)>/gi)]
    if (cases.length > 0) {
      summary.total = cases.length
      for (const item of cases) {
        const result = attr(item[1], 'result')
        if (result === 'Passed') summary.passed += 1
        else if (result === 'Failed' || result === 'Error') summary.failed += 1
        else if (result === 'Skipped') summary.skipped += 1
        else summary.inconclusive += 1
      }
      summary.result = summary.failed > 0 ? 'Failed' : 'Passed'
    }
  }
  return summary
}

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

  let tests = null
  const xmlPath = path.join(ws, '.game-harness', 'test-results', 'editmode.xml')
  if (options.includeTests !== false && job.preset === 'unity_editmode_tests' && fs.existsSync(xmlPath)) {
    try {
      const started = new Date(job.started_at || 0).getTime()
      const modified = fs.statSync(xmlPath).mtimeMs
      if (!Number.isFinite(started) || modified >= started - 2000) {
        tests = parseNUnitXml(fs.readFileSync(xmlPath, 'utf8'))
      }
    } catch {
      tests = null
    }
  }

  const exitCode = typeof job.exit_code === 'number' ? job.exit_code : null
  const ok = job.status === 'passed' && parsed.compileErrors.length === 0 && (!tests || tests.failed === 0)
  return {
    job: {
      id: job.id,
      preset: job.preset,
      label: job.label,
      status: job.status,
      exit_code: exitCode,
      started_at: job.started_at,
      finished_at: job.finished_at,
      log_path: job.log_path || '',
    },
    ok,
    compileErrors: parsed.compileErrors,
    warnings: parsed.warnings.slice(0, 20),
    genericErrors: parsed.genericErrors,
    tests,
    testRunLine: parsed.testRunLine,
    logTail: rawLog.split('\n').slice(-20).join('\n'),
  }
}

export function formatDiagnosis(diag) {
  const lines = []
  const statusLabel = diag.ok ? '通过' : '失败'
  lines.push(`诊断：${statusLabel} · job ${diag.job.id} · ${diag.job.preset} · ${diag.job.status}${diag.job.exit_code === null ? '' : ` (exit=${diag.job.exit_code})`}`)
  if (diag.compileErrors.length) {
    lines.push(`编译错误（${diag.compileErrors.length}）：`)
    for (const err of diag.compileErrors) {
      const loc = err.file ? `${err.file}(${err.line},${err.column})` : '（无文件位置）'
      lines.push(`- ${loc} ${err.code ? `[${err.code}] ` : ''}${err.message}`)
    }
  } else {
    lines.push('编译错误：0')
  }
  if (diag.tests) {
    const t = diag.tests
    lines.push(`EditMode 测试：${t.passed}/${t.total} 通过${t.failed ? `，${t.failed} 失败` : ''}${t.skipped ? `，${t.skipped} 跳过` : ''} · result=${t.result || 'unknown'}`)
    for (const failure of t.failures) {
      lines.push(`- 失败：${failure.fullname || failure.name}${failure.message ? ` — ${failure.message.replace(/\s+/g, ' ').slice(0, 300)}` : ''}`)
      for (const top of failure.stackTop) lines.push(`  ${top}`)
    }
  } else if (diag.job.preset === 'unity_editmode_tests') {
    lines.push('EditMode 测试：未找到本次任务的 test-results XML')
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
  return lines.join('\n')
}
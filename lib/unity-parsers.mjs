/**
 * Pure parsers for Unity batch logs and NUnit XML.
 * Kept dependency-free so jobs, diagnostics and evidence verification can share them.
 */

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
  let platform = ''
  for (const property of source.matchAll(/<property\b([^>]*?)\/?>/gi)) {
    if (attr(property[1], 'name') === 'platform') {
      platform = attr(property[1], 'value')
      break
    }
  }
  summary.platform = platform
  return summary
}

export const TEST_PRESET_INFO = Object.freeze({
  unity_editmode_tests: Object.freeze({ platform: 'EditMode', resultsPrefix: 'editmode', label: 'EditMode 测试' }),
  unity_playmode_tests: Object.freeze({ platform: 'PlayMode', resultsPrefix: 'playmode', label: 'PlayMode 测试' }),
})

export function testPresetInfo(preset) {
  return TEST_PRESET_INFO[preset] || null
}

export function testPlatformMatches(tests, preset) {
  const info = testPresetInfo(preset)
  if (!info || !tests || !tests.platform) return true
  return String(tests.platform).toLowerCase() === info.platform.toLowerCase()
}

export function isPassingTestSummary(tests) {
  if (!tests || typeof tests !== 'object') return false
  if (tests.total <= 0) return false
  if (tests.failed !== 0 || tests.skipped !== 0 || tests.inconclusive !== 0) return false
  if (tests.passed !== tests.total) return false
  if (tests.result && !/^passed$/i.test(String(tests.result))) return false
  return true
}
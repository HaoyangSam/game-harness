/**
 * REA reference-analysis adapter.
 *
 * Scope: static evidence extraction from JavaScript applications the caller is
 * authorized to analyze. The output is an evidence digest (module boundaries,
 * function locations, static unknowns, limitations) that an agent turns into a
 * behavior spec and acceptance tests. It never copies reference source/assets
 * into the target project and is not a bypass/DRM tool.
 */
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { GameHarnessError, resolveWorkspace } from './harness.mjs'

// Verified on this host (Windows 10 LTSC, Node 22.23.2): 6.5.0+ fails the
// Windows native DACL self-test, while 6.0.0 completes JS application analysis.
// Override with GAME_HARNESS_REA_PACKAGE after re-running `rea doctor` locally.
export const REA_PACKAGE = 'rea-agents@6.0.0'

export function resolveReaPackage(env = process.env) {
  const override = env && typeof env.GAME_HARNESS_REA_PACKAGE === 'string' ? env.GAME_HARNESS_REA_PACKAGE.trim() : ''
  return override || REA_PACKAGE
}

function isInside(parent, child) {
  const rel = path.relative(parent, child)
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
}

function slugOf(referencePath) {
  const base = path.basename(referencePath).replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '')
  return base || 'reference'
}

function writeFileAtomic(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`
  fs.writeFileSync(tmp, content, 'utf8')
  fs.renameSync(tmp, file)
}

function resolveNpxInvocation(env) {
  const override = env.GAME_HARNESS_NPX_CLI
  if (typeof override === 'string' && override.trim()) {
    if (!fs.existsSync(override.trim())) {
      throw new GameHarnessError(`GAME_HARNESS_NPX_CLI 不存在：${override}`, 'REA_UNAVAILABLE')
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
    'REA_UNAVAILABLE',
  )
}

export function runReaProcess({ args, cwd, env = process.env, timeoutMs = 180000 }) {
  return new Promise((resolve) => {
    let invocation
    try {
      invocation = resolveNpxInvocation(env)
    } catch (error) {
      resolve({ exitCode: null, stdout: '', stderr: '', timedOut: false, spawnError: error.message, errorCode: error.code })
      return
    }
    const child = spawn(invocation.command, [...invocation.prefixArgs, ...args], {
      cwd,
      env: { ...env, npm_config_update_notifier: 'false' },
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    const out = []
    const err = []
    let timedOut = false
    let spawnError = ''
    const timer = setTimeout(() => {
      timedOut = true
      try { child.kill() } catch { /* process may already be gone */ }
    }, Math.max(1000, Number(timeoutMs) || 180000))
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

function observationsOf(node) {
  return Array.isArray(node?.observations) ? node.observations.filter(o => o && typeof o === 'object') : []
}

function nodeLabel(node) {
  for (const obs of observationsOf(node)) {
    if (typeof obs.label === 'string' && obs.label) return obs.label
  }
  return node?.node_id || '?'
}

function extractFiles(graph) {
  const files = new Set()
  for (const node of graph.nodes || []) {
    if (node?.kind !== 'javascript-asset' && node?.kind !== 'artifact') continue
    for (const obs of observationsOf(node)) {
      const p = obs?.properties?.path
      if (typeof p === 'string' && p) files.add(p)
    }
  }
  return [...files].sort()
}

function extractFunctions(semanticGraph) {
  const rows = []
  const seen = new Set()
  for (const node of semanticGraph?.nodes || []) {
    if (node?.kind !== 'function') continue
    const name = node?.properties?.name
    if (typeof name !== 'string' || !name) continue
    const loc = node?.evidence?.location?.value
    const file = typeof loc?.source === 'string' ? loc.source : '?'
    const lineStart = Number.isInteger(loc?.start?.line) ? loc.start.line : null
    const lineEnd = Number.isInteger(loc?.end?.line) ? loc.end.line : null
    const key = `${name}\u0000${file}\u0000${lineStart}`
    if (seen.has(key)) continue
    seen.add(key)
    rows.push({ name, file, line_start: lineStart, line_end: lineEnd })
  }
  return rows.sort((a, b) => a.file.localeCompare(b.file) || (a.line_start || 0) - (b.line_start || 0))
}

function extractDependencies(graph) {
  const labels = new Map()
  for (const node of graph.nodes || []) labels.set(node.node_id, nodeLabel(node))
  const byKey = new Map()
  for (const edge of graph.edges || []) {
    if (edge?.relation !== 'imports') continue
    const props = edge.properties || {}
    const specifier = typeof props.specifier === 'string' ? props.specifier : ''
    if (!specifier) continue
    const from = labels.get(edge.source_node_id) || '?'
    const resolved = typeof props.resolved_path === 'string' && props.resolved_path ? props.resolved_path : null
    const key = `${from}\u0000${specifier}\u0000${resolved || ''}`
    if (!byKey.has(key)) byKey.set(key, { from, specifier, resolved, names: new Set() })
    const entry = byKey.get(key)
    if (typeof props.imported_name === 'string' && props.imported_name && props.imported_name !== '*') {
      entry.names.add(props.imported_name)
    }
  }
  return [...byKey.values()]
    .map(entry => ({
      from: entry.from,
      specifier: entry.specifier,
      resolved: entry.resolved,
      names: [...entry.names].sort(),
    }))
    .sort((a, b) => a.from.localeCompare(b.from) || a.specifier.localeCompare(b.specifier))
}

function extractExports(graph) {
  const labels = new Map()
  for (const node of graph.nodes || []) labels.set(node.node_id, nodeLabel(node))
  const rows = []
  const seen = new Set()
  for (const edge of graph.edges || []) {
    if (edge?.relation !== 'exposes') continue
    const from = labels.get(edge.source_node_id) || '?'
    const name = edge.properties?.exported_name
    if (typeof name !== 'string' || !name) continue
    const key = `${from}\u0000${name}`
    if (seen.has(key)) continue
    seen.add(key)
    rows.push({ from, name })
  }
  return rows.sort((a, b) => a.from.localeCompare(b.from) || a.name.localeCompare(b.name))
}

function extractUnknowns(semanticGraph) {
  const byKey = new Map()
  for (const unknown of semanticGraph?.unknowns || []) {
    const family = typeof unknown?.family === 'string' ? unknown.family : 'unknown'
    const reason = typeof unknown?.reason === 'string' ? unknown.reason : 'unknown'
    const key = `${family}\u0000${reason}`
    byKey.set(key, (byKey.get(key) || 0) + 1)
  }
  return [...byKey.entries()]
    .map(([key, count]) => {
      const [family, reason] = key.split('\u0000')
      return { family, reason, count }
    })
    .sort((a, b) => b.count - a.count || a.family.localeCompare(b.family) || a.reason.localeCompare(b.reason))
}

function extractStats(evidence, files, functions, unknowns) {
  const stats = evidence?.normalized_result?.statistics || {}
  return {
    relevant_files: Number.isInteger(stats.relevant_files) ? stats.relevant_files : files.length,
    parsed_javascript_files: Number.isInteger(stats.parsed_javascript_files) ? stats.parsed_javascript_files : null,
    visited_ast_nodes: Number.isInteger(stats.visited_ast_nodes) ? stats.visited_ast_nodes : null,
    parse_failures: Number.isInteger(stats.parse_failures) ? stats.parse_failures : null,
    findings: Number.isInteger(stats.findings) ? stats.findings : null,
    functions: functions.length,
    static_unknowns: unknowns.reduce((sum, row) => sum + row.count, 0),
  }
}

export function summarizeReaEvidence(evidence, options = {}) {
  if (!evidence || typeof evidence !== 'object' || !evidence.normalized_result || typeof evidence.normalized_result !== 'object') {
    throw new GameHarnessError('REA 证据缺少 normalized_result，无法生成摘要（分析可能未完成）。', 'INVALID_REA_EVIDENCE')
  }
  const normalized = evidence.normalized_result
  const graph = normalized.graph && typeof normalized.graph === 'object' ? normalized.graph : { nodes: [], edges: [] }
  const semanticGraph = normalized.semantic_graph && typeof normalized.semantic_graph === 'object'
    ? normalized.semantic_graph
    : { nodes: [], relations: [], unknowns: [], coverage: null }
  const files = extractFiles(graph)
  const functions = extractFunctions(semanticGraph)
  const dependencies = extractDependencies(graph)
  const exports = extractExports(graph)
  const unknowns = extractUnknowns(semanticGraph)
  const limitations = Array.isArray(evidence.limitations)
    ? evidence.limitations.filter(item => typeof item === 'string')
    : []
  const digest = {
    schema: 'game-harness-rea-digest',
    generated_at: new Date().toISOString(),
    rea_package: options.reaPackage || REA_PACKAGE,
    evidence_id: evidence.evidence_id || null,
    provider: {
      id: evidence.provider?.id || null,
      name: evidence.provider?.name || null,
      version: evidence.provider?.version || null,
    },
    subject: {
      name: evidence.subject?.name || null,
      digest_sha256: evidence.subject?.digest?.sha256 || null,
    },
    stats: extractStats(evidence, files, functions, unknowns),
    coverage: {
      application_graph: graph.coverage?.status || null,
      semantic_graph: semanticGraph.coverage?.status || null,
    },
    files,
    dependencies,
    exports,
    functions,
    unknowns,
    limitations,
  }
  return { digest, markdown: renderReaSummaryMarkdown(digest) }
}

export function renderReaSummaryMarkdown(digest) {
  const lines = [
    '# REA 参考程序证据摘要',
    '',
    '> 这是静态证据索引，不是源码转录。只用于整理行为规格与验收用例；不要复制参考程序的源码、素材或内部命名，也不要把它当作绕过付费、会员、广告或 DRM 的依据。',
    '',
    `- REA 包：\`${digest.rea_package}\``,
    `- 证据 ID：\`${digest.evidence_id || '未知'}\``,
    `- 分析对象：\`${digest.subject.name || '未知'}\``,
    `- 对象摘要：\`${digest.subject.digest_sha256 || '未知'}\``,
    `- Provider：${digest.provider.id || '未知'} v${digest.provider.version || '?'}`,
    `- 统计：JS 文件 ${digest.stats.parsed_javascript_files ?? '?'} 个，AST 节点 ${digest.stats.visited_ast_nodes ?? '?'} 个，函数 ${digest.stats.functions} 个，静态未知项 ${digest.stats.static_unknowns} 条，解析失败 ${digest.stats.parse_failures ?? '?'} 个`,
    `- 覆盖状态：应用图 ${digest.coverage.application_graph || '未知'}；语义图 ${digest.coverage.semantic_graph || '未知'}`,
    '',
    '## 文件清单',
    '',
  ]
  if (digest.files.length) {
    for (const file of digest.files) lines.push(`- \`${file}\``)
  } else {
    lines.push('- （证据中没有文件路径）')
  }
  lines.push('', '## 模块依赖（静态）', '')
  if (digest.dependencies.length) {
    for (const dep of digest.dependencies) {
      const target = dep.resolved ? `解析为 \`${dep.resolved}\`` : '外部模块或未解析'
      const names = dep.names.length ? `；导入：${dep.names.map(n => `\`${n}\``).join('、')}` : ''
      lines.push(`- \`${dep.from}\` → \`${dep.specifier}\`（${target}）${names}`)
    }
  } else {
    lines.push('- （未观察到模块依赖边）')
  }
  lines.push('', '## 导出入口（静态）', '')
  if (digest.exports.length) {
    for (const entry of digest.exports) lines.push(`- \`${entry.from}\` 导出 \`${entry.name}\``)
  } else {
    lines.push('- （未观察到导出边）')
  }
  lines.push('', '## 函数清单（语义图）', '')
  if (digest.functions.length) {
    lines.push('| 函数 | 源位置 |', '| --- | --- |')
    for (const fn of digest.functions) {
      const range = fn.line_start
        ? `${fn.file}:${fn.line_start}${fn.line_end ? `-${fn.line_end}` : ''}`
        : fn.file
      lines.push(`| \`${fn.name}\` | \`${range}\` |`)
    }
  } else {
    lines.push('- （未观察到具名函数）')
  }
  lines.push('', '## 静态未知项', '')
  if (digest.unknowns.length) {
    for (const row of digest.unknowns) lines.push(`- ${row.family} / ${row.reason}：${row.count} 条`)
  } else {
    lines.push('- （无）')
  }
  lines.push('', '## 静态局限性', '')
  if (digest.limitations.length) {
    for (const item of digest.limitations) lines.push(`- ${item}`)
  } else {
    lines.push('- 无额外说明；仍需用运行测试确认行为。')
  }
  lines.push(
    '',
    '## 交给 AI 的下一步',
    '',
    '1. 以本摘要和 `evidence.json` 为索引，逐个读函数对应的源位置，整理“输入 → 分支 → 输出/数值”的行为规则。',
    '2. 把可观察规则写入 `BEHAVIOR_SPEC.md`，每条注明证据位置（文件:行号）；不要照抄源码、素材或内部命名。',
    '3. 把每条规则改写成可执行的验收用例写入 `ACCEPTANCE_CASES.md`，并用你自有的测试或独立实现验证；未验证的规则标为假设。',
    '4. 对静态未知项（dynamic-call / dynamic-property 等）不要推断为“不存在”；需要时用运行参考程序或补充测试确认。',
    '',
  )
  return lines.join('\n')
}

function errorMessageFromRea(stdout, stderr) {
  const raw = (stdout || '').trim()
  if (raw) {
    try {
      const parsed = JSON.parse(raw)
      const detail = parsed?.details?.reason || parsed?.error || parsed?.message
      if (typeof detail === 'string' && detail.trim()) {
        return parsed?.message ? `${parsed.message}: ${detail.trim()}` : detail.trim()
      }
    } catch { /* fall through to stderr tail */ }
  }
  const lines = (stderr || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean)
  return lines.slice(-3).join(' | ') || '未知错误'
}

/**
 * Run one REA JSON-output command and parse its Evidence envelope.
 * Used by the reference-study pipeline for managed .NET / Unity assemblies.
 */
export async function runReaJson(options = {}) {
  const {
    commandArgs = [],
    workspace,
    timeoutMs: timeoutOption,
    runner = runReaProcess,
    env = process.env,
  } = options
  if (!Array.isArray(commandArgs) || commandArgs.length === 0) {
    throw new GameHarnessError('commandArgs 不能为空', 'INVALID_INPUT')
  }
  const ws = resolveWorkspace(workspace)
  const packageSpec = resolveReaPackage(env)
  const args = ['-y', packageSpec, ...commandArgs, '--format', 'json']
  const timeoutMs = Math.max(5000, Math.min(Number(timeoutOption) || 180000, 600000))
  const result = await runner({ args, cwd: ws, env, timeoutMs })
  if (result.spawnError) {
    throw new GameHarnessError(`无法启动 REA：${result.spawnError}（REA 是可选高级功能，未装或没网不影响其它功能）`, result.errorCode || 'REA_UNAVAILABLE')
  }
  if (result.timedOut) {
    throw new GameHarnessError(`REA 分析超时（${timeoutMs} ms）`, 'REA_TIMEOUT')
  }
  if (result.exitCode !== 0 || !result.stdout || !result.stdout.trim()) {
    const reason = errorMessageFromRea(result.stdout, result.stderr)
    throw new GameHarnessError(`REA 分析失败（exit ${result.exitCode ?? 'null'}）：${reason}`, 'REA_ANALYSIS_FAILED')
  }
  let json
  try {
    json = JSON.parse(result.stdout)
  } catch (error) {
    throw new GameHarnessError(`REA 输出不是有效 JSON：${error.message}`, 'INVALID_REA_EVIDENCE')
  }
  return { json, args, stderr: result.stderr || '', exitCode: result.exitCode }
}

export async function analyzeJsReference(options = {}) {
  const {
    workspace,
    reference,
    authorized,
    output_dir: outputDirOption,
    timeout_ms: timeoutOption,
    runner = runReaProcess,
    env = process.env,
  } = options
  if (authorized !== true) {
    throw new GameHarnessError('需要显式确认你拥有分析该参考程序的合法授权（authorized: true）。本工具只产出行为规格与验收用例。', 'AUTHORIZATION_REQUIRED')
  }
  if (typeof reference !== 'string' || !reference.trim()) {
    throw new GameHarnessError('reference 不能为空（本地 JS 应用目录或 .asar 路径）', 'INVALID_INPUT')
  }
  const ws = resolveWorkspace(workspace)
  const referencePath = path.resolve(ws, reference.trim())
  if (!fs.existsSync(referencePath)) {
    throw new GameHarnessError(`参考程序不存在：${referencePath}`, 'REFERENCE_NOT_FOUND')
  }
  const refStat = fs.statSync(referencePath)
  if (!refStat.isDirectory() && !refStat.isFile()) {
    throw new GameHarnessError(`参考程序必须是目录或 .asar 文件：${referencePath}`, 'INVALID_REFERENCE')
  }
  const artifactFormat = refStat.isDirectory() ? 'directory' : 'auto'
  const outputDir = outputDirOption
    ? path.resolve(ws, outputDirOption)
    : path.join(ws, '.game-harness', 'rea', slugOf(referencePath))
  if (isInside(referencePath, outputDir)) {
    throw new GameHarnessError(
      `输出目录不能在参考程序目录内部（否则 REA 会把生成物当作参考源码）：${outputDir}。请把 output_dir 指到参考目录之外。`,
      'OUTPUT_INSIDE_REFERENCE',
    )
  }
  fs.mkdirSync(outputDir, { recursive: true })
  const packageSpec = resolveReaPackage(env)
  const timeoutMs = Math.max(5000, Math.min(Number(timeoutOption) || 180000, 600000))
  const args = [
    '-y', packageSpec,
    'analyze-javascript-application', referencePath,
    '--artifact-format', artifactFormat,
    '--format', 'json',
  ]
  const started = Date.now()
  const result = await runner({ args, cwd: ws, env, timeoutMs })
  const stderrPath = path.join(outputDir, 'rea.stderr.log')
  if (result.stderr) writeFileAtomic(stderrPath, result.stderr)
  if (result.spawnError) {
    throw new GameHarnessError(`无法启动 REA：${result.spawnError}（REA 是可选高级功能，未装或没网不影响其它功能）`, result.errorCode || 'REA_UNAVAILABLE')
  }
  if (result.timedOut) {
    throw new GameHarnessError(`REA 分析超时（${timeoutMs} ms）。可提高 timeout_ms 或缩小 --source-path 范围后重试。（REA 是可选高级功能，未装或没网不影响其它功能）`, 'REA_TIMEOUT')
  }
  if (result.exitCode !== 0 || !result.stdout || !result.stdout.trim()) {
    const reason = errorMessageFromRea(result.stdout, result.stderr)
    throw new GameHarnessError(`REA 分析失败（exit ${result.exitCode ?? 'null'}）：${reason}`, 'REA_ANALYSIS_FAILED')
  }
  let evidence
  try {
    evidence = JSON.parse(result.stdout)
  } catch (error) {
    throw new GameHarnessError(`REA 输出不是有效 JSON：${error.message}（stderr 见 ${stderrPath}）`, 'INVALID_REA_EVIDENCE')
  }
  const { digest, markdown } = summarizeReaEvidence(evidence, { reaPackage: packageSpec })
  digest.reference = referencePath
  digest.elapsed_ms = Date.now() - started
  const evidencePath = path.join(outputDir, 'evidence.json')
  const summaryPath = path.join(outputDir, 'summary.json')
  const markdownPath = path.join(outputDir, 'rea-summary.md')
  writeFileAtomic(evidencePath, `${JSON.stringify(evidence, null, 2)}\n`)
  writeFileAtomic(summaryPath, `${JSON.stringify(digest, null, 2)}\n`)
  writeFileAtomic(markdownPath, markdown)
  return { outputDir, evidencePath, summaryPath, markdownPath, stderrPath: result.stderr ? stderrPath : null, digest }
}
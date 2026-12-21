import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'

const CLI_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'game-harness.mjs')

import {
  GameHarnessError,
  initProject,
  readProject,
  updateProject,
  setGate,
  createTask,
  updateTask,
  listTasks,
  addPlaytest,
} from '../lib/harness.mjs'
import { detectEngines, buildPresetCommand, formatEngineStatus } from '../lib/engines.mjs'
import { startJob, waitForJob, readJob, readJobLog } from '../lib/jobs.mjs'
import { handleMcpMessage } from '../lib/mcp.mjs'
import { scaffoldUnityProject } from '../lib/scaffold.mjs'
import { analyzeJsReference, summarizeReaEvidence, REA_PACKAGE } from '../lib/rea.mjs'
import { apply, tools, skill } from '../index.mjs'

function tempDir(prefix = 'game-harness-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix))
}

function initDemo(ws) {
  return initProject(ws, {
    name: '占位肉鸽',
    engine: 'unity',
    genre: '格子肉鸽',
    core_loop: '走格子、选升级、打下一层',
    target_slice_minutes: 12,
  })
}

test('initProject scaffolds workspace files and managed AGENTS block', () => {
  const ws = tempDir()
  fs.writeFileSync(path.join(ws, 'AGENTS.md'), '# 我自己的规则\n\n保留我。\n', 'utf8')
  const project = initDemo(ws)
  assert.equal(project.name, '占位肉鸽')
  assert.equal(project.gates.length, 6)
  assert.equal(project.gates[0].status, 'pending')
  assert.ok(fs.existsSync(path.join(ws, '.game-harness', 'project.json')))
  assert.ok(fs.existsSync(path.join(ws, '.game-harness', 'tasks.json')))
  assert.ok(fs.existsSync(path.join(ws, 'docs', 'design', 'GDD.md')))
  assert.ok(fs.existsSync(path.join(ws, 'docs', 'qa', 'PLAYTESTS.md')))
  const agents = fs.readFileSync(path.join(ws, 'AGENTS.md'), 'utf8')
  assert.match(agents, /保留我/)
  assert.match(agents, /GAME-HARNESS:START/)
  assert.match(agents, /一次只做一个 P0 任务/)
  assert.throws(() => initDemo(ws), GameHarnessError)
})

test('task board enforces evidence for done, note for blocked, and P0 WIP limit', () => {
  const ws = tempDir()
  initDemo(ws)
  const t1 = createTask(ws, { title: '网格移动', priority: 'P0', acceptance: '测试通过', area: 'code' })
  const t2 = createTask(ws, { title: '伤害结算', priority: 'P0', acceptance: '测试通过' })
  assert.equal(t1.id, 'T1')
  assert.equal(t2.id, 'T2')
  updateTask(ws, t1.id, { status: 'doing' })
  assert.throws(() => updateTask(ws, t2.id, { status: 'doing' }), err => err.code === 'WIP_LIMIT')
  assert.throws(() => updateTask(ws, t1.id, { status: 'done' }), err => err.code === 'EVIDENCE_REQUIRED')
  assert.throws(() => updateTask(ws, t1.id, { status: 'blocked' }), err => err.code === 'NOTE_REQUIRED')
  updateTask(ws, t1.id, { status: 'blocked', note: '等待 Unity 安装' })
  const done = updateTask(ws, t1.id, { evidence: 'job-test passed', status: 'done' })
  assert.equal(done.status, 'done')
  assert.equal(done.evidence.length, 1)
  assert.equal(listTasks(ws).length, 2)
  assert.equal(listTasks(ws, 'done').length, 1)
})

test('gates require evidence to pass and record updates', () => {
  const ws = tempDir()
  initDemo(ws)
  assert.throws(() => setGate(ws, 'G0', 'passed'), err => err.code === 'EVIDENCE_REQUIRED')
  const project = setGate(ws, 'G0', 'passed', 'Unity 6000.0.30f1 detected')
  const g0 = project.gates.find(g => g.id === 'G0')
  assert.equal(g0.status, 'passed')
  assert.equal(g0.evidence.length, 1)
  assert.throws(() => setGate(ws, 'G99', 'passed', 'x'), GameHarnessError)
})

test('playtest records append markdown with score validation', () => {
  const ws = tempDir()
  initDemo(ws)
  const out = addPlaytest(ws, { fun_score: 4, worked: '走格子很顺', confusion: '数值提示不清', next_action: '加伤害预览', date: '2026-12-21' })
  assert.match(out.entry, /fun 4\/5/)
  assert.match(fs.readFileSync(out.file, 'utf8'), /加伤害预览/)
  assert.throws(() => addPlaytest(ws, { fun_score: 9, worked: 'x' }), GameHarnessError)
  assert.throws(() => addPlaytest(ws, { fun_score: 3 }), GameHarnessError)
})

test('detectEngines finds fake Unity and Unreal installs from custom roots', () => {
  const root = tempDir()
  const unityRoot = path.join(root, 'UnityHub', 'Editor')
  const oldEditor = path.join(unityRoot, '2022.3.20f1', 'Editor', 'Unity.exe')
  const newEditor = path.join(unityRoot, '6000.0.30f1', 'Editor', 'Unity.exe')
  fs.mkdirSync(path.dirname(oldEditor), { recursive: true })
  fs.mkdirSync(path.dirname(newEditor), { recursive: true })
  fs.writeFileSync(oldEditor, '')
  fs.writeFileSync(newEditor, '')
  const hub = path.join(root, 'Unity Hub.exe')
  fs.writeFileSync(hub, '')
  const unrealRoot = path.join(root, 'Epic Games')
  const ue = path.join(unrealRoot, 'UE_5.5', 'Engine', 'Binaries', 'Win64', 'UnrealEditor-Cmd.exe')
  fs.mkdirSync(path.dirname(ue), { recursive: true })
  fs.writeFileSync(ue, '')

  const detection = detectEngines({
    platform: 'win32',
    env: {},
    home: root,
    editorRoots: [unityRoot],
    hubPaths: [hub],
    unrealRoots: [unrealRoot],
  })
  assert.equal(detection.unity.editors.length, 2)
  assert.equal(detection.unity.selected.version, '6000.0.30f1')
  assert.equal(detection.unity.hub, hub)
  assert.equal(detection.unreal.selected.version, '5.5')
  assert.match(formatEngineStatus(detection), /Unity：已找到 6000\.0\.30f1/)
})

test('detectEngines scans standalone Unity install folders without Hub', () => {
  const root = tempDir()
  const programRoot = path.join(root, 'Program Files')
  const standalone = path.join(programRoot, 'Unity 6000.3.31f1', 'Editor', 'Unity.exe')
  fs.mkdirSync(path.dirname(standalone), { recursive: true })
  fs.writeFileSync(standalone, '')
  const detection = detectEngines({
    platform: 'win32', env: {}, home: root, editorRoots: [], hubPaths: [], unrealRoots: [],
    programRoots: [programRoot],
  })
  assert.equal(detection.unity.selected.path, standalone)
  assert.equal(detection.unity.selected.version, '6000.3.31f1')
})

test('detectEngines returns clear missing status without installs', () => {
  const root = tempDir()
  const detection = detectEngines({
    platform: 'win32', env: {}, home: root, editorRoots: [], hubPaths: [], unrealRoots: [], programRoots: [],
  })
  assert.equal(detection.unity.selected, null)
  assert.equal(detection.unreal.selected, null)
  const status = formatEngineStatus(detection)
  assert.match(status, /未找到可用编辑器/)
  assert.match(status, /安装 Unity Hub/)
})

test('buildPresetCommand builds Unity compile/test/open commands and validates paths', () => {
  const ws = tempDir()
  const project = initDemo(ws)
  const fakeEditor = path.join(ws, 'Unity.exe')
  fs.writeFileSync(fakeEditor, '')
  updateProject(ws, { editor_path: fakeEditor })
  assert.throws(
    () => buildPresetCommand(readProject(ws), ws, 'unity_compile', { detection: { unity: { selected: null } } }),
    err => err.code === 'UNITY_PROJECT_MISSING',
  )
  fs.mkdirSync(path.join(ws, 'UnityProject'), { recursive: true })
  const current = readProject(ws)
  const compile = buildPresetCommand(current, ws, 'unity_compile')
  assert.equal(compile.command, fakeEditor)
  assert.ok(compile.args.includes('-batchmode'))
  assert.ok(compile.args.includes('-nographics'))
  const tests = buildPresetCommand(current, ws, 'unity_editmode_tests')
  assert.ok(tests.args.includes('-runTests'))
  assert.ok(tests.args.includes('EditMode'))
  assert.ok(tests.args.some(a => a.endsWith('editmode.xml')))
  const open = buildPresetCommand(current, ws, 'unity_open')
  assert.equal(open.args.includes('-batchmode'), false)
  const build = buildPresetCommand(current, ws, 'unity_build_windows')
  assert.ok(build.args.includes('-executeMethod'))
  assert.ok(build.args.includes('GameHarness.EditorTools.BuildGame.BuildWindows'))
  assert.throws(() => buildPresetCommand(current, ws, 'nope'), err => err.code === 'INVALID_PRESET')

  updateProject(ws, { editor_path: '' })
  assert.throws(
    () => buildPresetCommand(readProject(ws), ws, 'unity_compile', {
      detection: { unity: { selected: null } },
    }),
    err => err.code === 'EDITOR_NOT_FOUND',
  )
})

test('background jobs record passed/failed status and log output', async () => {
  const ws = tempDir()
  const ok = startJob(ws, {
    command: process.execPath,
    args: ['-e', "console.log('hello-game-job'); console.error('stderr-line')"],
    label: 'test ok',
  })
  assert.equal(ok.status, 'running')
  const finished = await waitForJob(ws, ok.id, { timeoutMs: 10000 })
  assert.equal(finished.status, 'passed')
  assert.equal(finished.exit_code, 0)
  const log = readJobLog(ws, ok.id, 20)
  assert.match(log, /hello-game-job/)
  assert.match(log, /stderr-line/)

  const bad = startJob(ws, {
    command: process.execPath,
    args: ['-e', "console.log('about to fail'); process.exit(7)"],
    label: 'test fail',
  })
  const failed = await waitForJob(ws, bad.id, { timeoutMs: 10000 })
  assert.equal(failed.status, 'failed')
  assert.equal(failed.exit_code, 7)
  assert.match(readJob(ws, bad.id).error, /exited with 7/)
})

test('plugin apply registers all catalog tools and a runtime skill', () => {
  const registeredTools = []
  const registeredSkills = []
  const fake = {
    tools: { register(t) { registeredTools.push(t); return () => {} } },
    inject(deps, cb) {
      if (deps.includes('skills')) cb({ skills: { register(s) { registeredSkills.push(s); return () => {} } } })
    },
  }
  apply(fake)
  assert.ok(registeredTools.length >= 17)
  assert.equal(registeredTools.length, tools.length)
  assert.equal(registeredSkills.length, 1)
  assert.equal(registeredSkills[0], skill)
  for (const tool of registeredTools) {
    assert.equal(typeof tool.output.render, 'function')
    assert.equal(tool.output.schema.type, 'object')
    assert.equal(tool.parameters.type, 'object')
  }
})

test('tools use session cwd as default workspace and return readable errors', async () => {
  const ws = tempDir()
  const init = tools.find(t => t.name === 'game_project_init')
  const res = await init.execute({ name: '命令测试' }, { agent: { session: { header: { cwd: ws } } } })
  assert.match(res.text, /已初始化/)
  assert.equal(readProject(ws).name, '命令测试')

  const get = tools.find(t => t.name === 'game_project_get')
  const missing = await get.execute({ workspace: tempDir() })
  assert.match(missing.text, /NOT_FOUND/)

  const engine = tools.find(t => t.name === 'game_engine_status')
  const engineRes = await engine.execute({ workspace: ws })
  assert.match(engineRes.text, /Unity：/)
})

test('free mode removes evidence, WIP and gate hard limits for strong agents', () => {
  const ws = tempDir()
  initProject(ws, {
    name: '强代理项目', engine: 'unity', mode: 'free',
    genre: '自动化', core_loop: '搭建产线', target_slice_minutes: 10,
  })
  assert.equal(readProject(ws).mode, 'free')
  const t1 = createTask(ws, { title: 'A', priority: 'P0' })
  const t2 = createTask(ws, { title: 'B', priority: 'P0' })
  updateTask(ws, t1.id, { status: 'doing' })
  updateTask(ws, t2.id, { status: 'doing' })
  const done = updateTask(ws, t1.id, { status: 'done' })
  assert.equal(done.status, 'done')
  assert.equal(done.evidence.length, 0)
  const project = setGate(ws, 'G2', 'passed')
  assert.equal(project.gates.find(g => g.id === 'G2').status, 'passed')
  const agents = fs.readFileSync(path.join(ws, 'AGENTS.md'), 'utf8')
  assert.match(agents, /当前模式：free/)
  assert.match(agents, /不限制/)

  const guided = updateProject(ws, { mode: 'guided' })
  assert.equal(guided.mode, 'guided')
  const t3 = createTask(ws, { title: 'C', priority: 'P1' })
  assert.throws(() => updateTask(ws, t3.id, { status: 'done' }), err => err.code === 'EVIDENCE_REQUIRED')
})

test('scaffoldUnityProject copies the verified slice template and merges manifest', () => {
  const ws = tempDir()
  initDemo(ws)
  const fakeEditor = path.join(ws, 'Unity.exe')
  fs.writeFileSync(fakeEditor, '')
  updateProject(ws, { editor_path: fakeEditor })
  fs.mkdirSync(path.join(ws, 'UnityProject', 'Packages'), { recursive: true })
  fs.writeFileSync(path.join(ws, 'UnityProject', 'Packages', 'manifest.json'), JSON.stringify({ dependencies: { 'com.unity.modules.ui': '1.0.0' } }))
  const result = scaffoldUnityProject(ws)
  assert.equal(result.alreadyInitialized, false)
  assert.equal(result.template, 'grid')
  assert.ok(fs.existsSync(path.join(result.unityProject, 'Assets', 'Game', 'Runtime', 'GridRun.cs')))
  assert.ok(fs.existsSync(path.join(result.unityProject, 'Assets', 'Game', 'Tests', 'EditMode', 'GridRunTests.cs')))
  assert.ok(fs.existsSync(path.join(result.unityProject, 'Assets', 'Game', 'Editor', 'BuildGame.cs')))
  const manifest = JSON.parse(fs.readFileSync(path.join(result.unityProject, 'Packages', 'manifest.json'), 'utf8'))
  assert.ok(manifest.dependencies['com.unity.test-framework'])
  assert.ok(manifest.dependencies['com.unity.modules.ui'])
  assert.ok(manifest.dependencies['com.unity.modules.physics'])
  assert.equal(scaffoldUnityProject(ws).alreadyInitialized, true)
})

test('scaffoldUnityProject supports the rollball 3D template and rejects unknown templates', () => {
  const ws = tempDir()
  initDemo(ws)
  const fakeEditor = path.join(ws, 'Unity.exe')
  fs.writeFileSync(fakeEditor, '')
  updateProject(ws, { editor_path: fakeEditor })
  const result = scaffoldUnityProject(ws, { template: 'rollball' })
  assert.equal(result.alreadyInitialized, false)
  assert.equal(result.template, 'rollball')
  assert.ok(fs.existsSync(path.join(result.unityProject, 'Assets', 'RollBall', 'Runtime', 'RollBallRules.cs')))
  assert.ok(fs.existsSync(path.join(result.unityProject, 'Assets', 'RollBall', 'Presentation', 'RollBallGame.cs')))
  assert.ok(fs.existsSync(path.join(result.unityProject, 'Assets', 'RollBall', 'Tests', 'EditMode', 'RollBallRulesTests.cs')))
  assert.ok(fs.existsSync(path.join(result.unityProject, 'Assets', 'Game', 'Editor', 'BuildGame.cs')))
  assert.equal(fs.existsSync(path.join(result.unityProject, 'Assets', 'Game', 'Runtime', 'GridRun.cs')), false)
  assert.equal(scaffoldUnityProject(ws, { template: 'grid' }).alreadyInitialized, true)
  assert.equal(scaffoldUnityProject(ws, { template: 'grid' }).template, 'rollball')
  assert.throws(() => scaffoldUnityProject(ws, { template: 'unknown' }), err => err.code === 'INVALID_TEMPLATE')
})

function reaSampleEvidence() {
  return {
    evidence_id: 'ev_test',
    provider: { id: 'rea-javascript-application', name: 'REA JavaScript Application', version: '6.0.0' },
    subject: { name: 'demo-app', digest: { sha256: 'abc123' } },
    limitations: ['Static syntax observations only; no runtime execution.'],
    normalized_result: {
      statistics: { relevant_files: 2, parsed_javascript_files: 1, visited_ast_nodes: 10, parse_failures: 0, findings: 2 },
      graph: {
        coverage: { status: 'complete' },
        nodes: [
          { node_id: 'asset', kind: 'javascript-asset', observations: [{ label: 'src/game.js', properties: { path: 'src/game.js' } }] },
          { node_id: 'module', kind: 'javascript-module', observations: [{ label: 'src/game.js', properties: { path: 'src/game.js' } }] },
          { node_id: 'external', kind: 'javascript-module', observations: [{ label: 'node:fs', properties: {} }] },
          { node_id: 'export', kind: 'javascript-module', observations: [{ label: 'src/game.js:startRun', properties: {} }] },
        ],
        edges: [
          { source_node_id: 'module', target_node_id: 'external', relation: 'imports', properties: { specifier: 'node:fs', imported_name: 'readFileSync', resolved_path: null } },
          { source_node_id: 'module', target_node_id: 'export', relation: 'exposes', properties: { exported_name: 'startRun' } },
        ],
      },
      semantic_graph: {
        coverage: { status: 'partial' },
        nodes: [
          { node_id: 'f1', kind: 'function', properties: { name: 'startRun' }, evidence: { location: { value: { source: 'src/game.js', start: { line: 1 }, end: { line: 9 } } } } },
          { node_id: 'f2', kind: 'function', properties: { name: 'tick' }, evidence: { location: { value: { source: 'src/game.js', start: { line: 11 }, end: { line: 15 } } } } },
          { node_id: 'anon', kind: 'function', properties: { name: null }, evidence: { location: { value: { source: 'src/game.js', start: { line: 17 }, end: { line: 18 } } } } },
          { node_id: 'call', kind: 'call-site', properties: {}, evidence: {} },
        ],
        relations: [],
        unknowns: [
          { family: 'call-flow', reason: 'dynamic-call' },
          { family: 'call-flow', reason: 'dynamic-call' },
          { family: 'object-flow', reason: 'ambiguous-target' },
        ],
      },
    },
  }
}

test('summarizeReaEvidence extracts files, dependencies, functions and static unknowns', () => {
  const { digest, markdown } = summarizeReaEvidence(reaSampleEvidence(), { reaPackage: REA_PACKAGE })
  assert.equal(digest.rea_package, REA_PACKAGE)
  assert.equal(digest.evidence_id, 'ev_test')
  assert.deepEqual(digest.files, ['src/game.js'])
  assert.deepEqual(digest.dependencies, [{ from: 'src/game.js', specifier: 'node:fs', resolved: null, names: ['readFileSync'] }])
  assert.deepEqual(digest.exports, [{ from: 'src/game.js', name: 'startRun' }])
  assert.deepEqual(digest.functions.map(f => f.name), ['startRun', 'tick'])
  assert.deepEqual(digest.functions[0], { name: 'startRun', file: 'src/game.js', line_start: 1, line_end: 9 })
  assert.deepEqual(digest.unknowns, [
    { family: 'call-flow', reason: 'dynamic-call', count: 2 },
    { family: 'object-flow', reason: 'ambiguous-target', count: 1 },
  ])
  assert.equal(digest.stats.functions, 2)
  assert.equal(digest.stats.static_unknowns, 3)
  assert.match(markdown, /startRun/)
  assert.match(markdown, /src\/game\.js:1-9/)
  assert.match(markdown, /call-flow \/ dynamic-call：2 条/)
  assert.match(markdown, /Static syntax observations only/)
  assert.match(markdown, /BEHAVIOR_SPEC\.md/)
  assert.throws(() => summarizeReaEvidence({ error: 'failed' }), err => err.code === 'INVALID_REA_EVIDENCE')
})

test('analyzeJsReference enforces authorization, reference existence and output containment', async () => {
  const ws = tempDir()
  fs.mkdirSync(path.join(ws, 'demo-app'))
  await assert.rejects(
    () => analyzeJsReference({ workspace: ws, reference: 'demo-app', authorized: false }),
    err => err.code === 'AUTHORIZATION_REQUIRED',
  )
  await assert.rejects(
    () => analyzeJsReference({ workspace: ws, reference: 'missing-app', authorized: true }),
    err => err.code === 'REFERENCE_NOT_FOUND',
  )
  await assert.rejects(
    () => analyzeJsReference({ workspace: ws, reference: 'demo-app', authorized: true, output_dir: 'demo-app/out' }),
    err => err.code === 'OUTPUT_INSIDE_REFERENCE',
  )
})

test('analyzeJsReference writes evidence, summary and markdown through the REA runner', async () => {
  const ws = tempDir()
  const ref = path.join(ws, 'demo-app')
  fs.mkdirSync(ref)
  let invocation = null
  const fakeRunner = async (options) => {
    invocation = options
    return { exitCode: 0, stdout: JSON.stringify(reaSampleEvidence()), stderr: '{"rea_progress":{"phase":"done"}}\n' }
  }
  const result = await analyzeJsReference({ workspace: ws, reference: 'demo-app', authorized: true, runner: fakeRunner })
  assert.equal(result.outputDir, path.join(ws, '.game-harness', 'rea', 'demo-app'))
  assert.ok(fs.existsSync(result.evidencePath))
  assert.ok(fs.existsSync(result.summaryPath))
  assert.ok(fs.existsSync(result.markdownPath))
  assert.ok(fs.existsSync(result.stderrPath))
  assert.ok(invocation.args.includes('analyze-javascript-application'))
  assert.ok(invocation.args.includes('--artifact-format'))
  assert.ok(invocation.args.includes('directory'))
  assert.ok(invocation.args.includes('--format'))
  assert.ok(invocation.args.includes('json'))
  assert.equal(invocation.args[0], '-y')
  assert.match(invocation.args[1], /^rea-agents@/)
  const summary = JSON.parse(fs.readFileSync(result.summaryPath, 'utf8'))
  assert.equal(summary.stats.functions, 2)
  assert.equal(summary.stats.static_unknowns, 3)
  assert.match(fs.readFileSync(result.markdownPath, 'utf8'), /REA 参考程序证据摘要/)
})

test('analyzeJsReference surfaces REA provider failures without writing evidence', async () => {
  const ws = tempDir()
  fs.mkdirSync(path.join(ws, 'demo-app'))
  const fakeRunner = async () => ({
    exitCode: 1,
    stdout: JSON.stringify({ error: 'JavaScript application analysis failed', message: 'Native self-test failed' }),
    stderr: '',
  })
  await assert.rejects(
    () => analyzeJsReference({ workspace: ws, reference: 'demo-app', authorized: true, runner: fakeRunner }),
    err => err.code === 'REA_ANALYSIS_FAILED' && /Native self-test failed/.test(err.message),
  )
  assert.equal(fs.existsSync(path.join(ws, '.game-harness', 'rea', 'demo-app', 'evidence.json')), false)
})

test('MCP handler supports initialize, tools/list and tools/call', async () => {
  const ws = tempDir()
  initDemo(ws)
  const ctx = { defaultWorkspace: ws }
  const init = await handleMcpMessage({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }, ctx)
  assert.equal(init.result.protocolVersion, '2025-06-18')
  assert.equal(init.result.serverInfo.name, 'game-harness')
  assert.equal(await handleMcpMessage({ jsonrpc: '2.0', method: 'notifications/initialized' }, ctx), null)
  const listed = await handleMcpMessage({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, ctx)
  assert.ok(listed.result.tools.length >= 17)
  assert.ok(listed.result.tools.some(t => t.name === 'game_custom_run'))
  assert.ok(listed.result.tools.some(t => t.name === 'game_rea_analyze_reference'))
  const called = await handleMcpMessage({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'game_project_get', arguments: {} } }, ctx)
  assert.equal(called.result.isError, false)
  assert.match(called.result.content[0].text, /占位肉鸽/)
  const missing = await handleMcpMessage({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'game_project_get', arguments: { workspace: tempDir() } } }, ctx)
  assert.equal(missing.result.isError, true)
  assert.match(missing.result.content[0].text, /NOT_FOUND/)
})

test('CLI starts as an MCP stdio server and answers JSON-RPC', async () => {
  const ws = tempDir()
  initDemo(ws)
  const child = spawn(process.execPath, [CLI_PATH, 'mcp', '--workspace', ws], { stdio: ['pipe', 'pipe', 'pipe'] })
  const lines = []
  let buffer = ''
  child.stdout.setEncoding('utf8')
  child.stdout.on('data', chunk => {
    buffer += chunk
    let index
    while ((index = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, index).trim()
      buffer = buffer.slice(index + 1)
      if (line) lines.push(JSON.parse(line))
    }
  })
  const waitForLines = async (count, timeoutMs = 8000) => {
    const started = Date.now()
    while (lines.length < count) {
      if (Date.now() - started > timeoutMs) throw new Error(`MCP CLI timeout, got ${lines.length}/${count} lines`)
      await new Promise(resolve => setTimeout(resolve, 50))
    }
  }
  try {
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05' } })}\n`)
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`)
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'game_project_get', arguments: {} } })}\n`)
    await waitForLines(2)
    assert.equal(lines[0].id, 1)
    assert.equal(lines[1].id, 2)
    assert.equal(lines[1].result.isError, false)
    assert.match(lines[1].result.content[0].text, /占位肉鸽/)
  } finally {
    child.kill()
  }
})
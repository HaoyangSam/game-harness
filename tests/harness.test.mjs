import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn, spawnSync } from 'node:child_process'
import zlib from 'node:zlib'
import { createHash } from 'node:crypto'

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
import { detectEngines, buildPresetCommand, buildEditorBridgeCommand, formatEngineStatus } from '../lib/engines.mjs'
import { inspectUnityProject, formatInspection, ensureUnityBridge, ensureUnityBuildScript, buildRequestPayload, formatEditorResult, PROCEDURAL_MESH_SHAPES, MATERIAL_PROPERTY_TYPES, MESH_TOPOLOGIES, MESH_ATTRIBUTE_NAMES, PREFAB_STEP_OPS, ANIMATION_PROPERTY_TYPES, ANIMATION_INTERPOLATIONS, assertBridgeActionSupport, MIN_BRIDGE_VERSION } from '../lib/unity.mjs'
import { parseUnityLog, parseNUnitXml, diagnoseUnityJob, formatDiagnosis } from '../lib/unity-diagnostics.mjs'
import { detectReferenceKind, scanUnitySource, studyReference } from '../lib/reference.mjs'
import { parseAndroidManifest } from '../lib/apk.mjs'
import { inspectArtAssets, formatArtInspection, imageDimensions } from '../lib/assets.mjs'
import { detectSculta, getScultaStatus, generateWithSculta, formatScultaStatus, formatScultaResult, listScultaRecipes, getScultaRecipe, formatScultaRecipes, SCULTA_NPM_PACKAGE } from '../lib/sculta.mjs'
import { startJob, cancelJob, waitForJob, readJob, readJobLog, listJobs } from '../lib/jobs.mjs'
import { verifyEvidence } from '../lib/evidence.mjs'
import { signJobRecord } from '../lib/ledger.mjs'
import { handleMcpMessage } from '../lib/mcp.mjs'
import { scaffoldUnityProject } from '../lib/scaffold.mjs'
import { analyzeJsReference, summarizeReaEvidence, REA_PACKAGE } from '../lib/rea.mjs'
import { parseGridContent, validateGridContent, validateGridContentFile } from '../lib/content.mjs'
import { buildProjectContext, exportProjectContext, CONTEXT_JSON_FILE, CONTEXT_MD_FILE } from '../lib/context.mjs'
import { createSnapshot, listSnapshots, restoreSnapshot, latestSnapshot, hashTree, lastRestoreAt } from '../lib/snapshots.mjs'
import { recordPlaytest, readPlaytests, addVersion, listVersions, diffVersions, latestVersion } from '../lib/playtests.mjs'
import { startStudio, computeStage, computeRestoreTarget, buildStudioState, serviceRebuild, selectStudioShots } from '../lib/studio.mjs'
import { readPreviewIndex, recordPreview } from '../lib/previews.mjs'
import { readSimResult, formatSimResult, runSimulation, evaluateSimVerdict, validateSimResult, simContentHash, simSourceHash, simIsFresh } from '../lib/sim.mjs'
import { listInbox, listPendingInbox, appendInboxEntry, markInboxDone } from '../lib/inbox.mjs'
import { buildRoundBrief, formatRoundBrief } from '../lib/round.mjs'
import { buildRoundPrompt } from '../lib/round-run.mjs'
import { renderStudioPage } from '../lib/studio-page.mjs'
import { captureTowerShot } from '../lib/previews.mjs'
import { TOWER_SIM_CATEGORY, TOWER_SIM_BOTS, TOWER_SIM_SEEDS, TOWER_SIM_MAX_SECONDS, TOWER_SIM_RULES, evaluateTowerVerdict, validateTowerSimResult, formatTowerSimResult, runTowerSimulation } from '../lib/tower-sim.mjs'
import { buildZip, crc32, safeGameName, exportBuild } from '../lib/export.mjs'
import { doctorFix } from '../lib/doctor.mjs'
import { loadManifest, verifySha256, applyMcpConfigs, ensureBoard, readLauncherState, REPO_ROOT, bootstrapNode, nodeBootstrapPlan } from '../launcher/launcher-core.mjs'
import { validateSurvivorContent, parseSurvivorContent, validateSurvivorContentFile, stringifySurvivorContent, formatSurvivorContentValidation, formatSurvivorKnobs, SURVIVOR_KNOBS, SURVIVOR_UPGRADE_KINDS } from '../lib/survivor-content.mjs'
import { validateTowerContent, validateTowerContentFile, parseTowerContent, pathCellsFromMap, stringifyTowerContent } from '../lib/tower-content.mjs'
import { INTENT_VERBS, INTENT_VERB_NAMES, TOWER_INTENT_VERBS, TOWER_INTENT_VERB_NAMES, runIntent, listIntentVerbsText } from '../lib/intents.mjs'
import { runModule, loadModuleCatalog, validateModuleManifest, validateModuleParams, applyModuleEffects, undoModuleEffects, applyCodeEffects, undoCodeEffects, compareSemver, detectWorkspaceTemplate, readModuleLedger, formatModuleList, MODULES_DIR } from '../lib/modules.mjs'
import { callTool } from '../lib/tools.mjs'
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

function sampleTestXml({ total = 7, passed = 7, failed = 0, skipped = 0, inconclusive = 0, result, platform = '' } = {}) {
  const finalResult = result || (failed > 0 ? 'Failed' : 'Passed')
  const failedCase = failed > 0
    ? `<test-case name="Fails" fullname="Tests.Fails" result="Failed"><failure><message>boom</message><stack-trace>at Tests.Fails</stack-trace></failure></test-case>`
    : ''
  const platformBlock = platform ? `<properties><property name="platform" value="${platform}" /></properties>` : ''
  return `<test-run total="${total}" passed="${passed}" failed="${failed}" skipped="${skipped}" inconclusive="${inconclusive}" result="${finalResult}">${platformBlock}${failedCase}</test-run>`
}

async function quickJob(ws, spec) {
  const job = startJob(ws, spec)
  return waitForJob(ws, job.id, { timeoutMs: 15000 })
}

async function passedJob(ws, { preset = 'unity_compile', log = 'job ok', xml = null } = {}) {
  const resultsPrefix = preset === 'unity_playmode_tests' ? 'playmode' : 'editmode'
  const xmlTemplate = xml ? path.join(ws, '.game-harness', 'test-results', `${resultsPrefix}-{{jobId}}.xml`) : ''
  const script = xml
    ? `const fs=require('fs'),path=require('path'); console.log(${JSON.stringify(log)}); const p=process.argv[1]; fs.mkdirSync(path.dirname(p),{recursive:true}); fs.writeFileSync(p, ${JSON.stringify(xml)});`
    : `console.log(${JSON.stringify(log)})`
  const job = await quickJob(ws, {
    preset,
    label: 'evidence job',
    command: process.execPath,
    args: ['-e', script, ...(xml ? [xmlTemplate] : [])],
    ...(xml ? { test_results_path: xmlTemplate } : {}),
  })
  assert.equal(job.status, 'passed')
  return job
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

test('task board enforces evidence for done, note for blocked, and P0 WIP limit', async () => {
  const ws = tempDir()
  initDemo(ws)
  const t1 = createTask(ws, { title: '网格移动', priority: 'P0', acceptance: '网格移动可用', area: 'code' })
  const t2 = createTask(ws, { title: '伤害结算', priority: 'P0', acceptance: '伤害结算可用' })
  assert.equal(t1.id, 'T1')
  assert.equal(t2.id, 'T2')
  updateTask(ws, t1.id, { status: 'doing' })
  assert.throws(() => updateTask(ws, t2.id, { status: 'doing' }), err => err.code === 'WIP_LIMIT')
  assert.throws(() => updateTask(ws, t1.id, { status: 'done' }), err => err.code === 'EVIDENCE_REQUIRED')
  assert.throws(() => updateTask(ws, t1.id, { status: 'blocked' }), err => err.code === 'NOTE_REQUIRED')
  assert.throws(() => updateTask(ws, t1.id, { evidence: 'job-test passed', status: 'done' }), err => err.code === 'EVIDENCE_JOB_REQUIRED')
  assert.throws(() => updateTask(ws, t1.id, { evidence: '没有 job 的自由文本', status: 'done' }), err => err.code === 'EVIDENCE_JOB_REQUIRED')
  updateTask(ws, t1.id, { status: 'blocked', note: '等待 Unity 安装' })
  const job = await passedJob(ws)
  const done = updateTask(ws, t1.id, { evidence: `${job.id} passed`, status: 'done' })
  assert.equal(done.status, 'done')
  assert.equal(done.evidence.length, 1)
  assert.equal(done.evidence[0].verified.checks[0].exit_code, 0)
  assert.equal(listTasks(ws).length, 2)
  assert.equal(listTasks(ws, 'done').length, 1)
})

test('gates require verified evidence to pass and record updates', async () => {
  const ws = tempDir()
  initDemo(ws)
  assert.throws(() => setGate(ws, 'G0', 'passed'), err => err.code === 'EVIDENCE_REQUIRED')
  assert.throws(() => setGate(ws, 'G0', 'passed', 'Unity 6000.0.30f1 detected'), err => err.code === 'EVIDENCE_JOB_REQUIRED')
  const job = await passedJob(ws)
  const project = setGate(ws, 'G0', 'passed', `${job.id} passed`)
  const g0 = project.gates.find(g => g.id === 'G0')
  assert.equal(g0.status, 'passed')
  assert.equal(g0.evidence.length, 1)
  assert.equal(g0.evidence[0].verified.checks[0].status, 'passed')
  assert.throws(() => setGate(ws, 'G99', 'passed', `${job.id} passed`), GameHarnessError)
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

test('detectEngines finds fake Unity installs from custom roots and has no Unreal surface', () => {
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

  const detection = detectEngines({
    platform: 'win32',
    env: {},
    home: root,
    editorRoots: [unityRoot],
    hubPaths: [hub],
  })
  assert.equal(detection.unity.editors.length, 2)
  assert.equal(detection.unity.selected.version, '6000.0.30f1')
  assert.equal(detection.unity.hub, hub)
  assert.equal(detection.unreal, undefined)
  assert.doesNotMatch(formatEngineStatus(detection), /Unreal/)
  assert.match(formatEngineStatus(detection), /Unity：已找到 6000\.0\.30f1/)
})

test('detectEngines scans standalone Unity install folders without Hub', () => {
  const root = tempDir()
  const programRoot = path.join(root, 'Program Files')
  const standalone = path.join(programRoot, 'Unity 6000.3.31f1', 'Editor', 'Unity.exe')
  fs.mkdirSync(path.dirname(standalone), { recursive: true })
  fs.writeFileSync(standalone, '')
  const detection = detectEngines({
    platform: 'win32', env: {}, home: root, editorRoots: [], hubPaths: [],
    programRoots: [programRoot],
  })
  assert.equal(detection.unity.selected.path, standalone)
  assert.equal(detection.unity.selected.version, '6000.3.31f1')
})

test('detectEngines returns clear missing status without installs', () => {
  const root = tempDir()
  const detection = detectEngines({
    platform: 'win32', env: {}, home: root, editorRoots: [], hubPaths: [], programRoots: [],
  })
  assert.equal(detection.unity.selected, null)
  assert.equal(detection.unreal, undefined)
  const status = formatEngineStatus(detection)
  assert.match(status, /未找到可用编辑器/)
  assert.match(status, /安装 Unity Hub/)
  assert.doesNotMatch(status, /Unreal/)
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
  assert.ok(tests.args.some(a => a.endsWith('editmode-{{jobId}}.xml')))
  assert.ok(tests.test_results_path.endsWith('editmode-{{jobId}}.xml'))
  assert.ok(tests.lock.startsWith('unity:'))
  assert.ok(tests.args.includes(tests.test_results_path))
  const playTests = buildPresetCommand(current, ws, 'unity_playmode_tests')
  assert.ok(playTests.args.includes('-runTests'))
  assert.ok(playTests.args.includes('PlayMode'))
  assert.equal(playTests.args[playTests.args.indexOf('-testPlatform') + 1], 'PlayMode')
  assert.ok(playTests.args.some(a => a.endsWith('playmode-{{jobId}}.xml')))
  assert.ok(playTests.test_results_path.endsWith('playmode-{{jobId}}.xml'))
  assert.equal(playTests.label, 'Unity PlayMode 测试')
  assert.ok(playTests.args.includes(playTests.test_results_path))
  assert.equal(playTests.lock, tests.lock)
  const open = buildPresetCommand(current, ws, 'unity_open')
  assert.equal(open.args.includes('-batchmode'), false)
  assert.equal(open.timeout_ms, 0)
  const build = buildPresetCommand(current, ws, 'unity_build_windows')
  assert.ok(build.args.includes('-executeMethod'))
  assert.ok(build.args.includes('GameHarness.EditorTools.BuildGame.BuildWindows'))
  assert.ok(build.lock.startsWith('unity:'))
  assert.throws(() => buildPresetCommand(current, ws, 'nope'), err => err.code === 'INVALID_PRESET')
  assert.throws(
    () => buildPresetCommand({ ...current, engine: 'unreal' }, ws, 'unity_compile'),
    err => err.code === 'UNSUPPORTED_ENGINE',
  )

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
  assert.ok(Number.isInteger(finished.pid) && finished.pid > 0)
  assert.equal(finished.timeout_ms, null)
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
  assert.ok(registeredTools.length >= 20)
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

test('free mode removes WIP and gate hard limits, but mode is user-only and done still needs verified evidence', async () => {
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
  assert.throws(() => updateTask(ws, t1.id, { status: 'done' }), err => err.code === 'EVIDENCE_REQUIRED')
  const job = await passedJob(ws)
  const done = updateTask(ws, t1.id, { evidence: `${job.id} passed`, status: 'done' })
  assert.equal(done.status, 'done')
  assert.equal(done.evidence[0].verified.checks[0].status, 'passed')
  const project = setGate(ws, 'G2', 'passed')
  assert.equal(project.gates.find(g => g.id === 'G2').status, 'passed')
  const agents = fs.readFileSync(path.join(ws, 'AGENTS.md'), 'utf8')
  assert.match(agents, /当前模式：free/)
  assert.match(agents, /不限制/)

  assert.throws(() => updateProject(ws, { mode: 'guided' }), err => err.code === 'MODE_USER_ONLY')
  assert.throws(
    () => updateTask(ws, t2.id, { evidence: '可切到 free 再说', status: 'done' }),
    err => err.code === 'EVIDENCE_JOB_REQUIRED',
  )
  const guided = updateProject(ws, { mode: 'guided' }, { actor: 'user' })
  assert.equal(guided.mode, 'guided')
  assert.equal(guided.mode_policy, 'user_only')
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
  // 默认模板是第 3 步选出的新旗舰：割草幸存者。
  assert.equal(result.template, 'survivor')
  assert.ok(fs.existsSync(path.join(result.unityProject, 'Assets', 'Game', 'Runtime', 'SurvivorRun.cs')))
  assert.ok(fs.existsSync(path.join(result.unityProject, 'Assets', 'Game', 'Runtime', 'SurvivorContent.cs')))
  assert.ok(fs.existsSync(path.join(result.unityProject, 'Assets', 'Game', 'Presentation', 'SurvivorGameApp.cs')))
  assert.ok(fs.existsSync(path.join(result.unityProject, 'Assets', 'Game', 'Resources', 'survivor-content.json')))
  assert.ok(fs.existsSync(path.join(result.unityProject, 'Assets', 'Game', 'Tests', 'EditMode', 'SurvivorRunTests.cs')))
  assert.ok(fs.existsSync(path.join(result.unityProject, 'Assets', 'Game', 'Editor', 'BuildGame.cs')))
  const manifest = JSON.parse(fs.readFileSync(path.join(result.unityProject, 'Packages', 'manifest.json'), 'utf8'))
  assert.ok(manifest.dependencies['com.unity.test-framework'])
  assert.ok(manifest.dependencies['com.unity.modules.ui'])
  assert.ok(manifest.dependencies['com.unity.modules.physics'])
  assert.equal(scaffoldUnityProject(ws).alreadyInitialized, true)
})

test('scaffoldUnityProject keeps the grid fixture template selectable', () => {
  const ws = tempDir()
  initDemo(ws)
  const fakeEditor = path.join(ws, 'Unity.exe')
  fs.writeFileSync(fakeEditor, '')
  updateProject(ws, { editor_path: fakeEditor })
  const result = scaffoldUnityProject(ws, { template: 'grid' })
  assert.equal(result.alreadyInitialized, false)
  assert.equal(result.template, 'grid')
  assert.ok(fs.existsSync(path.join(result.unityProject, 'Assets', 'Game', 'Runtime', 'GridRun.cs')))
  assert.ok(fs.existsSync(path.join(result.unityProject, 'Assets', 'Game', 'Tests', 'EditMode', 'GridRunTests.cs')))
  assert.equal(fs.existsSync(path.join(result.unityProject, 'Assets', 'Game', 'Runtime', 'SurvivorRun.cs')), false)
  assert.equal(scaffoldUnityProject(ws).template, 'grid')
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
  assert.ok(fs.existsSync(path.join(result.unityProject, 'Assets', 'RollBall', 'Tests', 'PlayMode', 'RollBallPlayModeTests.cs')))
  assert.ok(fs.existsSync(path.join(result.unityProject, 'Assets', 'Game', 'Editor', 'BuildGame.cs')))
  assert.equal(fs.existsSync(path.join(result.unityProject, 'Assets', 'Game', 'Runtime', 'GridRun.cs')), false)
  assert.equal(scaffoldUnityProject(ws, { template: 'grid' }).alreadyInitialized, true)
  assert.equal(scaffoldUnityProject(ws, { template: 'grid' }).template, 'rollball')
  assert.throws(() => scaffoldUnityProject(ws, { template: 'unknown' }), err => err.code === 'INVALID_TEMPLATE')
})

test('survivor flagship template: runtime rules are engine-free and content/schema are valid JSON', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const templateDir = path.join(root, 'templates', 'survivor-slice', 'Assets')
  const runtimeDir = path.join(templateDir, 'Game', 'Runtime')
  for (const name of ['SurvivorContent.cs', 'SurvivorRun.cs']) {
    const src = fs.readFileSync(path.join(runtimeDir, name), 'utf8')
    assert.equal(/UnityEngine/.test(src), false, `${name} 不能引用 UnityEngine（规则层要能脱离引擎单测）`)
  }
  const runtimeAsm = JSON.parse(fs.readFileSync(path.join(runtimeDir, 'Survivor.Runtime.asmdef'), 'utf8'))
  assert.equal(runtimeAsm.noEngineReferences, true)
  const presentationAsm = JSON.parse(fs.readFileSync(path.join(templateDir, 'Game', 'Presentation', 'Survivor.Presentation.asmdef'), 'utf8'))
  assert.ok(presentationAsm.references.includes('Survivor.Runtime'))
  const testsAsm = JSON.parse(fs.readFileSync(path.join(templateDir, 'Game', 'Tests', 'EditMode', 'Survivor.Tests.EditMode.asmdef'), 'utf8'))
  assert.ok(testsAsm.references.includes('Survivor.Runtime'))
  assert.ok(testsAsm.references.includes('UnityEngine.TestRunner'))

  const content = JSON.parse(fs.readFileSync(path.join(templateDir, 'Game', 'Resources', 'survivor-content.json'), 'utf8'))
  assert.equal(content.schemaVersion, 1)
  assert.ok(content.weapons.length >= 1 && content.enemies.length >= 1 && content.waves.length >= 1)
  assert.ok(content.waves.some(w => w.startSecond === 0), '至少要有一波从第 0 秒开始')
  assert.ok(content.upgrades.length >= 3, '升级三选一至少要有 3 个升级')
  const weaponIds = new Set(content.weapons.map(w => w.id))
  const enemyIds = new Set(content.enemies.map(e => e.id))
  assert.ok(weaponIds.has(content.run.startWeaponId))
  for (const wave of content.waves) assert.ok(enemyIds.has(wave.enemyId), `波次引用了不存在的敌人 ${wave.enemyId}`)
  for (const upgrade of content.upgrades) {
    if (upgrade.kind === 'weapon' || upgrade.kind === 'weapon_count') assert.ok(weaponIds.has(upgrade.weaponId), `升级 ${upgrade.id} 引用了不存在的武器`)
  }
  const schema = JSON.parse(fs.readFileSync(path.join(templateDir, 'Game', 'Resources', 'survivor-content.schema.json'), 'utf8'))
  assert.ok(schema.$id.endsWith('survivor-content.schema.json'))
  assert.deepEqual([...schema.required].sort(), Object.keys(content).sort(), 'schema 的 required 字段应该与模板内容顶层字段一致')
})

test('tower template: runtime is engine-free, content/schema valid with 3 towers/3 enemies/5 waves/path map', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const tpl = path.join(root, 'templates', 'tower-slice', 'Assets', 'Game')
  for (const name of ['TowerContent.cs', 'TowerRun.cs']) {
    const src = fs.readFileSync(path.join(tpl, 'Runtime', name), 'utf8')
    assert.doesNotMatch(src, /using\s+UnityEngine|:\s*MonoBehaviour/)
  }
  const runtimeAsm = JSON.parse(fs.readFileSync(path.join(tpl, 'Runtime', 'Tower.Runtime.asmdef'), 'utf8'))
  assert.equal(runtimeAsm.noEngineReferences, true)
  const testsAsm = JSON.parse(fs.readFileSync(path.join(tpl, 'Tests', 'EditMode', 'Tower.Tests.EditMode.asmdef'), 'utf8'))
  assert.ok(testsAsm.references.includes('Tower.Runtime'))
  assert.ok(testsAsm.references.includes('UnityEngine.TestRunner'))
  const csTests = [
    fs.readFileSync(path.join(tpl, 'Tests', 'EditMode', 'TowerContentTests.cs'), 'utf8'),
    fs.readFileSync(path.join(tpl, 'Tests', 'EditMode', 'TowerRunTests.cs'), 'utf8'),
  ].join('\n')
  const testCount = (csTests.match(/\[Test\]/g) || []).length
  assert.ok(testCount >= 10, `塔防 EditMode 测试应 ≥10 条，当前 ${testCount}`)
  const file = path.join(tpl, 'Resources', 'tower-content.json')
  const result = validateTowerContentFile(file)
  assert.equal(result.valid, true, JSON.stringify(result.errors))
  assert.equal(result.summary.towerCount, 3)
  assert.equal(result.summary.enemyCount, 3)
  assert.equal(result.summary.waveCount, 5)
  assert.equal(result.summary.map.waypointCount, 6)
  assert.ok(result.summary.pathCells.length > 10)
  const schema = JSON.parse(fs.readFileSync(path.join(tpl, 'Resources', 'tower-content.schema.json'), 'utf8'))
  assert.ok(schema.$id.endsWith('tower-content.schema.json'))
  const app = fs.readFileSync(path.join(tpl, 'Presentation', 'TowerGameApp.cs'), 'utf8')
  assert.match(app, /\[GameHarness\] tower-smoke-ok/)
  assert.match(app, /Resources\.Load<TextAsset>/)
    assert.match(app, /tower-content/)
})

test('tower content: validator catches duplicate ids, unknown enemy refs, diagonal path and bad ranges', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const file = path.join(root, 'templates', 'tower-slice', 'Assets', 'Game', 'Resources', 'tower-content.json')
  const base = JSON.parse(fs.readFileSync(file, 'utf8'))
  const clone = () => JSON.parse(JSON.stringify(base))
  assert.equal(validateTowerContent(base).valid, true)

  const dup = clone(); dup.towers[1].id = dup.towers[0].id
  assert.equal(validateTowerContent(dup).valid, false)
  const badRef = clone(); badRef.waves[0].groups[0].enemyId = 'ghost'
  assert.ok(validateTowerContent(badRef).errors.some(e => /未定义的敌人/.test(e.message)))
  const diag = clone(); diag.map.waypoints[1] = { x: 2, y: 2 }
  assert.ok(validateTowerContent(diag).errors.some(e => /水平或垂直/.test(e.message)))
  const badRange = clone(); badRange.towers[0].cost = 5
  assert.equal(validateTowerContent(badRange).valid, false)
  const badWave = clone(); badWave.waves[1].index = 9
  assert.ok(validateTowerContent(badWave).errors.some(e => /连续递增/.test(e.message)))
  assert.equal(parseTowerContent('{oops').valid, false)
  assert.ok(pathCellsFromMap(base.map).some(c => c.x === 1 && c.y === 1))
})

test('scaffoldUnityProject supports tower template with build scene and keeps survivor as default', () => {
  const ws = tempDir()
  initDemo(ws)
  const fakeEditor = path.join(ws, 'Unity.exe')
  fs.writeFileSync(fakeEditor, '')
  updateProject(ws, { editor_path: fakeEditor })
  const result = scaffoldUnityProject(ws, { template: 'tower' })
  assert.equal(result.alreadyInitialized, false)
  assert.equal(result.template, 'tower')
  for (const rel of [
    ['Assets', 'Game', 'Runtime', 'TowerContent.cs'],
    ['Assets', 'Game', 'Runtime', 'TowerRun.cs'],
    ['Assets', 'Game', 'Presentation', 'TowerGameApp.cs'],
    ['Assets', 'Game', 'Resources', 'tower-content.json'],
    ['Assets', 'Game', 'Tests', 'EditMode', 'TowerRunTests.cs'],
    ['Assets', 'Game', 'Editor', 'BuildGame.cs'],
  ]) assert.ok(fs.existsSync(path.join(result.unityProject, ...rel)), rel.join('/'))
  const bs = fs.readFileSync(path.join(result.unityProject, 'ProjectSettings', 'EditorBuildSettings.asset'), 'utf8')
  assert.match(bs, /path: Assets\/Game\/Scenes\/Main\.unity/)
  assert.match(bs, /enabled: 1/)
  assert.equal(scaffoldUnityProject(ws, { template: 'tower' }).alreadyInitialized, true)
  const defaultWs = tempDir()
  initDemo(defaultWs)
  assert.equal(scaffoldUnityProject(defaultWs).template, 'survivor', '默认模板仍是 survivor')
})

test('tower studio + round brief: state fields complete, stage uses tower content hash, brief sim line, inbox/version/playtest/export all work', async () => {
  const ws = tempDir()
  initDemo(ws)
  const fakeEditor = path.join(ws, 'Unity.exe')
  fs.writeFileSync(fakeEditor, '')
  updateProject(ws, { editor_path: fakeEditor })
  scaffoldUnityProject(ws, { template: 'tower' })
  writeStudioExe(ws)
  const now = new Date().toISOString()
  writeFakeJob(ws, { id: 'job-tower-tests', preset: 'unity_editmode_tests', label: 'EditMode 测试', status: 'passed', started_at: now, finished_at: now, tests: { total: 12, passed: 12, failed: 0, result: 'Passed' } })
  writeFakeJob(ws, { id: 'job-tower-build', preset: 'unity_build_windows', label: 'Windows 打包', status: 'passed', started_at: now, finished_at: now })
  await addVersion(ws, { title: '第一版', summary: ['塔防能玩了'] })
  const contentFile = path.join(ws, 'UnityProject', 'Assets', 'Game', 'Resources', 'tower-content.json')
  let state = buildStudioState(ws, null)
  assert.equal(state.template, 'tower')
  assert.equal(state.stage.index, 1, '默认模板内容且无模组时停在「能玩了」')
  assert.equal(state.stage.label, '能玩了')
  for (const key of ['version', 'confidence', 'stale', 'shots', 'sim', 'export', 'round', 'facts']) assert.ok(key in state, 'state 缺字段 ' + key)
  assert.equal(state.sim, null)
  assert.equal(state.export.ready, true)

  const data = JSON.parse(fs.readFileSync(contentFile, 'utf8'))
  data.run.startGold = 140
  fs.writeFileSync(contentFile, JSON.stringify(data, null, 2) + '\n')
  state = buildStudioState(ws, null)
  assert.equal(state.stage.index, 2, 'tower-content 与默认模板不同后进入「有内容了」')
  assert.equal(state.stage.label, '有内容了')

  appendInboxEntry(ws, '第二波太难了', 'say')
  recordPlaytest(ws, { fun: 4, minutes: 3, stuck: '金币不够', bored: '前期有点慢', wish: '加一种飞行怪', build_label: '第 1 版' })
  const brief = buildRoundBrief(ws)
  assert.equal(brief.template, 'tower')
  assert.equal(brief.inbox.pending_count, 1)
  assert.equal(brief.latest_playtest.fun, 4)
  const briefText = formatRoundBrief(brief)
  assert.match(briefText, /还没有机器人试跑结果。/)
  assert.match(briefText, /第二波太难了/)
  assert.equal(brief.stale.tests, false)

  const zip = exportBuild(ws)
  assert.equal(zip.ok, true, zip.error || '')
  assert.ok(fs.existsSync(zip.path))
  const v2 = await addVersion(ws, { title: '第二版', summary: ['改了金币'] })
  const snap = createSnapshot(ws, { reason: 'test', summary: 'tower rollback' })
  const restore = computeRestoreTarget([{ seq: 1, snapshot_id: snap.seq }, { seq: v2.seq, snapshot_id: snap.seq }, { seq: 3, snapshot_id: snap.seq }], listSnapshots(ws))
  assert.ok(restore && restore.seq === snap.seq)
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

test('parseUnityLog extracts compile errors, warnings and build failure signals', () => {
  const log = [
    'Assets/Game/Runtime/GridRun.cs(12,7): error CS1002: ; expected',
    'Assets/Game/Runtime/GridRun.cs(12,7): error CS1002: ; expected',
    'Assets/Game/Runtime/GridRun.cs(30,3): warning CS0162: Unreachable code detected',
    'Scripts have compiler errors.',
    '[GameHarness] Windows build failed: Failed, errors=0',
    'Some unrelated info line',
  ].join('\n')
  const parsed = parseUnityLog(log)
  assert.equal(parsed.hasCompilerErrors, true)
  assert.equal(parsed.compileErrors.length, 1)
  assert.deepEqual(parsed.compileErrors[0], {
    file: 'Assets/Game/Runtime/GridRun.cs', line: 12, column: 7, code: 'CS1002', message: '; expected',
  })
  assert.equal(parsed.warnings.length, 1)
  assert.equal(parsed.warnings[0].code, 'CS0162')
  assert.ok(parsed.genericErrors.some(line => /Scripts have compiler errors/.test(line)))
  assert.ok(parsed.genericErrors.some(line => /Windows build failed/.test(line)))
})

test('parseNUnitXml extracts summary and failed test messages', () => {
  const xml = `<?xml version="1.0" encoding="utf-8"?>
<test-run id="2" total="3" passed="2" failed="1" skipped="0" inconclusive="0" result="Failed" duration="1.25">
  <test-suite type="TestFixture" name="GridRunTests">
    <test-case name="Moves" fullname="Game.Tests.GridRunTests.Moves" result="Passed" />
    <test-case name="Kills" fullname="Game.Tests.GridRunTests.Kills" result="Failed">
      <failure>
        <message><![CDATA[Expected: 2&#10;But was: 1]]></message>
        <stack-trace>at Game.Tests.GridRunTests.Kills () [0x00001] in Assets/Game/Tests/EditMode/GridRunTests.cs:42</stack-trace>
      </failure>
    </test-case>
  </test-suite>
</test-run>`
  const parsed = parseNUnitXml(xml)
  assert.equal(parsed.total, 3)
  assert.equal(parsed.passed, 2)
  assert.equal(parsed.failed, 1)
  assert.equal(parsed.result, 'Failed')
  assert.equal(parsed.failures.length, 1)
  assert.equal(parsed.failures[0].fullname, 'Game.Tests.GridRunTests.Kills')
  assert.match(parsed.failures[0].message, /Expected: 2/)
  assert.equal(parsed.failures[0].stackTop.length, 1)
})

test('inspectUnityProject reports structure and ensureUnityBridge installs the bridge', () => {
  const ws = tempDir()
  initDemo(ws)
  const fakeEditor = path.join(ws, 'Unity.exe')
  fs.writeFileSync(fakeEditor, '')
  updateProject(ws, { editor_path: fakeEditor })
  const result = scaffoldUnityProject(ws, { template: 'rollball' })
  assert.ok(fs.existsSync(path.join(result.unityProject, 'Assets', 'GameHarness', 'Editor', 'HarnessBridge.cs')))
  fs.mkdirSync(path.join(result.unityProject, 'ProjectSettings'), { recursive: true })
  fs.writeFileSync(
    path.join(result.unityProject, 'ProjectSettings', 'ProjectVersion.txt'),
    'm_EditorVersion: 6000.7.1f1\n',
  )
  fs.writeFileSync(
    path.join(result.unityProject, 'ProjectSettings', 'EditorBuildSettings.asset'),
    'EditorBuildSettings:\n  m_Scenes:\n  - enabled: 1\n    path: Assets/Game/Scenes/Main.unity\n',
  )
  const info = inspectUnityProject(readProject(ws), ws)
  assert.equal(info.unityVersion, '6000.7.1f1')
  assert.equal(info.testFrameworkVersion, '1.9.0')
  assert.equal(info.bridgeInstalled, true)
  assert.ok(info.scenes.includes('Assets/Game/Scenes/Main.unity'))
  assert.equal(info.buildScenes.length, 1)
  assert.ok(info.assemblies.some(asm => asm.name === 'RollBall.Core'))
  assert.ok(info.assemblies.some(asm => asm.name === 'GameHarness.Bridge.Editor'))
  assert.ok(info.counts.prefabs === 0)
  const text = formatInspection(info)
  assert.match(text, /Unity 工程：/)
  assert.match(text, /RollBall\.Core/)
  assert.match(text, /编辑器桥：已安装/)

  fs.rmSync(path.join(result.unityProject, 'Assets', 'GameHarness'), { recursive: true, force: true })
  const ensured = ensureUnityBridge(readProject(ws), ws)
  assert.equal(ensured.installedNow, true)
  assert.ok(fs.existsSync(path.join(result.unityProject, 'Assets', 'GameHarness', 'Editor', 'HarnessBridge.cs')))
  assert.ok(fs.existsSync(path.join(result.unityProject, 'Assets', 'GameHarness', 'Editor', 'GameHarness.Bridge.Editor.asmdef')))
})

test('inspectUnityProject reads Test Framework from packages-lock fallback', () => {
  const ws = tempDir()
  initDemo(ws)
  const projectRoot = path.join(ws, 'UnityProject')
  fs.mkdirSync(path.join(projectRoot, 'Packages'), { recursive: true })
  fs.writeFileSync(path.join(projectRoot, 'Packages', 'manifest.json'), JSON.stringify({ dependencies: {} }))
  fs.writeFileSync(
    path.join(projectRoot, 'Packages', 'packages-lock.json'),
    JSON.stringify({ dependencies: { 'com.unity.test-framework': { version: '1.9.0', source: 'builtin', depth: 0 } } }),
  )
  const info = inspectUnityProject(readProject(ws), ws)
  assert.equal(info.testFrameworkVersion, '1.9.0')
  assert.equal(info.testFrameworkSource, 'builtin')
  assert.equal(info.warnings.some(w => /test-framework|测试预设不可用|未配置/.test(w)), false)
  const text = formatInspection(info)
  assert.match(text, /Test Framework 1\.9\.0（builtin）/)

  fs.rmSync(path.join(projectRoot, 'Packages', 'packages-lock.json'))
  const missing = inspectUnityProject(readProject(ws), ws)
  assert.equal(missing.testFrameworkVersion, '')
  assert.ok(missing.warnings.some(w => /packages-lock\.json/.test(w)))
})

test('inspectUnityProject diagnostics finds missing scripts, unresolved refs, scene/prefab structure and build issues', () => {
  const ws = tempDir()
  initDemo(ws)
  const projectRoot = path.join(ws, 'UnityProject')
  for (const dir of ['ProjectSettings', 'Packages', 'Assets/Scripts', 'Assets/Scenes', 'Assets/Prefabs', 'Assets/GameHarness/Editor']) {
    fs.mkdirSync(path.join(projectRoot, dir), { recursive: true })
  }
  fs.writeFileSync(path.join(projectRoot, 'ProjectSettings', 'ProjectVersion.txt'), 'm_EditorVersion: 6000.7.1f1\n')
  fs.writeFileSync(path.join(projectRoot, 'ProjectSettings', 'EditorBuildSettings.asset'), 'EditorBuildSettings:\n  m_Scenes:\n  - enabled: 1\n    path: Assets/Scenes/Main.unity\n  - enabled: 0\n    path: Assets/Scenes/Missing.unity\n')
  fs.writeFileSync(path.join(projectRoot, 'Packages', 'manifest.json'), JSON.stringify({ dependencies: { 'com.unity.test-framework': '1.9.0' } }))
  fs.writeFileSync(path.join(projectRoot, 'Assets', 'Scripts', 'Player.cs'), 'public class Player {}')
  const known = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
  const missingAsset = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'
  const missingPrefab = 'cccccccccccccccccccccccccccccccc'
  const missingScript = 'dddddddddddddddddddddddddddddddd'
  const builtin = '0000000000000000f000000000000000'
  const zero = '00000000000000000000000000000000'
  fs.writeFileSync(path.join(projectRoot, 'Assets', 'Scripts', 'Player.cs.meta'), `fileFormatVersion: 2\nguid: ${known}\n`)
  fs.writeFileSync(path.join(projectRoot, 'Assets', 'Scenes', 'Main.unity'), `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!1 &1
GameObject:
  m_Name: Player
--- !u!4 &2
Transform:
  m_GameObject: {fileID: 1}
  m_Father: {fileID: 0}
--- !u!114 &3
MonoBehaviour:
  m_GameObject: {fileID: 1}
  m_Script: {fileID: 11500000, guid: ${known}, type: 3}
--- !u!1 &4
GameObject:
  m_Name: "Enemy"
--- !u!4 &5
Transform:
  m_GameObject: {fileID: 4}
  m_Father: {fileID: 0}
--- !u!114 &6
MonoBehaviour:
  m_GameObject: {fileID: 4}
  m_Script: {fileID: 0}
--- !u!1 &8
GameObject:
  m_Name: Ghost
--- !u!4 &9
Transform:
  m_GameObject: {fileID: 8}
  m_Father: {fileID: 0}
--- !u!114 &10
MonoBehaviour:
  m_GameObject: {fileID: 8}
  m_Script: {fileID: 11500000, guid: ${missingScript}, type: 3}
--- !u!23 &11
MeshRenderer:
  m_Materials:
  - {fileID: 2100000, guid: ${missingAsset}, type: 2}
  - {fileID: 10303, guid: ${builtin}, type: 0}
--- !u!1001 &12
PrefabInstance:
  m_SourcePrefab: {fileID: 100100000, guid: ${missingPrefab}, type: 3}
`)
  fs.writeFileSync(path.join(projectRoot, 'Assets', 'Prefabs', 'Crate.prefab'), `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!1 &20
GameObject:
  m_Name: Crate
--- !u!4 &21
Transform:
  m_GameObject: {fileID: 20}
  m_Father: {fileID: 0}
--- !u!114 &22
MonoBehaviour:
  m_GameObject: {fileID: 20}
  m_Script: {fileID: 11500000, guid: ${known}, type: 3}
--- !u!1 &23
GameObject:
  m_Name: Broken
--- !u!4 &24
Transform:
  m_GameObject: {fileID: 23}
  m_Father: {fileID: 0}
--- !u!114 &25
MonoBehaviour:
  m_GameObject: {fileID: 23}
  m_Script: {fileID: 11500000, guid: ${zero}, type: 3}
`)
  fs.writeFileSync(path.join(projectRoot, 'Assets', 'GameHarness', 'Editor', 'BuildGame.cs'), 'namespace GameHarness.EditorTools { public class BuildGame {} }\n')

  const info = inspectUnityProject(readProject(ws), ws)
  const d = info.diagnostics
  const codes = new Set(d.issues.map(issue => issue.code))
  assert.ok(codes.has('MISSING_SCRIPT'))
  assert.ok(codes.has('UNRESOLVED_SCRIPT_GUID'))
  assert.ok(codes.has('UNRESOLVED_ASSET_REFERENCE'))
  assert.ok(codes.has('BUILD_SCENE_MISSING'))
  assert.ok(codes.has('BUILD_SCRIPT_MISSING_METHOD'))
  assert.equal(d.summary.errors, 2)
  assert.equal(d.missing_scripts_count, 2)
  assert.ok(d.missing_scripts.some(item => item.object_name === 'Enemy' && item.file === 'Assets/Scenes/Main.unity'))
  assert.ok(d.missing_scripts.some(item => item.object_name === 'Broken' && item.file === 'Assets/Prefabs/Crate.prefab'))

  const scene = d.scenes.find(item => item.path === 'Assets/Scenes/Main.unity')
  assert.equal(scene.gameobjects, 3)
  assert.equal(scene.transforms, 3)
  assert.deepEqual([...scene.root_objects].sort(), ['Enemy', 'Ghost', 'Player'])
  assert.equal(scene.prefab_instances, 1)
  assert.equal(scene.missing_scripts_count, 1)
  assert.equal(scene.unresolved_script_guids_count, 1)
  assert.equal(scene.unresolved_reference_guids_count, 2)

  const prefab = d.prefabs.find(item => item.path === 'Assets/Prefabs/Crate.prefab')
  assert.equal(prefab.gameobjects, 2)
  assert.deepEqual([...prefab.root_objects].sort(), ['Broken', 'Crate'])
  assert.equal(prefab.missing_scripts_count, 1)

  assert.ok(d.missing_references.some(row => row.guid === missingAsset && row.kind === 'asset'))
  assert.ok(d.missing_references.some(row => row.guid === missingPrefab && row.kind === 'prefab'))
  assert.ok(d.missing_references.some(row => row.guid === missingScript && row.kind === 'script'))
  assert.equal(d.missing_references.some(row => row.guid === builtin), false)
  assert.deepEqual(d.build_config.missing_scene_files, ['Assets/Scenes/Missing.unity'])
  assert.equal(d.build_config.enabled_scenes, 1)
  assert.equal(d.build_config.total_scenes, 2)
  assert.equal(d.build_config.build_script_installed, true)
  assert.equal(d.build_config.build_script_has_build_windows, false)

  const text = formatInspection(info)
  assert.match(text, /诊断：错误 2/)
  assert.match(text, /场景结构：/)
  assert.match(text, /根对象：Player, Enemy, Ghost/)
  assert.match(text, /预制体结构：/)
  assert.match(text, /缺失脚本明细：/)
  assert.match(text, /GameObject Enemy/)
  assert.match(text, /BUILD_SCRIPT_MISSING_METHOD/)
  assert.match(text, /构建配置：启用场景 1\/2/)
})

test('inspectUnityProject marks binary serialized assets and Build Settings as unparsed instead of reporting empty', () => {
  const ws = tempDir()
  initDemo(ws)
  const projectRoot = path.join(ws, 'UnityProject')
  for (const dir of ['ProjectSettings', 'Packages', 'Assets/Scripts', 'Assets/Scenes', 'Assets/Prefabs']) {
    fs.mkdirSync(path.join(projectRoot, dir), { recursive: true })
  }
  fs.writeFileSync(path.join(projectRoot, 'ProjectSettings', 'ProjectVersion.txt'), 'm_EditorVersion: 6000.2.6f2\n')
  const binaryBuildSettings = Buffer.concat([Buffer.alloc(12), Buffer.from('EditorBuildSettings'), Buffer.alloc(16), Buffer.from('Assets/Scenes/Missing.unity'), Buffer.alloc(8)])
  fs.writeFileSync(path.join(projectRoot, 'ProjectSettings', 'EditorBuildSettings.asset'), binaryBuildSettings)
  fs.writeFileSync(path.join(projectRoot, 'Packages', 'manifest.json'), JSON.stringify({ dependencies: { 'com.unity.test-framework': '1.6.0' } }))
  const fakeGuid = 'f5f67c52d1564df4a8936ccd202a3bd8'
  const binaryScene = Buffer.concat([Buffer.alloc(12), Buffer.from('OcclusionCullingSettings'), Buffer.from(`guid: ${fakeGuid}`), Buffer.alloc(16)])
  fs.writeFileSync(path.join(projectRoot, 'Assets', 'Scenes', 'Play.unity'), binaryScene)
  fs.writeFileSync(path.join(projectRoot, 'Assets', 'Prefabs', 'Block.prefab'), binaryScene)
  fs.writeFileSync(path.join(projectRoot, 'Assets', 'Scenes', 'Main.unity'), `%YAML 1.1
%TAG !u! tag:unity3d.com,2011:
--- !u!1 &1
GameObject:
  m_Name: Main
--- !u!4 &2
Transform:
  m_GameObject: {fileID: 1}
  m_Father: {fileID: 0}
`)

  const info = inspectUnityProject(readProject(ws), ws)
  const d = info.diagnostics
  const codes = new Set(d.issues.map(issue => issue.code))
  assert.ok(codes.has('BINARY_SERIALIZED_ASSET'))
  assert.equal(codes.has('UNRESOLVED_SCRIPT_GUID'), false, 'binary assets must not emit bogus unresolved GUID warnings')
  assert.equal(codes.has('BUILD_SCENE_MISSING'), false, 'binary Build Settings must not pretend the scene list was parsed')
  assert.equal(d.summary.binary_serialized_files, 2)
  assert.equal(d.summary.binary_serialized_scenes, 1)
  assert.equal(d.summary.binary_serialized_prefabs, 1)
  assert.equal(d.summary.unresolved_scripts, 0)
  assert.equal(d.build_config.settings_format, 'binary')
  assert.equal(d.build_config.settings_binary, true)
  assert.equal(d.build_config.total_scenes, 0)
  const binarySceneRow = d.scenes.find(item => item.path === 'Assets/Scenes/Play.unity')
  assert.equal(binarySceneRow.binary_serialized, true)
  assert.equal(binarySceneRow.parsed, false)
  assert.equal(binarySceneRow.gameobjects, 0)
  const yamlSceneRow = d.scenes.find(item => item.path === 'Assets/Scenes/Main.unity')
  assert.equal(yamlSceneRow.binary_serialized, undefined)
  assert.equal(yamlSceneRow.gameobjects, 1)
  assert.deepEqual(yamlSceneRow.root_objects, ['Main'])
  assert.equal(d.prefabs.find(item => item.path === 'Assets/Prefabs/Block.prefab').binary_serialized, true)

  const text = formatInspection(info)
  assert.match(text, /二进制资源 2/)
  assert.match(text, /构建配置：Build Settings 为二进制序列化/)
  assert.match(text, /Assets\/Scenes\/Play\.unity：二进制序列化（静态 inspect 未解析层级/)
  assert.doesNotMatch(text, /Assets\/Scenes\/Play\.unity：0 对象/)
})

test('ensureUnityBuildScript installs bundled BuildGame.cs once and respects existing helpers', () => {
  const ws = tempDir()
  initDemo(ws)
  const projectRoot = path.join(ws, 'UnityProject')
  fs.mkdirSync(path.join(projectRoot, 'Assets'), { recursive: true })
  const first = ensureUnityBuildScript(readProject(ws), ws)
  assert.equal(first.installedNow, true)
  assert.equal(first.source, 'bundled')
  const dest = path.join(projectRoot, 'Assets', 'GameHarness', 'Editor', 'BuildGame.cs')
  assert.ok(fs.existsSync(dest))
  const code = fs.readFileSync(dest, 'utf8')
  assert.match(code, /EditorBuildSettings\.scenes/)
  assert.match(code, /Windows build succeeded/)
  assert.match(code, /No enabled scenes in Build Settings/)
  assert.doesNotMatch(code, /FindAssets\("t:Scene"/)
  assert.doesNotMatch(code, /EnsurePlaceholderScene/)
  const second = ensureUnityBuildScript(readProject(ws), ws)
  assert.equal(second.installedNow, false)
  assert.equal(second.source, 'installed')

  const ws2 = tempDir()
  initDemo(ws2)
  const root2 = path.join(ws2, 'UnityProject')
  fs.mkdirSync(path.join(root2, 'Assets', 'Game', 'Editor'), { recursive: true })
  fs.writeFileSync(
    path.join(root2, 'Assets', 'Game', 'Editor', 'BuildGame.cs'),
    'namespace GameHarness.EditorTools { public static class BuildGame { public static void BuildWindows() {} } }',
  )
  const existing = ensureUnityBuildScript(readProject(ws2), ws2)
  assert.equal(existing.installedNow, false)
  assert.equal(existing.source, 'existing')
  assert.equal(fs.existsSync(path.join(root2, 'Assets', 'GameHarness', 'Editor', 'BuildGame.cs')), false)

  const ws3 = tempDir()
  initDemo(ws3)
  const root3 = path.join(ws3, 'UnityProject')
  fs.mkdirSync(path.join(root3, 'Assets', 'Editor'), { recursive: true })
  fs.writeFileSync(
    path.join(root3, 'Assets', 'Editor', 'BuildGame.cs'),
    'namespace GameHarness.EditorTools { public static class BuildGame { } }',
  )
  assert.throws(() => ensureUnityBuildScript(readProject(ws3), ws3), err => err.code === 'BUILD_HELPER_CONFLICT')
})

test('buildEditorBridgeCommand and request payload validate inputs and set defaults', () => {
  const ws = tempDir()
  initDemo(ws)
  const fakeEditor = path.join(ws, 'Unity.exe')
  fs.writeFileSync(fakeEditor, '')
  updateProject(ws, { editor_path: fakeEditor })
  fs.mkdirSync(path.join(ws, 'UnityProject'), { recursive: true })
  const spec = buildEditorBridgeCommand(readProject(ws), ws, {
    requestPath: path.join(ws, 'req.json'),
    responsePath: path.join(ws, 'resp.json'),
    action: 'add_object',
  })
  assert.equal(spec.preset, 'unity_bridge')
  assert.ok(spec.args.includes('-executeMethod'))
  assert.ok(spec.args.includes('GameHarness.Bridge.HarnessBridge.Run'))
  assert.equal(spec.env.GAME_HARNESS_BRIDGE_REQUEST, path.join(ws, 'req.json'))
  assert.equal(spec.env.GAME_HARNESS_BRIDGE_RESPONSE, path.join(ws, 'resp.json'))

  const parsed = buildRequestPayload('list_assets', { filter: 'Cube' })
  assert.deepEqual(parsed, { action: 'list_assets', asset_folder: 'Assets', asset_type: 'all', filter: 'Cube' })
  const added = buildRequestPayload('add_object', { name: 'Hero', primitive: 'cube', position: [1, 2, 3], material_path: 'Assets/M.mat' })
  assert.equal(added.save, true)
  assert.deepEqual(added.position, [1, 2, 3])
  assert.equal(buildRequestPayload('assign_material', { object_path: 'A', material_path: 'Assets/M.mat' }).save, true)
  assert.throws(() => buildRequestPayload('nope', {}), err => err.code === 'INVALID_ACTION')
})

test('diagnoseUnityJob returns structured compile errors and per-job test failures', async () => {
  const ws = tempDir()
  initDemo(ws)
  const logJob = startJob(ws, {
    command: process.execPath,
    args: ['-e', "console.log('Assets/Game/Broken.cs(4,9): error CS1002: ; expected'); console.log('Scripts have compiler errors.'); process.exit(1)"],
    label: 'broken compile',
  })
  const finished = await waitForJob(ws, logJob.id, { timeoutMs: 10000 })
  assert.equal(finished.status, 'failed')
  const diag = diagnoseUnityJob(ws, logJob.id)
  assert.equal(diag.ok, false)
  assert.equal(diag.verified, false)
  assert.equal(diag.compileErrors.length, 1)
  assert.equal(diag.compileErrors[0].file, 'Assets/Game/Broken.cs')
  assert.match(formatDiagnosis(diag), /编译错误（1）/)
  assert.match(formatDiagnosis(diag), /Broken\.cs\(4,9\) \[CS1002\]/)

  const failingXml = sampleTestXml({ total: 2, passed: 1, failed: 1 })
  const failingJob = await passedJob(ws, { preset: 'unity_editmode_tests', xml: failingXml })
  const testDiag = diagnoseUnityJob(ws, failingJob.id)
  assert.equal(testDiag.ok, false)
  assert.equal(testDiag.tests.failed, 1)
  assert.equal(testDiag.job.test_results_path, failingJob.test_results_path)
  assert.match(formatDiagnosis(testDiag), /EditMode 测试：1\/2 未全部通过\/未验证，1 失败/)
  assert.match(formatDiagnosis(testDiag), /失败：Tests\.Fails — boom/)
})

test('diagnoseUnityJob treats tests=null as unverified/failed and ignores shared legacy XML', async () => {
  const ws = tempDir()
  initDemo(ws)
  const resultsDir = path.join(ws, '.game-harness', 'test-results')
  fs.mkdirSync(resultsDir, { recursive: true })
  // A legacy shared XML must never be picked up for an unrelated job.
  fs.writeFileSync(path.join(resultsDir, 'editmode.xml'), sampleTestXml({ total: 5, passed: 5 }))

  const job = await quickJob(ws, {
    preset: 'unity_editmode_tests',
    command: process.execPath,
    args: ['-e', "console.log('[GameHarness] test log with no per-job xml')"],
  })
  assert.equal(job.status, 'passed')
  assert.equal(job.tests, null)
  const diag = diagnoseUnityJob(ws, job.id)
  assert.equal(diag.tests, null)
  assert.equal(diag.ok, false)
  assert.ok(diag.reasons.some(reason => /缺少本任务的测试结果 XML/.test(reason)))
  const text = formatDiagnosis(diag)
  assert.match(text, /未通过\/未验证/)
  assert.match(text, /EditMode 测试：未验证（缺少或无法解析本任务的测试结果 XML）/)

  // XML is isolated per job: another job's passing XML cannot validate this job.
  const other = await passedJob(ws, { preset: 'unity_editmode_tests', xml: sampleTestXml({ total: 7, passed: 7 }) })
  const otherDiag = diagnoseUnityJob(ws, other.id)
  assert.equal(otherDiag.ok, true)
  assert.equal(otherDiag.tests.passed, 7)
  assert.equal(diagnoseUnityJob(ws, job.id).ok, false)
})

test('diagnoseUnityJob requires build success marker and checks skipped tests', async () => {
  const ws = tempDir()
  initDemo(ws)
  const buildNoMarker = await passedJob(ws, { preset: 'unity_build_windows', log: 'some log without marker' })
  const diag = diagnoseUnityJob(ws, buildNoMarker.id)
  assert.equal(diag.ok, false)
  assert.ok(diag.reasons.some(reason => /构建成功标记/.test(reason)))
  assert.ok(diag.reasons.some(reason => /实际打包场景清单/.test(reason)))

  const buildWithScenes = await passedJob(ws, {
    preset: 'unity_build_windows',
    log: [
      '[GameHarness] Windows build scenes (1): Assets/Game/Scenes/Main.unity',
      '[GameHarness] Windows build succeeded: C:/Builds/GameHarness.exe (123 bytes)',
    ].join('\n'),
  })
  const sceneDiag = diagnoseUnityJob(ws, buildWithScenes.id)
  assert.equal(sceneDiag.ok, true)
  assert.deepEqual(sceneDiag.buildScenes.scenes, ['Assets/Game/Scenes/Main.unity'])
  assert.match(formatDiagnosis(sceneDiag), /打包场景（1）：Assets\/Game\/Scenes\/Main\.unity/)
  const buildMismatch = await passedJob(ws, {
    preset: 'unity_build_windows',
    log: [
      '[GameHarness] Windows build scenes (2): Assets/Game/Scenes/Main.unity',
      '[GameHarness] Windows build succeeded: C:/Builds/GameHarness.exe (123 bytes)',
    ].join('\n'),
  })
  assert.equal(diagnoseUnityJob(ws, buildMismatch.id).ok, false)

  const skippedXml = sampleTestXml({ total: 7, passed: 6, failed: 0, skipped: 1, result: 'Passed' })
  const skippedJob = await passedJob(ws, { preset: 'unity_editmode_tests', xml: skippedXml })
  const skippedDiag = diagnoseUnityJob(ws, skippedJob.id)
  assert.equal(skippedDiag.ok, false)
  assert.ok(skippedDiag.reasons.some(reason => /跳过/.test(reason)))

  // Content load/fallback must be observable from the log and a fallback is not a passing run.
  const loaded = await passedJob(ws, { log: '[GameHarness] grid-content-loaded id=my-slice schemaVersion=1 source=resources' })
  const loadedDiag = diagnoseUnityJob(ws, loaded.id)
  assert.equal(loadedDiag.ok, true)
  assert.equal(loadedDiag.content.status, 'loaded')
  assert.equal(loadedDiag.content.id, 'my-slice')
  assert.match(formatDiagnosis(loadedDiag), /内容：id=my-slice/)
  const fallback = await passedJob(ws, { log: '[GameHarness] grid-content-fallback id=gridrun-default reason=missing-asset' })
  const fallbackDiag = diagnoseUnityJob(ws, fallback.id)
  assert.equal(fallbackDiag.ok, false)
  assert.equal(fallbackDiag.content.status, 'fallback')
  assert.ok(fallbackDiag.reasons.some(reason => /内容回退到内置默认/.test(reason)))
  assert.match(formatDiagnosis(fallbackDiag), /内容：回退内置默认/)
})

test('unity_playmode_tests snapshots XML, diagnoses platform, and rejects mismatched platform', async () => {
  const ws = tempDir()
  initDemo(ws)
  const playJob = await passedJob(ws, {
    preset: 'unity_playmode_tests',
    log: 'PlayMode 2/2 passed',
    xml: sampleTestXml({ total: 2, passed: 2, platform: 'PlayMode' }),
  })
  assert.equal(playJob.tests.total, 2)
  assert.equal(playJob.tests.platform, 'PlayMode')
  assert.ok(playJob.test_results_path.endsWith(`playmode-${playJob.id}.xml`))
  const diag = diagnoseUnityJob(ws, playJob.id)
  assert.equal(diag.ok, true)
  assert.equal(diag.job.test_platform, 'PlayMode')
  assert.equal(diag.tests.platform, 'PlayMode')
  assert.match(formatDiagnosis(diag), /PlayMode 测试：2\/2 通过/)
  const verified = verifyEvidence(ws, `${playJob.id} passed；PlayMode 2/2 通过`)
  assert.equal(verified.checks[0].tests.platform, 'PlayMode')

  const wrongPlatformJob = await passedJob(ws, {
    preset: 'unity_editmode_tests',
    log: 'EditMode 2/2 passed',
    xml: sampleTestXml({ total: 2, passed: 2, platform: 'PlayMode' }),
  })
  const wrongDiag = diagnoseUnityJob(ws, wrongPlatformJob.id)
  assert.equal(wrongDiag.ok, false)
  assert.ok(wrongDiag.reasons.some(reason => /测试 XML 平台为 PlayMode，不是 EditMode/.test(reason)))
  assert.throws(
    () => verifyEvidence(ws, `${wrongPlatformJob.id} passed`),
    err => err.code === 'EVIDENCE_TESTS_PLATFORM_MISMATCH',
  )
})

test('task acceptance requires matching test platform and accepts either for generic test wording', async () => {
  const ws = tempDir()
  initDemo(ws)
  const editTask = createTask(ws, { title: 'EditMode 任务', acceptance: 'EditMode 测试通过' })
  const playTask = createTask(ws, { title: 'PlayMode 任务', acceptance: 'PlayMode 测试覆盖并通过' })
  const genericTask = createTask(ws, { title: '通用测试任务', acceptance: '自动化测试通过' })
  const bothTask = createTask(ws, { title: '双平台测试任务', acceptance: 'EditMode 与 PlayMode 测试都通过' })

  const compileJob = await passedJob(ws, { log: 'compile ok' })
  for (const task of [editTask, playTask, genericTask, bothTask]) {
    assert.throws(
      () => updateTask(ws, task.id, { evidence: `${compileJob.id} passed`, status: 'done' }),
      err => err.code === 'EVIDENCE_TESTS_REQUIRED',
      `${task.id} should reject compile-only evidence`,
    )
  }

  const playForEdit = await passedJob(ws, {
    preset: 'unity_playmode_tests',
    xml: sampleTestXml({ total: 1, passed: 1, platform: 'PlayMode' }),
  })
  assert.throws(
    () => updateTask(ws, editTask.id, { evidence: `${playForEdit.id} passed；PlayMode 1/1 通过`, status: 'done' }),
    err => err.code === 'EVIDENCE_TESTS_REQUIRED',
  )

  const playForPlay = await passedJob(ws, {
    preset: 'unity_playmode_tests',
    xml: sampleTestXml({ total: 1, passed: 1, platform: 'PlayMode' }),
  })
  const donePlay = updateTask(ws, playTask.id, { evidence: `${playForPlay.id} passed；PlayMode 1/1 通过`, status: 'done' })
  assert.equal(donePlay.status, 'done')

  const playForGeneric = await passedJob(ws, {
    preset: 'unity_playmode_tests',
    xml: sampleTestXml({ total: 1, passed: 1, platform: 'PlayMode' }),
  })
  const doneGeneric = updateTask(ws, genericTask.id, { evidence: `${playForGeneric.id} passed；PlayMode 1/1 通过`, status: 'done' })
  assert.equal(doneGeneric.status, 'done')

  const editForBoth = await passedJob(ws, {
    preset: 'unity_editmode_tests',
    xml: sampleTestXml({ total: 1, passed: 1, platform: 'EditMode' }),
  })
  assert.throws(
    () => updateTask(ws, bothTask.id, { evidence: `${editForBoth.id} passed`, status: 'done' }),
    err => err.code === 'EVIDENCE_TESTS_REQUIRED',
  )
  const playForBoth = await passedJob(ws, {
    preset: 'unity_playmode_tests',
    xml: sampleTestXml({ total: 1, passed: 1, platform: 'PlayMode' }),
  })
  const doneBoth = updateTask(ws, bothTask.id, {
    evidence: `${editForBoth.id} passed；EditMode 1/1 通过\n${playForBoth.id} passed；PlayMode 1/1 通过`,
    status: 'done',
  })
  assert.equal(doneBoth.status, 'done')

  const editForEdit = await passedJob(ws, {
    preset: 'unity_editmode_tests',
    xml: sampleTestXml({ total: 1, passed: 1, platform: 'EditMode' }),
  })
  const doneEdit = updateTask(ws, editTask.id, { evidence: `${editForEdit.id} passed；EditMode 1/1 通过`, status: 'done' })
  assert.equal(doneEdit.status, 'done')
})

test('jobs track pid, enforce startup lock, support cancel and timeout', async () => {
  const ws = tempDir()
  initDemo(ws)
  const longSpec = {
    command: process.execPath,
    args: ['-e', 'setInterval(() => {}, 1000)'],
    label: 'long locked job',
    lock: 'unity:test-project',
    timeout_ms: 60000,
  }
  const job = startJob(ws, longSpec)
  assert.ok(Number.isInteger(job.pid) && job.pid > 0)
  assert.equal(job.lock_key, 'unity:test-project')
  assert.equal(job.timeout_ms, 60000)
  assert.throws(
    () => startJob(ws, { ...longSpec, label: 'second locked job' }),
    err => err.code === 'JOB_LOCKED' && /game_job_cancel/.test(err.message),
  )
  const cancelled = await cancelJob(ws, job.id)
  assert.equal(cancelled.status, 'cancelled')
  assert.equal(cancelled.error, 'cancelled by user')
  assert.equal(cancelled.cancel_requested, true)
  assert.ok(cancelled.pid > 0)

  const afterCancel = await quickJob(ws, {
    command: process.execPath,
    args: ['-e', "console.log('lock released after cancel')"],
    label: 'after cancel',
    lock: 'unity:test-project',
  })
  assert.equal(afterCancel.status, 'passed')
  assert.match(readJobLog(ws, afterCancel.id), /lock released after cancel/)

  const timed = await quickJob(ws, {
    command: process.execPath,
    args: ['-e', 'setInterval(() => {}, 1000)'],
    label: 'timeout job',
    timeout_ms: 300,
  })
  assert.equal(timed.status, 'timed_out')
  assert.match(timed.error, /timeout after 300 ms/)
  assert.ok(timed.finished_at)
  const jobs = listJobs(ws, 10)
  assert.ok(jobs.some(item => item.id === timed.id && item.pid > 0))
  // Stray runner specs from crashed launches must never surface as jobs.
  fs.writeFileSync(
    path.join(ws, '.game-harness', 'jobs', 'job-dead-0001.spec.json'),
    JSON.stringify({ id: 'job-dead-0001', command: process.execPath }),
    'utf8',
  )
  const afterSpec = listJobs(ws, 10)
  assert.equal(afterSpec.some(item => item.id === 'job-dead-0001'), false)
  assert.equal(afterSpec.length, jobs.length)
})

test('evidence verification checks job id, status, exit code, log, per-job tests and numeric claims', async () => {
  const ws = tempDir()
  initDemo(ws)
  const t1 = createTask(ws, { title: '证据通过的实验' })
  assert.throws(() => verifyEvidence(ws, '自由文本没有 job id'), err => err.code === 'EVIDENCE_JOB_REQUIRED')
  assert.throws(() => verifyEvidence(ws, 'job-test passed'), err => err.code === 'EVIDENCE_JOB_REQUIRED')
  assert.throws(() => verifyEvidence(ws, 'job-zzzz-0000 passed'), err => err.code === 'EVIDENCE_JOB_NOT_FOUND')

  const compileJob = await passedJob(ws, { log: 'compile ok' })
  const compileVerified = verifyEvidence(ws, `${compileJob.id} passed, exit=0`)
  assert.equal(compileVerified.checks[0].exit_code, 0)
  assert.equal(compileVerified.checks[0].tests, null)

  const failedRun = await quickJob(ws, {
    command: process.execPath,
    args: ['-e', "console.log('failed log'); process.exit(3)"],
  })
  assert.throws(() => verifyEvidence(ws, `${failedRun.id} passed`), err => err.code === 'EVIDENCE_JOB_NOT_PASSED')

  const silentRun = await quickJob(ws, {
    command: process.execPath,
    args: ['-e', 'process.exit(0)'],
  })
  assert.equal(silentRun.status, 'passed')
  assert.throws(() => verifyEvidence(ws, `${silentRun.id} passed`), err => err.code === 'EVIDENCE_LOG_EMPTY')

  const testJob = await passedJob(ws, {
    preset: 'unity_editmode_tests',
    log: 'EditMode 7/7 passed',
    xml: sampleTestXml({ total: 7, passed: 7 }),
  })
  assert.equal(testJob.tests.total, 7)
  assert.equal(testJob.tests.passed, 7)
  const testVerified = verifyEvidence(ws, `${testJob.id} passed；EditMode 7/7 通过，failed=0`)
  assert.equal(testVerified.checks[0].tests.passed, 7)
  assert.equal(testVerified.checks[0].tests.total, 7)

  assert.throws(
    () => updateTask(ws, t1.id, { evidence: `${testJob.id} passed；EditMode 6/6 通过`, status: 'done' }),
    err => err.code === 'EVIDENCE_CLAIM_MISMATCH',
  )
  assert.throws(
    () => updateTask(ws, t1.id, { evidence: `${testJob.id} passed；failed=1`, status: 'done' }),
    err => err.code === 'EVIDENCE_CLAIM_MISMATCH',
  )
  assert.throws(
    () => updateTask(ws, t1.id, { evidence: `${compileJob.id} passed；7/7 通过`, status: 'done' }),
    err => err.code === 'EVIDENCE_CLAIM_NO_TESTS',
  )
  const done = updateTask(ws, t1.id, { evidence: `${testJob.id} passed；EditMode 7/7 通过`, status: 'done' })
  assert.equal(done.status, 'done')
  assert.equal(done.evidence[0].verified.checks[0].tests.passed, 7)

  const noXmlJob = await quickJob(ws, {
    preset: 'unity_editmode_tests',
    command: process.execPath,
    args: ['-e', "console.log('no xml produced')"],
  })
  assert.throws(() => verifyEvidence(ws, `${noXmlJob.id} passed`), err => err.code === 'EVIDENCE_TESTS_MISSING')

  const skippedJob = await passedJob(ws, {
    preset: 'unity_editmode_tests',
    xml: sampleTestXml({ total: 7, passed: 6, skipped: 1, result: 'Passed' }),
  })
  assert.throws(() => verifyEvidence(ws, `${skippedJob.id} passed；6/7 通过`), err => err.code === 'EVIDENCE_TESTS_NOT_PASSED')

  // Tampering jobs/*.json test counts breaks the ledger HMAC before any count comparison.
  const jobFile = path.join(ws, '.game-harness', 'jobs', `${testJob.id}.json`)
  const jobData = JSON.parse(fs.readFileSync(jobFile, 'utf8'))
  jobData.tests.total = 8
  jobData.tests.passed = 8
  fs.writeFileSync(jobFile, JSON.stringify(jobData, null, 2))
  assert.throws(() => verifyEvidence(ws, `${testJob.id} passed`), err => err.code === 'EVIDENCE_JOB_SIGNATURE_INVALID')

  // Re-signing with the local key isolates the digest checks: XML/log edits are still caught.
  fs.writeFileSync(jobFile, `${JSON.stringify(signJobRecord(jobData), null, 2)}\n`, 'utf8')
  assert.throws(() => verifyEvidence(ws, `${testJob.id} passed`), err => err.code === 'EVIDENCE_TESTS_MISMATCH')
  const xmlFile = path.join(ws, '.game-harness', 'test-results', `editmode-${testJob.id}.xml`)
  fs.writeFileSync(xmlFile, sampleTestXml({ total: 8, passed: 8 }), 'utf8')
  assert.throws(() => verifyEvidence(ws, `${testJob.id} passed`), err => err.code === 'EVIDENCE_TESTS_MODIFIED')
  const logFile = path.join(ws, '.game-harness', 'jobs', `${testJob.id}.log`)
  fs.appendFileSync(logFile, 'tampered\n', 'utf8')
  assert.throws(() => verifyEvidence(ws, `${testJob.id} passed`), err => err.code === 'EVIDENCE_LOG_MODIFIED')
})

test('evidence ledger rejects hand-written jobs, stale evidence and reuse; test acceptance requires passing EditMode job', async () => {
  const ws = tempDir()
  initDemo(ws)
  const tA = createTask(ws, { title: '功能 A', acceptance: '功能可用' })
  const tB = createTask(ws, { title: '带测试的功能 B', acceptance: 'EditMode 测试覆盖并通过' })
  const tC = createTask(ws, { title: '功能 C', acceptance: '功能可用' })
  const tD = createTask(ws, { title: '先挂证据再改验收', acceptance: '功能可用' })

  // Hand-written job JSON and log file must be rejected even if fields look right.
  const fakeId = 'job-fake-0001'
  const jobsDir = path.join(ws, '.game-harness', 'jobs')
  fs.mkdirSync(jobsDir, { recursive: true })
  fs.writeFileSync(path.join(jobsDir, `${fakeId}.log`), 'fake passed\n', 'utf8')
  fs.writeFileSync(path.join(jobsDir, `${fakeId}.json`), JSON.stringify({
    id: fakeId,
    preset: 'unity_compile',
    label: 'forged',
    status: 'passed',
    exit_code: 0,
    started_at: new Date(Date.now() + 1000).toISOString(),
    finished_at: new Date(Date.now() + 2000).toISOString(),
    log_path: path.join(jobsDir, `${fakeId}.log`),
    log_sha256: '0'.repeat(64),
    tests: null,
  }, null, 2), 'utf8')
  assert.throws(() => verifyEvidence(ws, `${fakeId} passed`), err => err.code === 'EVIDENCE_JOB_UNSIGNED')
  assert.throws(() => updateTask(ws, tA.id, { evidence: `${fakeId} passed`, status: 'done' }), err => err.code === 'EVIDENCE_JOB_UNSIGNED')

  const compileA = await passedJob(ws, { log: 'compile A ok' })
  const doneA = updateTask(ws, tA.id, { evidence: `${compileA.id} passed`, status: 'done' })
  assert.equal(doneA.status, 'done')

  // Acceptance mentions tests: compile-only evidence is not enough.
  const compileB = await passedJob(ws, { log: 'compile B ok' })
  assert.throws(
    () => updateTask(ws, tB.id, { evidence: `${compileB.id} passed`, status: 'done' }),
    err => err.code === 'EVIDENCE_TESTS_REQUIRED',
  )
  const testB = await passedJob(ws, {
    preset: 'unity_editmode_tests',
    log: 'EditMode 3/3 passed',
    xml: sampleTestXml({ total: 3, passed: 3 }),
  })
  const doneB = updateTask(ws, tB.id, { evidence: `${testB.id} passed；EditMode 3/3 通过`, status: 'done' })
  assert.equal(doneB.status, 'done')

  // The same job cannot certify two different tasks.
  assert.throws(
    () => updateTask(ws, tC.id, { evidence: `${compileA.id} passed` }),
    err => err.code === 'EVIDENCE_JOB_REUSED',
  )
  const compileC = await passedJob(ws, { log: 'compile C ok' })
  const doneC = updateTask(ws, tC.id, { evidence: `${compileC.id} passed`, status: 'done' })
  assert.equal(doneC.status, 'done')

  // Evidence attached before a substantive task edit becomes stale for done.
  const oldJob = await passedJob(ws, { log: 'compile D before edit' })
  updateTask(ws, tD.id, { evidence: `${oldJob.id} passed` })
  updateTask(ws, tD.id, { acceptance: '功能可用，且改动后重新验证' })
  assert.throws(() => updateTask(ws, tD.id, { status: 'done' }), err => err.code === 'EVIDENCE_JOB_STALE')
  assert.throws(() => updateTask(ws, tD.id, { evidence: `${oldJob.id} passed` }), err => err.code === 'EVIDENCE_JOB_STALE')
  const newJob = await passedJob(ws, { log: 'compile D after edit' })
  const doneD = updateTask(ws, tD.id, { evidence: `${newJob.id} passed`, status: 'done' })
  assert.equal(doneD.status, 'done')
})

test('CLI mode command is the user-only switch; tool call cannot change mode', () => {
  const ws = tempDir()
  initDemo(ws)
  const toFree = spawnSync(process.execPath, [CLI_PATH, 'mode', 'free', '--workspace', ws], { encoding: 'utf8' })
  assert.equal(toFree.status, 0)
  assert.equal(readProject(ws).mode, 'free')
  const agentTry = spawnSync(process.execPath, [
    CLI_PATH, 'tool', 'game_project_update', '--workspace', ws, '--json', '{"mode":"guided"}',
  ], { encoding: 'utf8' })
  assert.notEqual(agentTry.status, 0)
  assert.match(agentTry.stderr, /MODE_USER_ONLY/)
  assert.equal(readProject(ws).mode, 'free')
  const back = spawnSync(process.execPath, [CLI_PATH, 'mode', 'guided', '--workspace', ws], { encoding: 'utf8' })
  assert.equal(back.status, 0)
  assert.equal(readProject(ws).mode, 'guided')

  // Editing only mode (or dropping mode_policy) in project.json is rejected on read; CLI can repair it.
  const projectFile = path.join(ws, '.game-harness', 'project.json')
  const rawProject = JSON.parse(fs.readFileSync(projectFile, 'utf8'))
  fs.writeFileSync(projectFile, JSON.stringify({ ...rawProject, mode: 'free', mode_policy: 'guided' }, null, 2))
  assert.throws(() => readProject(ws), err => err.code === 'MODE_POLICY_INVALID')
  const repair = spawnSync(process.execPath, [CLI_PATH, 'mode', 'guided', '--workspace', ws], { encoding: 'utf8' })
  assert.equal(repair.status, 0, repair.stderr)
  assert.equal(readProject(ws).mode_policy, 'user_only')

  const ws2 = tempDir()
  const agentInit = spawnSync(process.execPath, [
    CLI_PATH, 'tool', 'game_project_init', '--workspace', ws2, '--json',
    '{"name":"代理建 free 项目","genre":"测试","core_loop":"测试循环","mode":"free"}',
  ], { encoding: 'utf8' })
  assert.notEqual(agentInit.status, 0)
  assert.match(agentInit.stderr, /MODE_USER_ONLY/)
  assert.throws(() => readProject(ws2), err => err.code === 'NOT_FOUND')
  const userInit = spawnSync(process.execPath, [
    CLI_PATH, 'init', '--workspace', ws2, '--name', '用户建 free 项目', '--genre', '测试', '--core-loop', '测试循环', '--mode', 'free',
  ], { encoding: 'utf8' })
  assert.equal(userInit.status, 0, userInit.stderr)
  assert.equal(readProject(ws2).mode, 'free')
})

test('CLI background job returns before completion and detached supervisor still records status', async () => {
  const ws = tempDir()
  initDemo(ws)
  const started = Date.now()
  const run = spawnSync(process.execPath, [
    CLI_PATH, 'tool', 'game_custom_run', '--workspace', ws, '--json',
    JSON.stringify({
      command: process.execPath,
      args: ['-e', 'setTimeout(() => console.log("cli background done"), 2500)'],
      label: 'cli background',
    }),
  ], { encoding: 'utf8', timeout: 8000 })
  const elapsed = Date.now() - started
  assert.equal(run.status, 0, run.stderr)
  assert.ok(elapsed < 1800, `CLI should return before job finishes, took ${elapsed} ms`)
  const match = run.stdout.match(/job-[a-z0-9]+-[a-f0-9]+/)
  assert.ok(match, run.stdout)
  const job = await waitForJob(ws, match[0], { timeoutMs: 10000 })
  assert.equal(job.status, 'passed')
  assert.equal(job.exit_code, 0)
  assert.ok(job.pid > 0)
  assert.match(readJobLog(ws, job.id), /cli background done/)
})

test('MCP exposes resources/prompts and shares the workflow skill', async () => {
  const ctx = { defaultWorkspace: tempDir() }
  const init = await handleMcpMessage({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }, ctx)
  assert.ok(init.result.capabilities.resources)
  assert.ok(init.result.capabilities.prompts)
  assert.match(init.result.instructions, /game_unity_editor/)
  const resources = await handleMcpMessage({ jsonrpc: '2.0', id: 2, method: 'resources/list' }, ctx)
  assert.equal(resources.result.resources[0].uri, 'game-harness://skill/game-harness')
  const read = await handleMcpMessage({ jsonrpc: '2.0', id: 3, method: 'resources/read', params: { uri: 'game-harness://skill/game-harness' } }, ctx)
  assert.match(read.result.contents[0].text, /game_unity_inspect/)
  const prompts = await handleMcpMessage({ jsonrpc: '2.0', id: 4, method: 'prompts/list' }, ctx)
  assert.equal(prompts.result.prompts[0].name, 'game-harness-workflow')
  const prompt = await handleMcpMessage({ jsonrpc: '2.0', id: 5, method: 'prompts/get', params: { name: 'game-harness-workflow', arguments: { goal: '做一个存档模块' } } }, ctx)
  assert.match(prompt.result.messages[0].content.text, /当前用户目标：做一个存档模块/)
  const missing = await handleMcpMessage({ jsonrpc: '2.0', id: 6, method: 'resources/read', params: { uri: 'game-harness://nope' } }, ctx)
  assert.equal(missing.error.code, -32602)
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

function buildStoredZip(files) {
  const localParts = []
  const centralParts = []
  let offset = 0
  for (const file of files) {
    const name = Buffer.from(file.name, 'utf8')
    const data = Buffer.isBuffer(file.data) ? file.data : Buffer.from(String(file.data), 'utf8')
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(name.length, 26)
    localParts.push(local, name, data)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0x0800, 8)
    central.writeUInt32LE(data.length, 20)
    central.writeUInt32LE(data.length, 24)
    central.writeUInt16LE(name.length, 28)
    central.writeUInt32LE(offset, 42)
    centralParts.push(central, name)
    offset += 30 + name.length + data.length
  }
  const cd = Buffer.concat(centralParts)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(files.length, 8)
  eocd.writeUInt16LE(files.length, 10)
  eocd.writeUInt32LE(cd.length, 12)
  eocd.writeUInt32LE(offset, 16)
  return Buffer.concat([...localParts, cd, eocd])
}

function buildDeflatedZip(files) {
  const localParts = []
  const centralParts = []
  let offset = 0
  for (const file of files) {
    const name = Buffer.from(file.name, 'utf8')
    const data = Buffer.isBuffer(file.data) ? file.data : Buffer.from(String(file.data), 'utf8')
    const compressed = zlib.deflateRawSync(data)
    const declaredUncomp = file.declaredUncompSize === undefined ? data.length : file.declaredUncompSize
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6)
    local.writeUInt16LE(8, 8)
    local.writeUInt32LE(compressed.length, 18)
    local.writeUInt32LE(declaredUncomp, 22)
    local.writeUInt16LE(name.length, 26)
    localParts.push(local, name, compressed)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0x0800, 8)
    central.writeUInt16LE(8, 10)
    central.writeUInt32LE(compressed.length, 20)
    central.writeUInt32LE(declaredUncomp, 24)
    central.writeUInt16LE(name.length, 28)
    central.writeUInt32LE(offset, 42)
    centralParts.push(central, name)
    offset += 30 + name.length + compressed.length
  }
  const cd = Buffer.concat(centralParts)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(files.length, 8)
  eocd.writeUInt16LE(files.length, 10)
  eocd.writeUInt32LE(cd.length, 12)
  eocd.writeUInt32LE(offset, 16)
  return Buffer.concat([...localParts, cd, eocd])
}

function buildTestManifest() {
  const events = [
    { type: 'start', name: 'manifest', attrs: [{ name: 'package', string: 'com.example.demo' }, { name: 'versionName', string: '1.2.3' }, { name: 'versionCode', int: 123 }] },
    { type: 'start', name: 'uses-sdk', attrs: [{ name: 'minSdkVersion', int: 23 }, { name: 'targetSdkVersion', int: 35 }] },
    { type: 'start', name: 'uses-permission', attrs: [{ name: 'name', string: 'android.permission.INTERNET' }] },
    { type: 'end', name: 'uses-permission' },
    { type: 'start', name: 'application', attrs: [{ name: 'label', string: 'Demo Game' }] },
    { type: 'start', name: 'activity', attrs: [{ name: 'name', string: 'com.example.demo.MainActivity' }] },
    { type: 'start', name: 'intent-filter', attrs: [] },
    { type: 'start', name: 'action', attrs: [{ name: 'name', string: 'android.intent.action.MAIN' }] },
    { type: 'end', name: 'action' },
    { type: 'start', name: 'category', attrs: [{ name: 'name', string: 'android.intent.category.LAUNCHER' }] },
    { type: 'end', name: 'category' },
    { type: 'end', name: 'intent-filter' },
    { type: 'end', name: 'activity' },
    { type: 'end', name: 'application' },
    { type: 'end', name: 'manifest' },
  ]
  const strings = []
  const indexOf = s => {
    const i = strings.indexOf(s)
    if (i >= 0) return i
    strings.push(s)
    return strings.length - 1
  }
  for (const ev of events) {
    indexOf(ev.name)
    for (const a of ev.attrs || []) {
      indexOf(a.name)
      if (a.string !== undefined) indexOf(a.string)
    }
  }
  const offsets = []
  const dataParts = []
  let cursor = 0
  for (const s of strings) {
    const bytes = Buffer.from(s, 'utf8')
    const encoded = Buffer.concat([Buffer.from([bytes.length & 0x7f, bytes.length & 0x7f]), bytes, Buffer.from([0])])
    offsets.push(cursor)
    dataParts.push(encoded)
    cursor += encoded.length
  }
  const stringsStart = 28 + offsets.length * 4
  const pool = Buffer.alloc(stringsStart + cursor)
  pool.writeUInt16LE(0x0001, 0)
  pool.writeUInt16LE(28, 2)
  pool.writeUInt32LE(pool.length, 4)
  pool.writeUInt32LE(strings.length, 8)
  pool.writeUInt32LE(0x100, 16)
  pool.writeUInt32LE(stringsStart, 20)
  offsets.forEach((off, i) => pool.writeUInt32LE(off, 28 + i * 4))
  Buffer.concat(dataParts).copy(pool, stringsStart)
  const chunks = [pool]
  for (const ev of events) {
    if (ev.type === 'start') {
      const attrs = ev.attrs || []
      const size = 16 + 20 + attrs.length * 20
      const chunk = Buffer.alloc(size)
      chunk.writeUInt16LE(0x0102, 0)
      chunk.writeUInt16LE(16, 2)
      chunk.writeUInt32LE(size, 4)
      chunk.writeUInt32LE(1, 8)
      chunk.writeUInt32LE(0xffffffff, 16)
      chunk.writeUInt32LE(indexOf(ev.name), 20)
      chunk.writeUInt16LE(20, 24)
      chunk.writeUInt16LE(20, 26)
      chunk.writeUInt16LE(attrs.length, 28)
      let p = 36
      for (const a of attrs) {
        chunk.writeUInt32LE(0xffffffff, p)
        chunk.writeUInt32LE(indexOf(a.name), p + 4)
        chunk.writeUInt32LE(0xffffffff, p + 8)
        chunk.writeUInt16LE(8, p + 12)
        if (a.string !== undefined) {
          chunk.writeUInt8(0x03, p + 15)
          chunk.writeUInt32LE(indexOf(a.string), p + 16)
        } else {
          chunk.writeUInt8(0x10, p + 15)
          chunk.writeUInt32LE(a.int, p + 16)
        }
        p += 20
      }
      chunks.push(chunk)
    } else {
      const chunk = Buffer.alloc(24)
      chunk.writeUInt16LE(0x0103, 0)
      chunk.writeUInt16LE(16, 2)
      chunk.writeUInt32LE(24, 4)
      chunk.writeUInt32LE(1, 8)
      chunk.writeUInt32LE(0xffffffff, 16)
      chunk.writeUInt32LE(indexOf(ev.name), 20)
      chunks.push(chunk)
    }
  }
  const body = Buffer.concat(chunks)
  const root = Buffer.alloc(8)
  root.writeUInt16LE(0x0003, 0)
  root.writeUInt16LE(8, 2)
  root.writeUInt32LE(8 + body.length, 4)
  return Buffer.concat([root, body])
}

test('APK reference study performs read-only Unity IL2CPP static inventory', async () => {
  const manifest = buildTestManifest()
  const parsed = parseAndroidManifest(manifest)
  assert.equal(parsed.parse_ok, true)
  assert.equal(parsed.package_name, 'com.example.demo')
  assert.equal(parsed.version_name, '1.2.3')
  assert.equal(parsed.version_code, 123)
  assert.equal(parsed.min_sdk, 23)
  assert.equal(parsed.target_sdk, 35)
  assert.equal(parsed.label, 'Demo Game')
  assert.equal(parsed.main_activity, 'com.example.demo.MainActivity')
  assert.deepEqual(parsed.permissions, ['android.permission.INTERNET'])

  const meta = Buffer.alloc(16)
  meta.writeUInt32LE(0xfab11baf, 0)
  meta.writeUInt32LE(31, 4)
  const zip = buildStoredZip([
    { name: 'AndroidManifest.xml', data: manifest },
    { name: 'lib/arm64-v8a/libunity.so', data: Buffer.from('prefix Unity 2022.3.62f1 noise 2018.3.0a1 suffix', 'latin1') },
    { name: 'lib/arm64-v8a/libil2cpp.so', data: Buffer.from('fake il2cpp') },
    { name: 'assets/bin/Data/ScriptingAssemblies.json', data: JSON.stringify({ names: ['Assembly-CSharp.dll', 'Demo.Core.dll', 'Demo.Hotfix.dll', 'UnityEngine.dll'] }) },
    { name: 'assets/bin/Data/Managed/Metadata/global-metadata.dat', data: meta },
    { name: 'assets/Art/hero.png', data: Buffer.from('not a real png') },
  ])
  const ws = tempDir()
  const apkPath = path.join(ws, 'demo.apk')
  fs.writeFileSync(apkPath, zip)
  assert.equal(detectReferenceKind(apkPath), 'apk')
  const result = await studyReference({ workspace: ws, reference: 'demo.apk', authorized: true, output_dir: 'study-apk' })
  assert.equal(result.study.kind, 'apk')
  assert.equal(result.study.apk.android.package_name, 'com.example.demo')
  assert.equal(result.study.apk.engine.id, 'unity')
  assert.equal(result.study.apk.engine.backend, 'il2cpp')
  assert.equal(result.study.apk.engine.unity_version, '2022.3.62f1')
  assert.deepEqual(result.study.apk.engine.unity_version_candidates, ['2022.3.62f1'])
  assert.equal(result.study.apk.engine.metadata_version, 31)
  assert.equal(result.study.apk.script_assemblies.count, 4)
  assert.ok(result.study.apk.script_assemblies.names.includes('Demo.Hotfix.dll'))
  assert.ok(result.study.warnings.some(w => /IL2CPP/.test(w)))
  const markdown = fs.readFileSync(result.markdownPath, 'utf8')
  assert.match(markdown, /APK 容器清点/)
  assert.match(markdown, /IL2CPP 元数据 v31/)
  assert.match(markdown, /架构\/热更新\/测试命名线索/)
  assert.match(markdown, /不反编译、不脱壳/)
  assert.match(markdown, /Demo\.Hotfix\.dll/)
})

test('APK zip-bomb entry with lying uncompressed size is rejected with bounded streaming', async () => {
  const ws = tempDir()
  const bombZip = buildDeflatedZip([
    { name: 'AndroidManifest.xml', data: Buffer.alloc(5 * 1024 * 1024, 0x41), declaredUncompSize: 0 },
  ])
  const bombPath = path.join(ws, 'bomb.apk')
  fs.writeFileSync(bombPath, bombZip)
  await assert.rejects(
    () => studyReference({ workspace: ws, reference: 'bomb.apk', authorized: true, output_dir: 'study-bomb' }),
    err => err.code === 'APK_ENTRY_TOO_LARGE',
  )

  // Unity version detection streams libunity.so chunks and must find a token crossing the 64 KB boundary.
  const bigLib = Buffer.alloc(64 * 1024 - 4, 0x20)
  const versionBytes = Buffer.from('2022.3.62f1', 'latin1')
  const lib = Buffer.concat([bigLib, versionBytes, Buffer.from(' tail', 'latin1')])
  const goodZip = buildDeflatedZip([
    { name: 'lib/arm64-v8a/libunity.so', data: lib },
    { name: 'lib/arm64-v8a/libil2cpp.so', data: Buffer.from('x') },
  ])
  fs.writeFileSync(path.join(ws, 'stream.apk'), goodZip)
  const result = await studyReference({ workspace: ws, reference: 'stream.apk', authorized: true, output_dir: 'study-stream' })
  assert.equal(result.study.apk.engine.id, 'unity')
  assert.equal(result.study.apk.engine.unity_version, '2022.3.62f1')
})

test('APK reference study handles Cocos2d-x and malformed manifests without extracting assets', async () => {
  const ws = tempDir()
  fs.writeFileSync(path.join(ws, 'cocos.apk'), buildStoredZip([
    { name: 'AndroidManifest.xml', data: Buffer.from('not binary xml') },
    { name: 'lib/armeabi-v7a/libcocos2dcpp.so', data: Buffer.from('fake') },
    { name: 'assets/HD/sprite.png', data: Buffer.from('x') },
  ]))
  const result = await studyReference({ workspace: ws, reference: 'cocos.apk', authorized: true, output_dir: 'study-cocos' })
  assert.equal(result.study.apk.android.parse_ok, false)
  assert.equal(result.study.apk.engine.id, 'cocos2d-x')
  assert.equal(result.study.apk.engine.backend, 'c++')
  assert.ok(result.study.warnings.some(w => /AndroidManifest\.xml 解析失败/.test(w)))
  const markdown = fs.readFileSync(result.markdownPath, 'utf8')
  assert.match(markdown, /Cocos2d-x/)
  assert.match(markdown, /APK 容器清点/)
  fs.writeFileSync(path.join(ws, 'broken.apk'), 'not a zip')
  await assert.rejects(
    () => studyReference({ workspace: ws, reference: 'broken.apk', authorized: true, output_dir: 'study-broken' }),
    err => err.code === 'APK_INVALID_ZIP',
  )
})

test('reference study scans a Unity project source into classes, modules and design signals', async () => {
  const ws = tempDir()
  const ref = path.join(ws, 'ref-project')
  fs.mkdirSync(path.join(ref, 'ProjectSettings'), { recursive: true })
  fs.mkdirSync(path.join(ref, 'Packages'), { recursive: true })
  fs.mkdirSync(path.join(ref, 'Assets', 'Scripts'), { recursive: true })
  fs.mkdirSync(path.join(ref, 'Assets', 'Editor'), { recursive: true })
  fs.writeFileSync(path.join(ref, 'ProjectSettings', 'ProjectVersion.txt'), 'm_EditorVersion: 6000.7.1f1\n')
  fs.writeFileSync(path.join(ref, 'ProjectSettings', 'EditorBuildSettings.asset'), 'EditorBuildSettings:\n  m_Scenes:\n  - enabled: 1\n    path: Assets/Main.unity\n')
  fs.writeFileSync(path.join(ref, 'Packages', 'manifest.json'), JSON.stringify({ dependencies: { 'com.unity.test-framework': '1.9.0' } }))
  fs.writeFileSync(path.join(ref, 'Assets', 'Main.unity'), '%YAML 1.1\n')
  fs.writeFileSync(path.join(ref, 'Assets', 'Hero.prefab'), '%YAML 1.1\n')
  fs.writeFileSync(path.join(ref, 'Assets', 'Scripts', 'GameRules.cs'), `using UnityEngine;
namespace Demo {
  public class GameRules : MonoBehaviour {
    [SerializeField] private int hp = 3;
    void Update() { if (Input.GetKey(KeyCode.R)) hp = 3; }
  }
  public class Balance : ScriptableObject { public int maxHp = 3; }
}
`)
  fs.writeFileSync(path.join(ref, 'Assets', 'Editor', 'BuildGame.cs'), `using UnityEditor;
public class BuildGame : EditorWindow { [MenuItem("Game/Build")] public static void Build() { AssetDatabase.Refresh(); } }
`)
  fs.writeFileSync(path.join(ref, 'Assets', 'Game.asmdef'), JSON.stringify({ name: 'Demo.Game', references: ['Demo.Core'], includePlatforms: [] }))

  assert.equal(detectReferenceKind(ref), 'unity-project')
  const scan = scanUnitySource(ref)
  assert.equal(scan.unity_version, '6000.7.1f1')
  assert.equal(scan.counts.scripts, 2)
  assert.equal(scan.counts.prefabs, 1)
  assert.ok(scan.classes.some(c => c.name === 'GameRules' && c.is_monobehaviour))
  assert.ok(scan.classes.some(c => c.name === 'Balance' && c.is_scriptableobject))
  assert.ok(scan.classes.some(c => c.name === 'BuildGame' && c.is_editor))
  assert.ok(scan.patterns.some(p => p.id === 'input_legacy'))
  assert.ok(scan.patterns.some(p => p.id === 'serialized_field'))
  assert.equal(scan.assemblies[0].name, 'Demo.Game')

  const result = await studyReference({ workspace: ws, reference: 'ref-project', authorized: true, output_dir: 'study-source' })
  assert.equal(result.study.kind, 'unity-project')
  assert.ok(fs.existsSync(result.studyPath))
  assert.ok(fs.existsSync(result.markdownPath))
  const markdown = fs.readFileSync(result.markdownPath, 'utf8')
  assert.match(markdown, /参考游戏拆解/)
  assert.match(markdown, /GameRules/)
  assert.match(markdown, /它是怎么做成一款游戏的/)
  assert.match(markdown, /BEHAVIOR_SPEC\.md/)
  assert.match(markdown, /Input\.GetKey|旧输入/)
  await assert.rejects(
    () => studyReference({ workspace: ws, reference: 'ref-project', authorized: false }),
    err => err.code === 'AUTHORIZATION_REQUIRED',
  )
  await assert.rejects(
    () => studyReference({ workspace: ws, reference: 'ref-project', authorized: true, output_dir: 'ref-project/out' }),
    err => err.code === 'OUTPUT_INSIDE_REFERENCE',
  )
})

test('reference study uses REA managed evidence for a Unity Mono build and filters system DLLs', async () => {
  const ws = tempDir()
  const ref = path.join(ws, 'fake-build')
  const managed = path.join(ref, 'fake-build_Data', 'Managed')
  fs.mkdirSync(managed, { recursive: true })
  fs.writeFileSync(path.join(managed, 'Assembly-CSharp.dll'), 'fake managed dll')
  fs.writeFileSync(path.join(managed, 'System.dll'), 'system dll')
  fs.writeFileSync(path.join(ref, 'UnityPlayer.dll'), 'fake player')
  fs.writeFileSync(path.join(ref, 'fake-build.exe'), 'fake exe')
  fs.writeFileSync(path.join(ref, 'fake-build_Data', 'level0'), 'level')
  const calls = []
  const fakeRunner = async (options) => {
    calls.push(options.args)
    if (options.args.includes('inspect-managed-artifact')) {
      return {
        exitCode: 0, stderr: '',
        stdout: JSON.stringify({
          evidence_id: 'ev_art',
          provider: { id: 'rea-dotnet-static', version: '1' },
          subject: { digest: { sha256: 'deadbeef' } },
          normalized_result: { artifact: { byte_length: 42, sha256: 'deadbeef' }, pe: { architecture: 'x86' }, classification: { status: 'managed' } },
          limitations: ['static only'],
        }),
      }
    }
    if (options.args.includes('inspect-managed-members')) {
      return {
        exitCode: 0, stderr: '',
        stdout: JSON.stringify({
          evidence_id: 'ev_mem',
          provider: { id: 'rea-dotnet-static', version: '1' },
          normalized_result: {
            types: [
              { full_name: '<Module>' },
              { full_name: 'Game.GameRules' },
              { full_name: 'Game.Player' },
              { full_name: 'UnitySourceGeneratedAssemblyMonoScriptTypes_v1' },
            ],
            methods: [
              { declaring_type: 'Game.GameRules', name: 'Tick', body: { status: 'present' } },
              { declaring_type: 'Game.GameRules', name: 'Reset', body: { status: 'present' } },
              { declaring_type: 'Game.Player', name: 'Move', body: { status: 'present' } },
            ],
            fields: [{ declaring_type: 'Game.GameRules', name: 'score' }],
            call_edges: [{}, {}],
            coverage: { state: 'complete' },
          },
          limitations: ['Metadata tokens are build-local coordinates.'],
        }),
      }
    }
    throw new Error(`unexpected REA args: ${options.args.join(' ')}`)
  }
  assert.equal(detectReferenceKind(ref), 'unity-build')
  const result = await studyReference({ workspace: ws, reference: 'fake-build', authorized: true, output_dir: 'study-build', runner: fakeRunner })
  const study = JSON.parse(fs.readFileSync(result.studyPath, 'utf8'))
  assert.equal(study.kind, 'unity-build')
  assert.equal(study.build.managed_dll_total, 2)
  assert.equal(study.build.managed_dll_considered, 1)
  assert.equal(study.build.assemblies.length, 1)
  assert.equal(study.build.assemblies[0].name, 'Assembly-CSharp.dll')
  assert.equal(study.build.assemblies[0].status, 'ok')
  assert.equal(study.build.assemblies[0].members.user_types_count, 2)
  assert.equal(study.build.assemblies[0].members.methods, 3)
  assert.deepEqual(study.build.assemblies[0].members.user_types[0].method_names, ['Tick', 'Reset'])
  assert.equal(calls.length, 2)
  assert.ok(calls[0].includes('inspect-managed-artifact'))
  assert.ok(calls[1].includes('inspect-managed-members'))
  assert.ok(fs.existsSync(path.join(result.rawDir, 'Assembly-CSharp.artifact.json')))
  assert.ok(fs.existsSync(path.join(result.rawDir, 'Assembly-CSharp.members.json')))
  const markdown = fs.readFileSync(result.markdownPath, 'utf8')
  assert.match(markdown, /REA 托管静态证据/)
  assert.match(markdown, /Game\.GameRules/)
  assert.match(markdown, /Tick, Reset/)
  assert.equal(detectReferenceKind(path.join(ws, 'missing')), null)
})

test('art inspection reads generated meshes, texture dimensions, incoming queue and warnings', () => {
  const ws = tempDir()
  initDemo(ws)
  const assets = path.join(ws, 'UnityProject', 'Assets', 'Art')
  fs.mkdirSync(assets, { recursive: true })
  fs.writeFileSync(path.join(assets, 'Hero.fbx'), 'fbx')
  fs.writeFileSync(path.join(assets, 'Hero.fbx.meta'), 'ModelImporter:\n  scaleFactor: 1\n  useFileScale: 1\n  animationType: 2\n  materialImportMode: 1\n')
  fs.writeFileSync(path.join(assets, 'Rock.asset'), '%YAML 1.1\nMesh:\n  m_VertexCount: 42\n  m_LocalAABB: {}\n')
  const png = Buffer.alloc(24)
  Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]).copy(png, 0)
  png.writeUInt32BE(4096, 16)
  png.writeUInt32BE(2048, 20)
  fs.writeFileSync(path.join(assets, 'Big.png'), png)
  fs.writeFileSync(path.join(assets, 'Big.png.meta'), 'TextureImporter:\n  maxTextureSize: 4096\n  textureType: 0\n  sRGBTexture: 1\n')
  fs.writeFileSync(path.join(assets, 'Hit.wav'), 'wav')
  assert.deepEqual(imageDimensions(path.join(assets, 'Big.png')), { width: 4096, height: 2048, format: 'png' })

  const incoming = path.join(ws, 'ArtIncoming')
  fs.mkdirSync(incoming, { recursive: true })
  fs.writeFileSync(path.join(incoming, 'Crate.fbx'), 'fbx')
  fs.writeFileSync(path.join(incoming, 'notes.txt'), 'notes')
  const info = inspectArtAssets({ workspace: ws })
  assert.equal(info.project_exists, true)
  assert.equal(info.counts.models, 1)
  assert.equal(info.counts.generated_meshes, 1)
  assert.equal(info.counts.textures, 1)
  assert.equal(info.counts.audio, 1)
  assert.equal(info.textures[0].dimensions.width, 4096)
  assert.equal(info.models[0].import.scale_factor, '1')
  assert.equal(info.incoming.exists, true)
  assert.equal(info.incoming.files.length, 2)
  assert.equal(info.incoming.unsupported.length, 1)
  assert.ok(info.warnings.some(w => /超过 2048/.test(w)))
  assert.ok(info.warnings.some(w => /ArtIncoming/.test(w)))
  const text = formatArtInspection(info)
  assert.match(text, /程序化网格/)
  assert.match(text, /Rock\.asset/)
  assert.match(text, /Big\.png · 4096×2048 max=4096/)
  assert.match(text, /导入目录/)
})

test('buildRequestPayload validates procedural mesh actions and mesh_path add_object fields', () => {
  assert.deepEqual(PROCEDURAL_MESH_SHAPES, ['ramp', 'stairs', 'arch', 'column', 'disc', 'rock'])
  const rock = buildRequestPayload('create_procedural_mesh', { shape: 'rock', mesh_path: 'Assets/Art/Rock.asset', size: [2, 1, 2], seed: 7, segments: 1 })
  assert.equal(rock.action, 'create_procedural_mesh')
  assert.deepEqual(rock.size, [2, 1, 2])
  assert.equal(rock.seed, 7)
  assert.equal(rock.segments, 1)
  const defaults = buildRequestPayload('create_procedural_mesh', { shape: 'ramp', mesh_path: 'Assets/Art/Ramp.asset' })
  assert.deepEqual(defaults.size, [1, 1, 1])
  assert.throws(() => buildRequestPayload('create_procedural_mesh', { shape: 'nope', mesh_path: 'Assets/Rock.asset' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('create_procedural_mesh', { shape: 'rock', mesh_path: 'Assets/Rock.prefab' }), err => err.code === 'INVALID_INPUT')
  const obj = buildRequestPayload('add_object', { name: 'Rock', mesh_path: 'Assets/Art/Rock.asset', add_collider: true, position: [1, 0, 2] })
  assert.equal(obj.mesh_path, 'Assets/Art/Rock.asset')
  assert.equal(obj.add_collider, true)
  assert.deepEqual(obj.position, [1, 0, 2])
})

test('buildRequestPayload validates add_objects batch payloads and formats created paths', () => {
  const payload = buildRequestPayload('add_objects', {
    scene_path: 'Assets/Game/ScultaArena.unity',
    objects: [
      { name: 'ScultaArena' },
      {
        name: 'Crate_A',
        parent: 'ScultaArena',
        mesh_path: 'Assets/Art/Sculta/crate.obj',
        material_path: 'Assets/Art/Sculta/Materials/Wood.mat',
        position: [1, 0, 2],
        rotation: [-90, 0, 0],
        scale: [1, 1, 1],
        add_collider: true,
      },
    ],
  })
  assert.equal(payload.action, 'add_objects')
  assert.equal(payload.save, true)
  assert.equal(payload.objects.length, 2)
  assert.deepEqual(payload.objects[1], {
    name: 'Crate_A',
    parent: 'ScultaArena',
    mesh_path: 'Assets/Art/Sculta/crate.obj',
    material_path: 'Assets/Art/Sculta/Materials/Wood.mat',
    position: [1, 0, 2],
    rotation: [-90, 0, 0],
    scale: [1, 1, 1],
    add_collider: true,
  })
  assert.equal(buildRequestPayload('add_objects', { scene_path: 'Assets/A.unity', objects: [{ name: 'A' }], save: false }).save, false)
  assert.throws(() => buildRequestPayload('add_objects', { scene_path: 'Assets/A.unity', objects: [] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('add_objects', { objects: [{ name: 'A' }] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('add_objects', { scene_path: 'Assets/A.prefab', objects: [{ name: 'A' }] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('add_objects', { scene_path: 'Assets/A.unity', objects: 'x' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('add_objects', { scene_path: 'Assets/A.unity', objects: [{ name: 'A', position: [1, 2] }] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('add_objects', { scene_path: 'Assets/A.unity', objects: [{ name: 'A', position: [1, NaN, 3] }] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('add_objects', { scene_path: 'Assets/A.unity', objects: [{ name: 'A', unexpected: 1 }] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('add_objects', { scene_path: 'Assets/A.unity', objects: [{ name: 'A', primitive: 'pyramid' }] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('add_objects', { scene_path: 'Assets/A.unity', objects: [{ name: 'A', material_path: 'Assets/M.png' }] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('add_objects', { scene_path: 'Assets/A.unity', objects: [{ name: 'A', primitive: 'cube', mesh_path: 'Assets/Art/Rock.asset' }] }), err => err.code === 'INVALID_INPUT' && /二选一/.test(err.message))
  assert.throws(() => buildRequestPayload('add_objects', { scene_path: 'Assets/A.unity', objects: Array.from({ length: 201 }, (_, i) => ({ name: `O${i}` })) }), err => err.code === 'INVALID_INPUT')

  const formatted = formatEditorResult({
    pending: false,
    job: { id: 'job-test-1', exit_code: 0 },
    response: {
      action: 'add_objects',
      scene_path: 'Assets/Game/ScultaArena.unity',
      object_paths: ['ScultaArena', 'ScultaArena/Crate_A'],
      count: 2,
      message: '已批量创建 2 个对象。',
    },
  })
  assert.match(formatted, /add_objects/)
  assert.match(formatted, /场景：Assets\/Game\/ScultaArena\.unity/)
  assert.match(formatted, /创建对象数量：2/)
  assert.match(formatted, /- ScultaArena\/Crate_A/)

  const root = path.resolve(path.dirname(CLI_PATH), '..')
  for (const template of ['rollball-3d', 'unity-slice']) {
    const bridge = fs.readFileSync(path.join(root, 'templates', template, 'Assets', 'GameHarness', 'Editor', 'HarnessBridge.cs'), 'utf8')
    assert.match(bridge, /case "add_objects": AddObjects\(request, response\); break;/)
    assert.match(bridge, /private static void AddObjects\(BridgeRequest request, BridgeResponse response\)/)
    assert.match(bridge, /case "add_object": AddObject\(request, response\); break;/)
  }
  const editorTool = tools.find(t => t.name === 'game_unity_editor')
  assert.ok(editorTool.parameters.properties.action.enum.includes('add_objects'))
  assert.equal(editorTool.parameters.properties.objects.maxItems, 200)
})

test('buildRequestPayload validates set_object, delete_object and instantiate_prefab payloads', () => {
  const edit = buildRequestPayload('set_object', {
    scene_path: 'Assets/Game/EditLab.unity',
    object_path: 'EditLab/Target',
    new_name: 'Hero',
    parent: '',
    position: [1, 2, 3],
    rotation: [0, 90, 0],
    scale: [2, 2, 2],
    active: false,
  })
  assert.equal(edit.action, 'set_object')
  assert.equal(edit.save, true)
  assert.equal(edit.new_name, 'Hero')
  assert.equal(edit.parent, '')
  assert.equal(edit.reparent, true)
  assert.equal(edit.active, false)
  assert.equal(edit.set_active, true)
  assert.deepEqual(edit.position, [1, 2, 3])
  assert.deepEqual(edit.rotation, [0, 90, 0])
  assert.deepEqual(edit.scale, [2, 2, 2])

  const renameOnly = buildRequestPayload('set_object', { scene_path: 'Assets/Game/EditLab.unity', object_path: 'Target', new_name: 'Hero' })
  assert.equal('parent' in renameOnly, false)
  assert.equal('reparent' in renameOnly, false)
  assert.equal('set_active' in renameOnly, false)
  assert.equal(renameOnly.save, true)
  assert.equal(buildRequestPayload('set_object', { scene_path: 'Assets/A.unity', object_path: 'A', parent: 'Group', active: true }).reparent, true)

  assert.throws(() => buildRequestPayload('set_object', { scene_path: 'Assets/A.unity', new_name: 'Hero' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_object', { scene_path: 'Assets/A.unity', object_path: 'A' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_object', { scene_path: 'Assets/A.unity', object_path: 'A', new_name: '   ' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_object', { scene_path: 'Assets/A.unity', object_path: 'A', new_name: 'Group/Hero' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_object', { scene_path: 'Assets/A.unity', object_path: 'A', parent: 1 }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_object', { scene_path: 'Assets/A.unity', object_path: 'A', active: 'false' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_object', { scene_path: 'Assets/A.unity', object_path: 'A', position: [1, 2] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_object', { scene_path: 'Assets/A.unity', object_path: 'A', rotation: [0, NaN, 0] }), err => err.code === 'INVALID_INPUT')

  const removed = buildRequestPayload('delete_object', { scene_path: 'Assets/Game/EditLab.unity', object_path: 'EditLab/Old' })
  assert.equal(removed.action, 'delete_object')
  assert.equal(removed.object_path, 'EditLab/Old')
  assert.equal(removed.save, true)
  assert.throws(() => buildRequestPayload('delete_object', { scene_path: 'Assets/Game/EditLab.unity' }), err => err.code === 'INVALID_INPUT')

  const inst = buildRequestPayload('instantiate_prefab', {
    scene_path: 'Assets/Game/EditLab.unity',
    prefab_path: 'Assets/Game/EditLab/Marker.prefab',
    name: 'Marker_A',
    parent: 'EditLab',
    position: [2, 0, 0],
  })
  assert.equal(inst.action, 'instantiate_prefab')
  assert.equal(inst.prefab_path, 'Assets/Game/EditLab/Marker.prefab')
  assert.equal(inst.name, 'Marker_A')
  assert.equal(inst.parent, 'EditLab')
  assert.deepEqual(inst.position, [2, 0, 0])
  assert.equal(inst.save, true)
  assert.throws(() => buildRequestPayload('instantiate_prefab', { scene_path: 'Assets/A.unity' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('instantiate_prefab', { scene_path: 'Assets/A.unity', prefab_path: 'Assets/A.mat' }), err => err.code === 'INVALID_INPUT')

  const formatted = formatEditorResult({
    pending: false,
    job: { id: 'job-test-2', exit_code: 0 },
    response: {
      action: 'set_object',
      scene_path: 'Assets/Game/EditLab.unity',
      object_path: 'Group/Hero',
      message: '已更新对象。',
    },
  })
  assert.match(formatted, /set_object/)
  assert.match(formatted, /场景：Assets\/Game\/EditLab\.unity/)
  assert.match(formatted, /对象：Group\/Hero/)

  const root = path.resolve(path.dirname(CLI_PATH), '..')
  const editorTool = tools.find(t => t.name === 'game_unity_editor')
  for (const template of ['rollball-3d', 'unity-slice']) {
    const bridge = fs.readFileSync(path.join(root, 'templates', template, 'Assets', 'GameHarness', 'Editor', 'HarnessBridge.cs'), 'utf8')
    for (const action of ['set_object', 'delete_object', 'instantiate_prefab']) {
      assert.ok(editorTool.parameters.properties.action.enum.includes(action))
      assert.match(bridge, new RegExp(`case "${action}"`))
    }
    assert.match(bridge, /private static void SetObject\(BridgeRequest request, BridgeResponse response\)/)
    assert.match(bridge, /private static void DeleteObject\(BridgeRequest request, BridgeResponse response\)/)
    assert.match(bridge, /private static void InstantiatePrefab\(BridgeRequest request, BridgeResponse response\)/)
    assert.match(bridge, /public bool reparent;/)
    assert.match(bridge, /public bool set_active;/)
  }
  assert.equal(typeof editorTool.parameters.properties.new_name, 'object')
  assert.equal(typeof editorTool.parameters.properties.active, 'object')
})

test('buildRequestPayload validates component actions, properties and batch prefab specs; stale bridge is rejected', () => {
  const base = { scene_path: 'Assets/Game/ComponentLab/Lab.unity', object_path: 'Lab/Hero', component_type: 'ProbeTunable' }

  const get = buildRequestPayload('get_component', base)
  assert.equal(get.action, 'get_component')
  assert.equal(get.component_type, 'ProbeTunable')
  assert.equal('save' in get, false)
  assert.equal('properties' in get, false)
  const indexed = buildRequestPayload('get_component', { ...base, component_index: 2 })
  assert.equal(indexed.component_index, 2)
  assert.equal(indexed.has_component_index, true)
  assert.equal('component_index' in buildRequestPayload('get_component', base), false)

  const set = buildRequestPayload('set_component', {
    ...base,
    properties: [
      { name: 'speed', type: 'float', value: 4.5 },
      { name: 'count', type: 'int', value: 7 },
      { name: 'activeFlag', type: 'bool', value: true },
      { name: 'label', type: 'string', value: 'hello-harness' },
      { name: 'uvOffset', type: 'vector2', value: [0.25, 0.75] },
      { name: 'offset', type: 'vector3', value: [1, 2, 3] },
      { name: 'weights', type: 'vector4', value: [1, 2, 3, 4] },
      { name: 'tint', type: 'color', value: [0.2, 0.4, 0.6, 1] },
      { name: 'mode', type: 'enum', value: 'Fast' },
      { name: 'fallbackMode', type: 'enum', value: 2 },
      { name: 'target', type: 'object', value: 'Lab/Anchor', component_type: 'Transform' },
      { name: 'accentMaterial', type: 'object', value: 'Assets/Game/ComponentLab/Accent.mat' },
      { name: 'markerPrefab', type: 'object', value: null },
    ],
  })
  assert.equal(set.save, true)
  assert.equal(set.properties.length, 13)
  assert.deepEqual(set.properties[0], { name: 'speed', type: 'float', float_value: 4.5 })
  assert.deepEqual(set.properties[1], { name: 'count', type: 'int', int_value: 7 })
  assert.deepEqual(set.properties[2], { name: 'activeFlag', type: 'bool', bool_value: true })
  assert.deepEqual(set.properties[3], { name: 'label', type: 'string', string_value: 'hello-harness' })
  assert.deepEqual(set.properties[4], { name: 'uvOffset', type: 'vector2', vector_value: [0.25, 0.75] })
  assert.deepEqual(set.properties[5], { name: 'offset', type: 'vector3', vector_value: [1, 2, 3] })
  assert.deepEqual(set.properties[6], { name: 'weights', type: 'vector4', vector_value: [1, 2, 3, 4] })
  assert.deepEqual(set.properties[7], { name: 'tint', type: 'color', vector_value: [0.2, 0.4, 0.6, 1] })
  assert.deepEqual(set.properties[8], { name: 'mode', type: 'enum', string_value: 'Fast' })
  assert.deepEqual(set.properties[9], { name: 'fallbackMode', type: 'enum', string_value: '', int_value: 2 })
  assert.deepEqual(set.properties[10], { name: 'target', type: 'object', string_value: 'Lab/Anchor', component_type: 'Transform' })
  assert.deepEqual(set.properties[11], { name: 'accentMaterial', type: 'object', string_value: 'Assets/Game/ComponentLab/Accent.mat' })
  assert.deepEqual(set.properties[12], { name: 'markerPrefab', type: 'object', string_value: '' })

  const add = buildRequestPayload('add_component', { ...base, component_type: 'Rigidbody', properties: [{ name: 'm_Mass', type: 'float', value: 2.5 }] })
  assert.equal(add.save, true)
  assert.deepEqual(add.properties, [{ name: 'm_Mass', type: 'float', float_value: 2.5 }])
  const addBare = buildRequestPayload('add_component', { ...base, component_type: 'Rigidbody' })
  assert.equal('properties' in addBare, false)
  const remove = buildRequestPayload('remove_component', base)
  assert.equal(remove.save, true)
  assert.equal('properties' in remove, false)

  assert.throws(() => buildRequestPayload('get_component', { scene_path: 'Assets/A.unity', component_type: 'Rigidbody' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('get_component', { scene_path: 'Assets/A.unity', object_path: 'A' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('get_component', { ...base, properties: [] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('remove_component', { ...base, properties: [] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('get_component', { ...base, component_type: 'A/B' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('get_component', { ...base, component_type: 'A, Assembly' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('get_component', { ...base, component_index: -1 }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('get_component', { ...base, component_index: 1.5 }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_component', base), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_component', { ...base, properties: [] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_component', { ...base, properties: 'speed' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_object', { scene_path: 'Assets/A.unity', object_path: 'A', new_name: 'B', component_type: 'Rigidbody' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_object', { scene_path: 'Assets/A.unity', object_path: 'A', new_name: 'B', properties: [] }), err => err.code === 'INVALID_INPUT')

  const badProp = (property) => () => buildRequestPayload('set_component', { ...base, properties: [{ name: 'x', type: 'float', value: 1, ...property }] })
  assert.throws(badProp({ name: '' }), err => err.code === 'INVALID_INPUT')
  assert.throws(badProp({ type: 'quaternion' }), err => err.code === 'INVALID_INPUT')
  assert.throws(badProp({ extra: true }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_component', { ...base, properties: [{ name: 'x', type: 'float' }] }), err => err.code === 'INVALID_INPUT')
  assert.throws(badProp({ value: '1.5' }), err => err.code === 'INVALID_INPUT')
  assert.throws(badProp({ type: 'int', value: 1.5 }), err => err.code === 'INVALID_INPUT')
  assert.throws(badProp({ type: 'bool', value: 'true' }), err => err.code === 'INVALID_INPUT')
  assert.throws(badProp({ type: 'string', value: 1 }), err => err.code === 'INVALID_INPUT')
  assert.throws(badProp({ type: 'enum', value: '' }), err => err.code === 'INVALID_INPUT')
  assert.throws(badProp({ type: 'enum', value: true }), err => err.code === 'INVALID_INPUT')
  assert.throws(badProp({ type: 'vector2', value: [1] }), err => err.code === 'INVALID_INPUT')
  assert.throws(badProp({ type: 'vector3', value: [1, 2, null] }), err => err.code === 'INVALID_INPUT')
  assert.throws(badProp({ type: 'color', value: [1, 1, 1, 1, 1] }), err => err.code === 'INVALID_INPUT')
  assert.throws(badProp({ type: 'object', value: 3 }), err => err.code === 'INVALID_INPUT')
  assert.throws(badProp({ type: 'object', value: 'A', component_type: 'Transform/Child' }), err => err.code === 'INVALID_INPUT')
  assert.throws(badProp({ type: 'float', component_type: 'Transform' }), err => err.code === 'INVALID_INPUT')

  const batch = buildRequestPayload('add_objects', {
    scene_path: 'Assets/Game/ComponentLab/Lab.unity',
    objects: [
      { name: 'Marker_A', prefab_path: 'Assets/Game/ComponentLab/Marker.prefab', parent: 'Lab/Props', position: [1, 2, 3], rotation: [0, 30, 0], scale: [0.75, 0.75, 0.75] },
      { name: 'Marker_B', prefab_path: 'Assets/Game/ComponentLab/Marker.prefab', add_collider: false },
    ],
  })
  assert.equal(batch.save, true)
  assert.equal(batch.objects[0].prefab_path, 'Assets/Game/ComponentLab/Marker.prefab')
  assert.equal('primitive' in batch.objects[0], false)
  assert.deepEqual(batch.objects[0].position, [1, 2, 3])
  assert.equal(batch.objects[1].add_collider, false)
  assert.throws(() => buildRequestPayload('add_objects', { scene_path: 'Assets/A.unity', objects: [{ prefab_path: 'Assets/A.mat' }] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('add_objects', { scene_path: 'Assets/A.unity', objects: [{ prefab_path: 'Assets/A.prefab', primitive: 'cube' }] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('add_objects', { scene_path: 'Assets/A.unity', objects: [{ prefab_path: 'Assets/A.prefab', mesh_path: 'Assets/A.asset' }] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('add_objects', { scene_path: 'Assets/A.unity', objects: [{ prefab_path: 'Assets/A.prefab', material_path: 'Assets/A.mat' }] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('add_objects', { scene_path: 'Assets/A.unity', objects: [{ prefab_path: 'Assets/A.prefab', add_collider: true }] }), err => err.code === 'INVALID_INPUT')

  const formatted = formatEditorResult({
    pending: false,
    job: { id: 'job-test-component', exit_code: 0 },
    response: {
      action: 'get_component',
      scene_path: 'Assets/Game/ComponentLab/Lab.unity',
      object_path: 'Lab/Hero',
      component_type: 'ProbeTunable',
      component_full_type: 'GameHarness.ComponentLab.ProbeTunable',
      component_index: 0,
      component_count: 1,
      count: 2,
      properties: [
        { name: 'label', type: 'string', value: 'hello-harness', editable: true },
        { name: 'm_InertiaRotation', type: 'unsupported', value: '<Quaternion>', editable: false },
      ],
      properties_truncated: false,
    },
  })
  assert.match(formatted, /组件：ProbeTunable \(GameHarness\.ComponentLab\.ProbeTunable\)/)
  assert.match(formatted, /属性数量：2/)
  assert.match(formatted, /- label = hello-harness · string/)
  assert.match(formatted, /只读\/不支持/)

  const root = path.resolve(path.dirname(CLI_PATH), '..')
  const editorTool = tools.find(t => t.name === 'game_unity_editor')
  for (const template of ['rollball-3d', 'unity-slice']) {
    const bridge = fs.readFileSync(path.join(root, 'templates', template, 'Assets', 'GameHarness', 'Editor', 'HarnessBridge.cs'), 'utf8')
    for (const action of ['get_component', 'add_component', 'set_component', 'remove_component']) {
      assert.ok(editorTool.parameters.properties.action.enum.includes(action))
      assert.match(bridge, new RegExp(`case "${action}"`))
    }
    assert.match(bridge, /private static void GetComponentInfo\(BridgeRequest request, BridgeResponse response\)/)
    assert.match(bridge, /private static void AddComponent\(BridgeRequest request, BridgeResponse response\)/)
    assert.match(bridge, /private static void SetComponent\(BridgeRequest request, BridgeResponse response\)/)
    assert.match(bridge, /private static void RemoveComponent\(BridgeRequest request, BridgeResponse response\)/)
    assert.match(bridge, /public string prefab_path;/)
    assert.match(bridge, /public BridgePropertySpec\[\] properties;/)
  }
  assert.equal(typeof editorTool.parameters.properties.component_type, 'object')
  assert.equal(typeof editorTool.parameters.properties.component_index, 'object')
  assert.equal(typeof editorTool.parameters.properties.properties, 'object')
  assert.equal(typeof editorTool.parameters.properties.objects.items.properties.prefab_path, 'object')

  const temp = tempDir()
  const bridgeStub = { projectRoot: temp, destDir: temp }
  const stubPath = path.join(temp, 'HarnessBridge.cs')
  // A case string alone is not a version: unversioned and older bridges must be rejected.
  fs.writeFileSync(stubPath, 'switch (request.action) { case "get_hierarchy": break; }', 'utf8')
  assert.throws(() => assertBridgeActionSupport(bridgeStub, 'get_hierarchy'), err => err.code === 'BRIDGE_OUTDATED' && /BridgeVersion/.test(err.message))
  fs.writeFileSync(stubPath, 'public const string BridgeVersion = "0.7.9"; switch (request.action) { case "get_component": break; }', 'utf8')
  assert.throws(() => assertBridgeActionSupport(bridgeStub, 'get_component'), err => err.code === 'BRIDGE_OUTDATED' && /0\.7\.9/.test(err.message))
  const currentBridgeVersion = MIN_BRIDGE_VERSION
  fs.writeFileSync(stubPath, `public const string BridgeVersion = "${currentBridgeVersion}"; switch (request.action) { case "get_hierarchy": break; }`, 'utf8')
  assert.doesNotThrow(() => assertBridgeActionSupport(bridgeStub, 'get_hierarchy'))
  assert.throws(() => assertBridgeActionSupport(bridgeStub, 'get_component'), err => err.code === 'BRIDGE_OUTDATED' && /get_component/.test(err.message))
  fs.writeFileSync(stubPath, `public const string BridgeVersion = "${currentBridgeVersion}"; case "get_component":`, 'utf8')
  assert.doesNotThrow(() => assertBridgeActionSupport(bridgeStub, 'get_component'))
  fs.rmSync(temp, { recursive: true, force: true })
})

test('buildRequestPayload validates material actions, properties, keywords and output formatting', () => {
  const base = { material_path: 'Assets/Game/MaterialLab/Accent.mat' }
  const get = buildRequestPayload('get_material', base)
  assert.equal(get.action, 'get_material')
  assert.equal(get.material_path, base.material_path)
  assert.equal('save' in get, false)
  assert.equal('properties' in get, false)
  assert.equal('keywords' in get, false)

  const set = buildRequestPayload('set_material', {
    ...base,
    properties: [
      { name: '_Color', type: 'color', value: [0.85, 0.33, 0.18, 1] },
      { name: '_Glossiness', type: 'range', value: 0.4 },
      { name: '_Metallic', type: 'float', value: 0.25 },
      { name: '_Mode', type: 'int', value: 2 },
      { name: '_Outline', type: 'vector', value: [1, 2, 3, 4] },
      { name: '_MainTex', type: 'texture', value: 'Assets/Game/MaterialLab/Grid.png', scale: [2, 3], offset: [0.1, 0.2] },
      { name: '_Detail', type: 'texture', value: null },
    ],
    keywords: ['_EMISSION', '_EMISSION', '_ALPHATEST_ON'],
  })
  assert.equal(set.action, 'set_material')
  assert.equal('save' in set, false)
  assert.deepEqual(set.properties, [
    { name: '_Color', type: 'color', vector_value: [0.85, 0.33, 0.18, 1] },
    { name: '_Glossiness', type: 'range', float_value: 0.4 },
    { name: '_Metallic', type: 'float', float_value: 0.25 },
    { name: '_Mode', type: 'int', int_value: 2 },
    { name: '_Outline', type: 'vector', vector_value: [1, 2, 3, 4] },
    { name: '_MainTex', type: 'texture', string_value: 'Assets/Game/MaterialLab/Grid.png', scale: [2, 3], offset: [0.1, 0.2] },
    { name: '_Detail', type: 'texture', string_value: '' },
  ])
  assert.deepEqual(set.keywords, ['_EMISSION', '_ALPHATEST_ON'])

  const keywordsOnly = buildRequestPayload('set_material', { ...base, keywords: [] })
  assert.deepEqual(keywordsOnly.keywords, [])
  assert.equal('properties' in keywordsOnly, false)
  const propsOnly = buildRequestPayload('set_material', { ...base, properties: [{ name: '_Metallic', type: 'float', value: 0.5 }] })
  assert.equal('keywords' in propsOnly, false)
  const colorThree = buildRequestPayload('set_material', { ...base, properties: [{ name: '_Color', type: 'color', value: [0.1, 0.2, 0.3] }] })
  assert.deepEqual(colorThree.properties[0].vector_value, [0.1, 0.2, 0.3])

  assert.throws(() => buildRequestPayload('get_material', {}), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('get_material', { material_path: 'Assets/Game/MaterialLab/Accent.png' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('get_material', { ...base, properties: [] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('get_material', { ...base, keywords: [] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('get_material', { ...base, component_type: 'Renderer' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('get_material', { ...base, component_index: 0 }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_material', {}), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_material', { material_path: 'Assets/A.png', keywords: [] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_material', base), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_material', { ...base, properties: [] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_material', { ...base, properties: 'x' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_material', { ...base, properties: [] , keywords: [] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_material', { ...base, keywords: 'x' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_material', { ...base, component_type: 'Renderer', keywords: [] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_material', { ...base, component_index: 0, keywords: [] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_material', { ...base, keywords: Array.from({ length: 65 }, (_, i) => `_K${i}`) }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_material', { ...base, properties: Array.from({ length: 65 }, (_, i) => ({ name: `_P${i}`, type: 'float', value: 0 })) }), err => err.code === 'INVALID_INPUT')
  for (const keyword of ['', 'bad keyword', '1BAD', 'A'.repeat(129)]) {
    assert.throws(() => buildRequestPayload('set_material', { ...base, keywords: [keyword] }), err => err.code === 'INVALID_INPUT')
  }
  assert.throws(() => buildRequestPayload('set_material', { ...base, keywords: [123] }), err => err.code === 'INVALID_INPUT')

  const badProp = (property) => () => buildRequestPayload('set_material', {
    ...base,
    properties: [{ name: '_Metallic', type: 'float', value: 0.5, ...property }],
  })
  assert.throws(badProp({ name: '' }), err => err.code === 'INVALID_INPUT')
  assert.throws(badProp({ type: 'bool' }), err => err.code === 'INVALID_INPUT')
  assert.throws(badProp({ extra: true }), err => err.code === 'INVALID_INPUT')
  assert.throws(badProp({ component_type: 'Renderer' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_material', { ...base, properties: [{ name: '_Metallic', type: 'float' }] }), err => err.code === 'INVALID_INPUT')
  assert.throws(badProp({ value: '0.5' }), err => err.code === 'INVALID_INPUT')
  assert.throws(badProp({ type: 'range', value: null }), err => err.code === 'INVALID_INPUT')
  assert.throws(badProp({ type: 'int', value: 1.5 }), err => err.code === 'INVALID_INPUT')
  assert.throws(badProp({ type: 'color', value: [1, 1] }), err => err.code === 'INVALID_INPUT')
  assert.throws(badProp({ type: 'color', value: [1, 1, 1, 1, 1] }), err => err.code === 'INVALID_INPUT')
  assert.throws(badProp({ type: 'vector', value: [1, 2, 3] }), err => err.code === 'INVALID_INPUT')
  assert.throws(badProp({ type: 'texture', value: 3 }), err => err.code === 'INVALID_INPUT')
  assert.throws(badProp({ type: 'texture', value: 'Grid.png' }), err => err.code === 'INVALID_INPUT')
  assert.throws(badProp({ type: 'texture', value: 'Assets/../secret.png' }), err => err.code === 'INVALID_INPUT')
  assert.throws(badProp({ type: 'texture', value: 'Assets/A.png', scale: [1] }), err => err.code === 'INVALID_INPUT')
  assert.throws(badProp({ type: 'texture', value: 'Assets/A.png', offset: [1, 2, 3] }), err => err.code === 'INVALID_INPUT')
  assert.throws(badProp({ scale: [1, 2] }), err => err.code === 'INVALID_INPUT')
  assert.throws(badProp({ offset: [1, 2] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_component', { scene_path: 'Assets/A.unity', object_path: 'A', component_type: 'Rigidbody', keywords: [] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_object', { scene_path: 'Assets/A.unity', object_path: 'A', new_name: 'B', keywords: [] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('create_material', { material_path: 'Assets/A.mat', properties: [] }), err => err.code === 'INVALID_INPUT')

  const formatted = formatEditorResult({
    pending: false,
    job: { id: 'job-test-material', exit_code: 0 },
    response: {
      action: 'get_material',
      asset_path: base.material_path,
      shader: 'Standard',
      keywords: ['_EMISSION'],
      count: 4,
      properties_truncated: false,
      material_properties: [
        { name: '_Color', type: 'color', value: '0.85,0.33,0.18,1', editable: true, scale: [], offset: [] },
        { name: '_Glossiness', type: 'range', value: '0.4', editable: true, scale: [], offset: [] },
        { name: '_MainTex', type: 'texture', value: 'Assets/Game/MaterialLab/Grid.png', editable: true, scale: [2, 3], offset: [0.1, 0.2] },
        { name: '_Detail', type: 'texture', value: '', editable: true, scale: [1, 1], offset: [0, 0] },
      ],
    },
  })
  assert.match(formatted, /编辑器动作完成：get_material · job job-test-material/)
  assert.match(formatted, /Shader：Standard/)
  assert.match(formatted, /Keywords：_EMISSION/)
  assert.match(formatted, /材质属性数量：4/)
  assert.match(formatted, /- _Color = 0\.85,0\.33,0\.18,1 · color/)
  assert.match(formatted, /- _Glossiness = 0\.4 · range/)
  assert.match(formatted, /- _MainTex = Assets\/Game\/MaterialLab\/Grid\.png · texture · scale=2,3 offset=0\.1,0\.2/)
  assert.match(formatted, /- _Detail = （空） · texture · scale=1,1 offset=0,0/)
  assert.match(formatted, /资源：Assets\/Game\/MaterialLab\/Accent\.mat/)

  const root = path.resolve(path.dirname(CLI_PATH), '..')
  const editorTool = tools.find(t => t.name === 'game_unity_editor')
  for (const template of ['rollball-3d', 'unity-slice']) {
    const bridge = fs.readFileSync(path.join(root, 'templates', template, 'Assets', 'GameHarness', 'Editor', 'HarnessBridge.cs'), 'utf8')
    for (const action of ['get_material', 'set_material']) {
      assert.ok(editorTool.parameters.properties.action.enum.includes(action))
      assert.match(bridge, new RegExp(`case "${action}"`))
    }
    for (const fragment of ['GetMaterial(', 'SetMaterial(', 'PlanMaterialProperty(', 'BridgeMaterialPropertyInfo', 'MaxMaterialProperties', 'material.SetInteger(', 'material.GetInteger(', 'material.shaderKeywords = keywords']) {
      assert.ok(bridge.includes(fragment), `bridge is missing ${fragment}`)
    }
  }
  const probeRoot = path.join(root, 'examples', 'probes', 'material-edit')
  const probeShader = fs.readFileSync(path.join(probeRoot, 'UnityProject', 'Assets', 'Game', 'MaterialLab', 'ProbeSurface.shader'), 'utf8')
  assert.match(probeShader, /_SampleCount \("Sample Count", Integer\) = 3/)
  assert.match(probeShader, /_TintVector \("Tint Vector", Vector\)/)
  assert.match(probeShader, /\[Toggle\(_CUSTOM_EMISSION\)\]/)
  const probeTest = fs.readFileSync(path.join(probeRoot, 'UnityProject', 'Assets', 'Game', 'MaterialLab', 'Tests', 'Editor', 'MaterialEditTests.cs'), 'utf8')
  assert.match(probeTest, /GetInteger\("_SampleCount"\)/)
  assert.match(probeTest, /GetTextureScale\("_MainTex"\)/)
  assert.match(probeTest, /Assert\.IsNull\(material\.GetTexture\("_MainTex"\), ".*"\)/)
  const probeProject = JSON.parse(fs.readFileSync(path.join(probeRoot, '.game-harness', 'project.json'), 'utf8'))
  assert.equal(probeProject.gates.find(gate => gate.id === 'G0').status, 'passed')
  const probeTasks = JSON.parse(fs.readFileSync(path.join(probeRoot, '.game-harness', 'tasks.json'), 'utf8'))
  assert.equal(probeTasks.tasks[0].id, 'T1')
  assert.equal(probeTasks.tasks[0].status, 'done')
  assert.equal(probeTasks.tasks[0].evidence[0].verified.checks[0].tests.platform, 'EditMode')
  assert.equal(probeTasks.tasks[0].evidence[0].verified.checks[0].tests.passed, 9)
  for (const type of MATERIAL_PROPERTY_TYPES) {
    assert.ok(editorTool.parameters.properties.properties.items.properties.type.enum.includes(type))
  }
  assert.equal(editorTool.parameters.properties.keywords.type, 'array')
  assert.equal(editorTool.parameters.properties.keywords.maxItems, 64)
  assert.equal(typeof editorTool.parameters.properties.properties.items.properties.scale, 'object')
  assert.equal(typeof editorTool.parameters.properties.properties.items.properties.offset, 'object')
  assert.match(skill.content, /get_material/)
  assert.match(skill.content, /set_material/)
  assert.match(skill.content, /版本低于 0\.7\.23/)
})

test('buildRequestPayload validates mesh actions, geometry flags and output formatting', () => {
  const base = { mesh_path: 'Assets/Game/MeshLab/ProbeMesh.asset' }
  const get = buildRequestPayload('get_mesh', { ...base, include_geometry: true })
  assert.equal(get.action, 'get_mesh')
  assert.equal(get.mesh_path, base.mesh_path)
  assert.equal(get.include_geometry, true)
  assert.equal('translate' in get, false)
  assert.equal('scale' in get, false)
  assert.equal('flip_winding' in get, false)
  assert.equal('recalculate_normals' in get, false)
  assert.equal('recalculate_tangents' in get, false)

  const plainGet = buildRequestPayload('get_mesh', base)
  assert.equal('include_geometry' in plainGet, false)
  assert.equal(buildRequestPayload('get_mesh', { mesh_path: 'Assets\\Game\\MeshLab\\ProbeMesh.asset' }).mesh_path, base.mesh_path)

  const set = buildRequestPayload('set_mesh', {
    ...base,
    translate: [0, 0.5, 0],
    scale: [2, 1, 0.5],
    flip_winding: true,
    recalculate_normals: true,
    recalculate_tangents: true,
  })
  assert.equal(set.action, 'set_mesh')
  assert.deepEqual(set.translate, [0, 0.5, 0])
  assert.deepEqual(set.scale, [2, 1, 0.5])
  assert.equal(set.flip_winding, true)
  assert.equal(set.recalculate_normals, true)
  assert.equal(set.recalculate_tangents, true)
  assert.equal('include_geometry' in set, false)
  const translateOnly = buildRequestPayload('set_mesh', { ...base, translate: [1, 0, 0] })
  assert.equal('scale' in translateOnly, false, 'generic copyArray must not leak default scale')
  assert.equal('flip_winding' in translateOnly, false)
  const flipOnly = buildRequestPayload('set_mesh', { ...base, flip_winding: true })
  assert.equal(flipOnly.flip_winding, true)

  assert.throws(() => buildRequestPayload('get_mesh', {}), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('get_mesh', { mesh_path: 'Assets/Game/MeshLab/ProbeMesh' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('get_mesh', { mesh_path: 'Assets/Game/MeshLab/ProbeMesh.obj' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('get_mesh', { mesh_path: 'Assets/../ProbeMesh.asset' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('get_mesh', { mesh_path: 'ProbeMesh.asset' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('get_mesh', { ...base, include_geometry: 'yes' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('get_mesh', { ...base, translate: [1, 0, 0] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('get_mesh', { ...base, scale: [1, 1, 1] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('get_mesh', { ...base, flip_winding: true }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('get_mesh', { ...base, recalculate_normals: true }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('get_mesh', { ...base, recalculate_tangents: true }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('get_mesh', { ...base, component_type: 'MeshRenderer' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('get_mesh', { ...base, properties: [] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('get_mesh', { ...base, keywords: [] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh', {}), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh', base), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh', { ...base, translate: [0, 0, 0] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh', { ...base, scale: [1, 1, 1] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh', { ...base, scale: [1, 1, 1], translate: [0, 0, 0], flip_winding: false }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh', { ...base, scale: [1, 0, 1] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh', { ...base, scale: [1, -1, 1] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh', { ...base, scale: [1, 1] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh', { ...base, scale: [1, 1, '2'] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh', { ...base, scale: [1, 1, 1e40] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh', { ...base, translate: [0, Number.NaN, 0] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh', { ...base, translate: [0, 0] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh', { ...base, flip_winding: 'true' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh', { ...base, recalculate_normals: 1 }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh', { ...base, recalculate_tangents: 0 }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh', { ...base, translate: [0, 1, 0], include_geometry: true }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh', { ...base, translate: [0, 1, 0], component_index: 0 }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh', { ...base, translate: [0, 1, 0], keywords: [] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('get_hierarchy', { include_geometry: true }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('get_material', { material_path: 'Assets/A.mat', flip_winding: true }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('add_object', { scene_path: 'Assets/A.unity', recalculate_normals: true }), err => err.code === 'INVALID_INPUT')

  const formatted = formatEditorResult({
    pending: false,
    job: { id: 'job-test-mesh', exit_code: 0 },
    response: {
      action: 'get_mesh',
      message: '已读取网格信息。',
      asset_path: base.mesh_path,
      vertex_count: 18,
      triangle_count: 8,
      bounds_size: [4, 1, 0.5],
      bounds_center: [0, 1, 0],
      mesh_attributes: ['normal', 'uv0'],
      mesh_readable: true,
      submesh_count: 1,
      geometry_truncated: false,
      mesh_submeshes: [
        { index: 0, topology: 'triangles', index_count: 24, triangle_count: 8, bounds_center: [0, 1, 0], bounds_size: [4, 1, 0.5] },
      ],
      mesh_vertices: [-2, 0.5, -0.25, 2, 0.5, -0.25, 2, 0.5, 0.25],
      mesh_triangles: [0, 1, 2, 0, 2, 3, 4, 5, 6],
    },
  })
  assert.match(formatted, /编辑器动作完成：get_mesh · job job-test-mesh \(exit=0\)/)
  assert.match(formatted, /已读取网格信息。/)
  assert.match(formatted, /网格：18 顶点 \/ 8 三角形 · 包围盒 4\.00×1\.00×0\.50/)
  assert.match(formatted, /包围盒中心：0, 1, 0/)
  assert.match(formatted, /网格属性：normal, uv0/)
  assert.match(formatted, /子网格数量：1/)
  assert.match(formatted, /- \[0\] triangles · 24 索引 \/ 8 三角形 · 包围盒 4×1×0\.5/)
  assert.match(formatted, /顶点数据（3）：-2,0\.5,-0\.25 \| 2,0\.5,-0\.25 \| 2,0\.5,0\.25/)
  assert.match(formatted, /三角形数据（3）：\[0,1,2\] \[0,2,3\] \[4,5,6\]/)
  assert.match(formatted, /资源：Assets\/Game\/MeshLab\/ProbeMesh\.asset/)
  assert.doesNotMatch(formatted, /几何采样已截断/)

  const truncated = formatEditorResult({
    pending: false,
    job: { id: 'job-test-mesh-2', exit_code: 0 },
    response: {
      action: 'get_mesh',
      asset_path: base.mesh_path,
      vertex_count: 200,
      triangle_count: 100,
      bounds_size: [1, 1, 1],
      bounds_center: [0, 0, 0],
      mesh_attributes: [],
      mesh_readable: false,
      submesh_count: 1,
      geometry_truncated: true,
      mesh_submeshes: [{ index: 0, topology: 'triangles', index_count: 300, triangle_count: 100, bounds_center: [0, 0, 0], bounds_size: [1, 1, 1] }],
      mesh_vertices: [0, 0, 0],
      mesh_triangles: [],
    },
  })
  assert.match(truncated, /网格属性：（无） · 不可读/)
  assert.match(truncated, /几何采样已截断：仅返回前 128 顶点与前 128 三角形/)
  assert.match(truncated, /顶点数据（1）：0,0,0/)
  assert.doesNotMatch(truncated, /三角形数据/)

  const root = path.resolve(path.dirname(CLI_PATH), '..')
  const editorTool = tools.find(t => t.name === 'game_unity_editor')
  for (const action of ['get_mesh', 'set_mesh']) {
    assert.ok(editorTool.parameters.properties.action.enum.includes(action))
  }
  assert.equal(editorTool.parameters.properties.translate.type, 'array')
  assert.equal(editorTool.parameters.properties.translate.minItems, 3)
  assert.equal(editorTool.parameters.properties.translate.maxItems, 3)
  for (const field of ['flip_winding', 'recalculate_normals', 'recalculate_tangents', 'include_geometry']) {
    assert.equal(editorTool.parameters.properties[field].type, 'boolean', field)
  }
  assert.match(skill.content, /get_mesh/)
  assert.match(skill.content, /set_mesh/)
  assert.match(skill.content, /版本低于 0\.7\.23/)

  for (const template of ['rollball-3d', 'unity-slice']) {
    const bridge = fs.readFileSync(path.join(root, 'templates', template, 'Assets', 'GameHarness', 'Editor', 'HarnessBridge.cs'), 'utf8')
    for (const action of ['get_mesh', 'set_mesh']) {
      assert.match(bridge, new RegExp(`case "${action}"`))
    }
    for (const fragment of ['LoadMeshAsset(', 'FillMeshResponse(', 'GetMesh(', 'SetMesh(', 'BridgeMeshSubmeshInfo', 'MaxMeshGeometryVertices', 'MaxMeshGeometryTriangles', 'mesh.SetVertices(', 'mesh.SetTriangles(', 'mesh.RecalculateTangents(', 'mesh.SetTangents(']) {
      assert.ok(bridge.includes(fragment), `bridge is missing ${fragment}`)
    }
  }
  const probeRoot = path.join(root, 'examples', 'probes', 'mesh-edit')
  const probeTest = fs.readFileSync(path.join(probeRoot, 'UnityProject', 'Assets', 'Game', 'MeshLab', 'Tests', 'Editor', 'MeshEditTests.cs'), 'utf8')
  assert.match(probeTest, /mesh\.subMeshCount/)
  assert.match(probeTest, /MeshTopology\.Triangles/)
  assert.match(probeTest, /AssertVectorApproximately\(new Vector3\(1f, 2f, 2f\)/)
  assert.match(probeTest, /flipped first triangle a/)
  assert.match(probeTest, /tangent sign at /)
  const probeProject = JSON.parse(fs.readFileSync(path.join(probeRoot, '.game-harness', 'project.json'), 'utf8'))
  assert.equal(probeProject.gates.find(gate => gate.id === 'G0').status, 'passed')
  const probeTasks = JSON.parse(fs.readFileSync(path.join(probeRoot, '.game-harness', 'tasks.json'), 'utf8'))
  assert.equal(probeTasks.tasks[0].id, 'T1')
  assert.equal(probeTasks.tasks[0].status, 'done')
  assert.equal(probeTasks.tasks[0].evidence[0].verified.checks[0].tests.platform, 'EditMode')
  assert.equal(probeTasks.tasks[0].evidence[0].verified.checks[0].tests.passed, 9)
  assert.equal(probeTasks.tasks[0].evidence[0].verified.checks[0].tests.total, 9)
})

test('buildRequestPayload validates mesh attribute and vertex replacement actions', () => {
  const root = path.resolve(path.dirname(CLI_PATH), '..')
  const meshPath = 'Assets/Game/MeshLab/AttrMesh.asset'

  assert.deepEqual(MESH_ATTRIBUTE_NAMES, ['normal', 'tangent', 'uv0', 'color'])

  const attributes = buildRequestPayload('set_mesh_attributes', {
    mesh_path: meshPath,
    normals: [0, 1, 0, 0, 0, 1],
    tangents: [1, 0, 0, 1, 0, 0, 1, -1],
    uvs: [0, 0, 1, 1],
    colors: [1, 0.5, 0.25, 0.2, 0.4, 0.6],
  })
  assert.equal(attributes.action, 'set_mesh_attributes')
  assert.equal(attributes.mesh_path, meshPath)
  assert.deepEqual(attributes.normals, [0, 1, 0, 0, 0, 1])
  assert.deepEqual(attributes.tangents, [1, 0, 0, 1, 0, 0, 1, -1])
  assert.deepEqual(attributes.uvs, [0, 0, 1, 1])
  assert.deepEqual(attributes.colors, [1, 0.5, 0.25, 0.2, 0.4, 0.6])
  assert.equal('clear_attributes' in attributes, false)

  const rgba = buildRequestPayload('set_mesh_attributes', { mesh_path: meshPath, colors: [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8] })
  assert.equal(rgba.colors.length, 8)
  const cleared = buildRequestPayload('set_mesh_attributes', { mesh_path: meshPath, clear_attributes: [' Normal ', 'COLOR'] })
  assert.deepEqual(cleared.clear_attributes, ['normal', 'color'])

  assert.throws(() => buildRequestPayload('set_mesh_attributes', { mesh_path: meshPath }), err => err.code === 'INVALID_INPUT' && /至少需要/.test(err.message))
  assert.throws(() => buildRequestPayload('set_mesh_attributes', { mesh_path: meshPath, normals: [] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh_attributes', { mesh_path: meshPath, normals: [0, 1, 0, 1] }), err => err.code === 'INVALID_INPUT' && /3 的倍数/.test(err.message))
  assert.throws(() => buildRequestPayload('set_mesh_attributes', { mesh_path: meshPath, normals: [0, 2, 0] }), err => err.code === 'INVALID_INPUT' && /单位向量/.test(err.message))
  assert.throws(() => buildRequestPayload('set_mesh_attributes', { mesh_path: meshPath, normals: [0, NaN, 0] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh_attributes', { mesh_path: meshPath, tangents: [1, 0, 0] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh_attributes', { mesh_path: meshPath, tangents: [2, 0, 0, 1] }), err => err.code === 'INVALID_INPUT' && /xyz 必须是单位向量/.test(err.message))
  assert.throws(() => buildRequestPayload('set_mesh_attributes', { mesh_path: meshPath, tangents: [1, 0, 0, 0] }), err => err.code === 'INVALID_INPUT' && /w 必须是 1 或 -1/.test(err.message))
  assert.throws(() => buildRequestPayload('set_mesh_attributes', { mesh_path: meshPath, uvs: [0, 0, 1] }), err => err.code === 'INVALID_INPUT' && /2 的倍数/.test(err.message))
  assert.throws(() => buildRequestPayload('set_mesh_attributes', { mesh_path: meshPath, colors: [1, 1, 1, 1, 1] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh_attributes', { mesh_path: meshPath, colors: [1.2, 0, 0] }), err => err.code === 'INVALID_INPUT' && /0–1/.test(err.message))
  assert.throws(() => buildRequestPayload('set_mesh_attributes', { mesh_path: meshPath, clear_attributes: [] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh_attributes', { mesh_path: meshPath, clear_attributes: ['normal', 'normal'] }), err => err.code === 'INVALID_INPUT' && /重复项/.test(err.message))
  assert.throws(() => buildRequestPayload('set_mesh_attributes', { mesh_path: meshPath, clear_attributes: ['uv1'] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh_attributes', { mesh_path: meshPath, normals: [0, 1, 0], clear_attributes: ['normal'] }), err => err.code === 'INVALID_INPUT' && /不能同时清除并写入/.test(err.message))
  assert.throws(() => buildRequestPayload('set_mesh_attributes', { mesh_path: meshPath, uvs: [0, 0], translate: [1, 0, 0] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh_attributes', { mesh_path: meshPath, uvs: [0, 0], submeshes: [{ topology: 'points', indices: [0] }] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh_attributes', { mesh_path: meshPath, uvs: [0, 0], vertices: [0, 0, 0] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh_attributes', { mesh_path: meshPath, uvs: [0, 0], include_geometry: true }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh_attributes', { mesh_path: 'Assets/Game/Mesh.obj', uvs: [0, 0] }), err => err.code === 'INVALID_INPUT')

  const vertices = buildRequestPayload('set_mesh_vertices', {
    mesh_path: meshPath,
    vertices: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1],
    submeshes: [{ topology: 'triangles', indices: [0, 1, 2, 0, 2, 3] }],
  })
  assert.equal(vertices.action, 'set_mesh_vertices')
  assert.deepEqual(vertices.vertices, [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1])
  assert.deepEqual(vertices.submeshes, [{ topology: 'triangles', indices: [0, 1, 2, 0, 2, 3] }])
  const sameCount = buildRequestPayload('set_mesh_vertices', { mesh_path: meshPath, vertices: [0, 0, 0, 1, 0, 0, 0, 1, 0] })
  assert.equal('submeshes' in sameCount, false)
  assert.throws(() => buildRequestPayload('set_mesh_vertices', { mesh_path: meshPath }), err => err.code === 'INVALID_INPUT' && /需要 vertices/.test(err.message))
  assert.throws(() => buildRequestPayload('set_mesh_vertices', { mesh_path: meshPath, vertices: [] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh_vertices', { mesh_path: meshPath, vertices: [0, 0] }), err => err.code === 'INVALID_INPUT' && /3 的倍数/.test(err.message))
  assert.throws(() => buildRequestPayload('set_mesh_vertices', { mesh_path: meshPath, vertices: [0, Infinity, 0] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh_vertices', { mesh_path: meshPath, vertices: new Array(65536 * 3 + 3).fill(0) }), err => err.code === 'INVALID_INPUT' && /最多 196608 项/.test(err.message))
  assert.throws(() => buildRequestPayload('set_mesh_vertices', { mesh_path: meshPath, vertices: [0, 0, 0, 1, 0, 0, 0, 1, 0], submeshes: [] }), err => err.code === 'INVALID_INPUT' && /非空 submeshes/.test(err.message))
  assert.throws(() => buildRequestPayload('set_mesh_vertices', { mesh_path: meshPath, vertices: [0, 0, 0, 1, 0, 0, 0, 1, 0], submeshes: [{ topology: 'triangles', indices: [0, 1, 3] }] }), err => err.code === 'INVALID_INPUT' && /越界索引 3（新顶点数 3）/.test(err.message))
  assert.throws(() => buildRequestPayload('set_mesh_vertices', { mesh_path: meshPath, vertices: [0, 0, 0, 1, 0, 0, 0, 1, 0], submeshes: [{ topology: 'triangles', indices: [0, 1, 2, 0] }] }), err => err.code === 'INVALID_INPUT' && /能被 3 整除/.test(err.message))
  assert.throws(() => buildRequestPayload('set_mesh_vertices', { mesh_path: meshPath, vertices: [0, 0, 0], translate: [1, 0, 0] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh_vertices', { mesh_path: meshPath, vertices: [0, 0, 0], normals: [0, 1, 0] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh_vertices', { mesh_path: meshPath, vertices: [0, 0, 0], include_geometry: true }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh_vertices', { mesh_path: meshPath, vertices: [0, 0, 0], component_type: 'MeshRenderer' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh', { mesh_path: meshPath, translate: [1, 0, 0], normals: [0, 1, 0] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('get_mesh', { mesh_path: meshPath, vertices: [0, 0, 0] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh_topology', { mesh_path: meshPath, submeshes: [{ topology: 'points', indices: [0] }], vertices: [0, 0, 0] }), err => err.code === 'INVALID_INPUT')

  const attrFormatted = formatEditorResult({
    pending: false,
    job: { id: 'job-test-attrs', exit_code: 0 },
    response: {
      action: 'set_mesh_attributes',
      message: '已更新网格属性：写入 normals / uvs。',
      asset_path: meshPath,
      vertex_count: 2,
      triangle_count: 0,
      bounds_size: [1, 1, 1],
      bounds_center: [0, 0, 0],
      mesh_attributes: ['normal', 'uv0', 'color'],
      submesh_count: 1,
      mesh_normals: [0, 1, 0, 0, 0, 1],
      mesh_tangents: [1, 0, 0, 1, 0, 0, 1, -1],
      mesh_uvs: [0, 0, 1, 1],
      mesh_colors: [1, 0.5, 0.25, 1, 0.2, 0.4, 0.6, 0.8],
    },
  })
  assert.match(attrFormatted, /编辑器动作完成：set_mesh_attributes · job job-test-attrs \(exit=0\)/)
  assert.match(attrFormatted, /网格属性：normal, uv0, color/)
  assert.match(attrFormatted, /法线采样（2）：0,1,0 \| 0,0,1/)
  assert.match(attrFormatted, /切线采样（2）：1,0,0,1 \| 0,0,1,-1/)
  assert.match(attrFormatted, /UV0 采样（2）：0,0 \| 1,1/)
  assert.match(attrFormatted, /顶点色采样（2）：1,0.5,0.25,1 \| 0.2,0.4,0.6,0.8/)

  const vertFormatted = formatEditorResult({
    pending: false,
    job: { id: 'job-test-verts', exit_code: 0 },
    response: {
      action: 'set_mesh_vertices',
      message: '已替换网格顶点：18 -> 19（顶点数量变化，已丢弃旧属性：normal, uv0），子网格 1 个（triangles）。',
      asset_path: meshPath,
      vertex_count: 19,
      triangle_count: 8,
      bounds_size: [2, 2.5, 1],
      bounds_center: [0, 1.25, 0],
      mesh_attributes: [],
      submesh_count: 1,
      dropped_attributes: ['normal', 'uv0'],
    },
  })
  assert.match(vertFormatted, /编辑器动作完成：set_mesh_vertices · job job-test-verts \(exit=0\)/)
  assert.match(vertFormatted, /网格：19 顶点 \/ 8 三角形/)
  assert.match(vertFormatted, /已丢弃旧顶点属性：normal, uv0/)

  const editorTool = tools.find(t => t.name === 'game_unity_editor')
  const schema = editorTool.parameters.properties
  for (const action of ['set_mesh_attributes', 'set_mesh_vertices']) {
    assert.ok(editorTool.parameters.properties.action.enum.includes(action), action)
  }
  for (const field of ['normals', 'tangents', 'uvs', 'colors', 'vertices']) {
    assert.equal(schema[field].type, 'array', field)
    assert.equal(schema[field].items.type, 'number', field)
  }
  assert.equal(schema.clear_attributes.type, 'array')
  assert.deepEqual(schema.clear_attributes.items.enum, MESH_ATTRIBUTE_NAMES)
  assert.match(skill.content, /set_mesh_attributes/)
  assert.match(skill.content, /set_mesh_vertices/)
  assert.match(skill.content, /dropped_attributes/)

  for (const template of ['rollball-3d', 'unity-slice']) {
    const bridge = fs.readFileSync(path.join(root, 'templates', template, 'Assets', 'GameHarness', 'Editor', 'HarnessBridge.cs'), 'utf8')
    for (const action of ['set_mesh_attributes', 'set_mesh_vertices']) {
      assert.match(bridge, new RegExp(`case "${action}"`))
    }
    for (const fragment of ['SetMeshAttributes(', 'SetMeshVertices(', 'ValidateSubmeshSpecs(', 'MaxMeshVertices', 'mesh.Clear(false)', 'mesh_normals', 'mesh_tangents', 'mesh_uvs', 'mesh_colors', 'dropped_attributes', 'RequireFinite(']) {
      assert.ok(bridge.includes(fragment), `bridge is missing ${fragment}`)
    }
    assert.match(bridge, /BridgeVersion = "0\.7\.23"/)
  }

  const probeRoot = path.join(root, 'examples', 'probes', 'mesh-edit')
  const probeTest = fs.readFileSync(path.join(probeRoot, 'UnityProject', 'Assets', 'Game', 'MeshLab', 'Tests', 'Editor', 'MeshEditTests.cs'), 'utf8')
  for (const fragment of ['AttributeEditedMeshHasNormalsUvsAndColorsWithoutTangents', 'VertexEditedMeshAddsVertexDropsAttributesAndRebuildsIndices', 'AttrMeshPath', 'VertMeshPath', 'tangent cleared', 'normals dropped on vertex count change', 'reordered triangle b']) {
    assert.ok(probeTest.includes(fragment), `mesh-edit probe test is missing ${fragment}`)
  }
  const probeTasks = JSON.parse(fs.readFileSync(path.join(probeRoot, '.game-harness', 'tasks.json'), 'utf8'))
  const t2 = probeTasks.tasks.find(task => task.id === 'T2')
  assert.ok(t2, 'T2 missing')
  assert.equal(t2.status, 'done')
  assert.equal(t2.evidence[0].verified.checks[0].tests.platform, 'EditMode')
  assert.equal(t2.evidence[0].verified.checks[0].tests.passed, 11)
  assert.equal(t2.evidence[0].verified.checks[0].tests.total, 11)
})

test('buildRequestPayload validates mesh topology and preview capture actions', () => {
  const root = path.resolve(path.dirname(CLI_PATH), '..')
  const meshPath = 'Assets/Game/PreviewLab/TopoMesh.asset'
  const scenePath = 'Assets/Game/PreviewLab/PreviewScene.unity'

  assert.deepEqual(MESH_TOPOLOGIES, ['triangles', 'quads', 'lines', 'line_strip', 'points'])
  const topology = buildRequestPayload('set_mesh_topology', {
    mesh_path: meshPath,
    submeshes: [
      { topology: 'triangles', indices: [0, 1, 2] },
      { topology: 'QUADS', indices: [0, 1, 2, 3] },
      { topology: 'lines', indices: [0, 1] },
      { topology: 'line_strip', indices: [0, 1, 2] },
      { topology: 'points', indices: [0] },
    ],
    recalculate_normals: true,
  })
  assert.equal(topology.action, 'set_mesh_topology')
  assert.equal(topology.mesh_path, meshPath)
  assert.equal(topology.submeshes[1].topology, 'quads')
  assert.deepEqual(topology.submeshes[4].indices, [0])
  assert.equal(topology.recalculate_normals, true)
  assert.equal('recalculate_tangents' in topology, false)

  const tangentRebuild = buildRequestPayload('set_mesh_topology', {
    mesh_path: meshPath,
    submeshes: [{ topology: 'triangles', indices: [0, 1, 2] }],
    recalculate_normals: false,
    recalculate_tangents: true,
  })
  assert.equal(tangentRebuild.recalculate_tangents, true)
  assert.equal(tangentRebuild.recalculate_normals, false)

  assert.throws(() => buildRequestPayload('set_mesh_topology', { mesh_path: meshPath }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh_topology', { mesh_path: meshPath, submeshes: [] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh_topology', { mesh_path: meshPath, submeshes: [{ topology: 'nope', indices: [0] }] }), err => err.code === 'INVALID_INPUT' && /topology 只能是/.test(err.message))
  assert.throws(() => buildRequestPayload('set_mesh_topology', { mesh_path: meshPath, submeshes: [{ topology: 'points', indices: [0], extra: 1 }] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh_topology', { mesh_path: meshPath, submeshes: [{ topology: 'triangles', indices: [0, 1, 2, 3] }] }), err => err.code === 'INVALID_INPUT' && /能被 3 整除/.test(err.message))
  assert.throws(() => buildRequestPayload('set_mesh_topology', { mesh_path: meshPath, submeshes: [{ topology: 'quads', indices: [0, 1, 2] }] }), err => err.code === 'INVALID_INPUT' && /能被 4 整除/.test(err.message))
  assert.throws(() => buildRequestPayload('set_mesh_topology', { mesh_path: meshPath, submeshes: [{ topology: 'lines', indices: [0, 1, 2] }] }), err => err.code === 'INVALID_INPUT' && /能被 2 整除/.test(err.message))
  assert.throws(() => buildRequestPayload('set_mesh_topology', { mesh_path: meshPath, submeshes: [{ topology: 'line_strip', indices: [0] }] }), err => err.code === 'INVALID_INPUT' && /至少需要 2 个索引/.test(err.message))
  assert.throws(() => buildRequestPayload('set_mesh_topology', { mesh_path: meshPath, submeshes: [{ topology: 'points', indices: [-1] }] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh_topology', { mesh_path: meshPath, submeshes: [{ topology: 'points', indices: [1.5] }] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh_topology', { mesh_path: meshPath, submeshes: Array.from({ length: 17 }, () => ({ topology: 'points', indices: [0] })) }), err => err.code === 'INVALID_INPUT' && /最多 16 个子网格/.test(err.message))
  assert.throws(() => buildRequestPayload('set_mesh_topology', { mesh_path: meshPath, submeshes: [{ topology: 'points', indices: Array.from({ length: 131073 }, (_, i) => i % 8) }] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh_topology', { mesh_path: meshPath, submeshes: [{ topology: 'triangles', indices: [0, 1, 2] }, { topology: 'lines', indices: [0, 1] }], recalculate_tangents: true }), err => err.code === 'INVALID_INPUT' && /所有子网格都是 triangles/.test(err.message))
  assert.throws(() => buildRequestPayload('set_mesh_topology', { mesh_path: meshPath, submeshes: [{ topology: 'triangles', indices: [0, 1, 2] }], recalculate_tangents: 1 }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh_topology', { mesh_path: meshPath, submeshes: [{ topology: 'triangles', indices: [0, 1, 2] }], translate: [1, 0, 0] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh_topology', { mesh_path: meshPath, submeshes: [{ topology: 'triangles', indices: [0, 1, 2] }], flip_winding: true }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh_topology', { mesh_path: meshPath, submeshes: [{ topology: 'triangles', indices: [0, 1, 2] }], include_geometry: true }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh_topology', { mesh_path: meshPath, submeshes: [{ topology: 'triangles', indices: [0, 1, 2] }], component_type: 'MeshRenderer' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh_topology', { mesh_path: 'Assets/Game/Mesh.obj', submeshes: [{ topology: 'points', indices: [0] }] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh_topology', { mesh_path: 'Assets/../Mesh.asset', submeshes: [{ topology: 'points', indices: [0] }] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('get_mesh', { mesh_path: meshPath, submeshes: [{ topology: 'points', indices: [0] }] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh', { mesh_path: meshPath, translate: [1, 0, 0], submeshes: [{ topology: 'points', indices: [0] }] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_mesh_topology', { mesh_path: meshPath, submeshes: [{ topology: 'points', indices: [0] }], output_path: 'a.png' }), err => err.code === 'INVALID_INPUT')

  const ws = tempDir()
  const scenePreview = buildRequestPayload('capture_preview', { scene_path: scenePath, output_path: 'Previews/scene.png' }, { workspace: ws })
  assert.equal(scenePreview.action, 'capture_preview')
  assert.equal(scenePreview.scene_path, scenePath)
  assert.equal(scenePreview.width, 960)
  assert.equal(scenePreview.height, 540)
  assert.equal(scenePreview.output_path, path.resolve(ws, 'Previews/scene.png'))
  assert.equal('asset_path' in scenePreview, false)
  assert.equal('background_color' in scenePreview, false)
  const sceneCamera = buildRequestPayload('capture_preview', { scene_path: scenePath, object_path: 'Main Camera' }, { workspace: ws })
  assert.equal(sceneCamera.object_path, 'Main Camera')
  const assetPreview = buildRequestPayload('capture_preview', { asset_path: meshPath }, { workspace: ws })
  assert.equal(assetPreview.asset_path, meshPath)
  assert.equal(assetPreview.width, 512)
  assert.equal(assetPreview.height, 512)
  assert.ok(path.isAbsolute(assetPreview.output_path))
  assert.match(assetPreview.output_path.replace(/\\/g, '/'), /\/\.game-harness\/previews\/preview-[a-z0-9]+-[a-f0-9]{4}\.png$/)
  const tuned = buildRequestPayload('capture_preview', {
    asset_path: 'Assets/Game/PreviewLab/PreviewMat.mat',
    width: 256,
    height: 128,
    background_color: [0.1, 0.2, 0.3, 1],
  }, { workspace: ws })
  assert.equal(tuned.width, 256)
  assert.equal(tuned.height, 128)
  assert.deepEqual(tuned.background_color, [0.1, 0.2, 0.3, 1])
  const paramPreview = buildRequestPayload('capture_preview', {
    asset_path: meshPath,
    output_path: 'Previews/param.png',
    width: 256,
    height: 256,
    background_color: [0.1, 0.2, 0.3],
    transparent_background: true,
    camera_position: [1.5, 1.2, -2.5],
    camera_target: [0, 0.5, 0],
    camera_up: [0, 1, 0],
    camera_fov: 40,
    light_direction: [0.2, -1, 0.3],
    light_color: [1, 0.8, 0.6],
    light_intensity: 2.2,
    ambient_color: [0.2, 0.25, 0.3],
  }, { workspace: ws })
  assert.deepEqual(paramPreview.camera_position, [1.5, 1.2, -2.5])
  assert.deepEqual(paramPreview.camera_target, [0, 0.5, 0])
  assert.deepEqual(paramPreview.camera_up, [0, 1, 0])
  assert.equal(paramPreview.camera_fov, 40)
  assert.equal(paramPreview.transparent_background, true)
  assert.deepEqual(paramPreview.light_direction, [0.2, -1, 0.3])
  assert.deepEqual(paramPreview.light_color, [1, 0.8, 0.6])
  assert.equal(paramPreview.light_intensity, 2.2)
  assert.deepEqual(paramPreview.ambient_color, [0.2, 0.25, 0.3])
  const orthoPreview = buildRequestPayload('capture_preview', {
    asset_path: meshPath,
    camera_position: [0, 2, -4],
    camera_target: [0, 0.5, 0],
    camera_orthographic: true,
    camera_orthographic_size: 1.2,
  }, { workspace: ws })
  assert.equal(orthoPreview.camera_orthographic, true)
  assert.equal(orthoPreview.camera_orthographic_size, 1.2)

  assert.throws(() => buildRequestPayload('capture_preview', { scene_path: scenePath, asset_path: meshPath }, { workspace: ws }), err => err.code === 'INVALID_INPUT' && /二选一/.test(err.message))
  assert.throws(() => buildRequestPayload('capture_preview', {}, { workspace: ws }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('capture_preview', { asset_path: scenePath }, { workspace: ws }), err => err.code === 'INVALID_INPUT' && /scene_path/.test(err.message))
  assert.throws(() => buildRequestPayload('capture_preview', { asset_path: 'Assets/Art/Mesh.asset.meta' }, { workspace: ws }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('capture_preview', { asset_path: '../Mesh.asset' }, { workspace: ws }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('capture_preview', { scene_path: 'Assets/Scene.txt' }, { workspace: ws }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('capture_preview', { scene_path: scenePath, object_path: 'Main Camera', asset_path: meshPath }, { workspace: ws }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('capture_preview', { asset_path: meshPath, object_path: 'Main Camera' }, { workspace: ws }), err => err.code === 'INVALID_INPUT' && /只能用于 scene_path/.test(err.message))
  assert.throws(() => buildRequestPayload('capture_preview', { asset_path: meshPath, output_path: '../escape.png' }, { workspace: ws }), err => err.code === 'INVALID_INPUT' && /workspace 内/.test(err.message))
  assert.throws(() => buildRequestPayload('capture_preview', { asset_path: meshPath, output_path: 'Previews/a.jpg' }, { workspace: ws }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('capture_preview', { asset_path: meshPath, output_path: '.game-harness/previews' }, { workspace: ws }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('capture_preview', { asset_path: meshPath, width: 63 }, { workspace: ws }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('capture_preview', { asset_path: meshPath, height: 2049 }, { workspace: ws }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('capture_preview', { asset_path: meshPath, width: 512.5 }, { workspace: ws }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('capture_preview', { asset_path: meshPath, background_color: [0.1, 0.2] }, { workspace: ws }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('capture_preview', { asset_path: meshPath, background_color: [0, 0, 1.2] }, { workspace: ws }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('capture_preview', { asset_path: meshPath, camera_position: [1, 2, 3] }, { workspace: ws }), err => err.code === 'INVALID_INPUT' && /同时提供/.test(err.message))
  assert.throws(() => buildRequestPayload('capture_preview', { asset_path: meshPath, camera_target: [0, 0, 0] }, { workspace: ws }), err => err.code === 'INVALID_INPUT' && /同时提供/.test(err.message))
  assert.throws(() => buildRequestPayload('capture_preview', { asset_path: meshPath, camera_position: [1, 2, 3], camera_target: [1, 2, 3] }, { workspace: ws }), err => err.code === 'INVALID_INPUT' && /不能相同/.test(err.message))
  assert.throws(() => buildRequestPayload('capture_preview', { asset_path: meshPath, camera_position: [1, 2], camera_target: [0, 0, 0] }, { workspace: ws }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('capture_preview', { asset_path: meshPath, camera_up: [0, 1, 0] }, { workspace: ws }), err => err.code === 'INVALID_INPUT' && /camera_up/.test(err.message))
  assert.throws(() => buildRequestPayload('capture_preview', { asset_path: meshPath, camera_position: [1, 2, 3], camera_target: [0, 0, 0], camera_up: [0, 0, 0] }, { workspace: ws }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('capture_preview', { asset_path: meshPath, camera_position: [0, 5, 0], camera_target: [0, 0, 0], camera_up: [0, 100, 0] }, { workspace: ws }), err => err.code === 'INVALID_INPUT' && /平行/.test(err.message))
  assert.throws(() => buildRequestPayload('capture_preview', { asset_path: meshPath, camera_fov: 0 }, { workspace: ws }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('capture_preview', { asset_path: meshPath, camera_fov: 180 }, { workspace: ws }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('capture_preview', { asset_path: meshPath, camera_orthographic: true, camera_fov: 45 }, { workspace: ws }), err => err.code === 'INVALID_INPUT' && /不能与/.test(err.message))
  assert.throws(() => buildRequestPayload('capture_preview', { asset_path: meshPath, camera_orthographic: true, camera_orthographic_size: 0 }, { workspace: ws }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('capture_preview', { asset_path: meshPath, camera_orthographic: true, camera_orthographic_size: 10001 }, { workspace: ws }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('capture_preview', { asset_path: meshPath, camera_orthographic_size: 5 }, { workspace: ws }), err => err.code === 'INVALID_INPUT' && /camera_orthographic=true/.test(err.message))
  assert.throws(() => buildRequestPayload('capture_preview', { asset_path: meshPath, camera_orthographic: 'yes' }, { workspace: ws }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('capture_preview', { asset_path: meshPath, light_direction: [0, 0, 0] }, { workspace: ws }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('capture_preview', { asset_path: meshPath, light_direction: [0, 1] }, { workspace: ws }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('capture_preview', { asset_path: meshPath, light_color: [0, 0, 2] }, { workspace: ws }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('capture_preview', { asset_path: meshPath, light_intensity: 0 }, { workspace: ws }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('capture_preview', { asset_path: meshPath, light_intensity: 9 }, { workspace: ws }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('capture_preview', { asset_path: meshPath, ambient_color: [0.1, 0.2] }, { workspace: ws }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('capture_preview', { asset_path: meshPath, transparent_background: 'yes' }, { workspace: ws }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('get_hierarchy', { camera_position: [1, 2, 3] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('capture_preview', { asset_path: meshPath, component_type: 'Camera' }, { workspace: ws }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('capture_preview', { asset_path: meshPath, submeshes: [{ topology: 'points', indices: [0] }] }, { workspace: ws }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('get_hierarchy', { asset_path: meshPath }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('get_hierarchy', { width: 512 }), err => err.code === 'INVALID_INPUT')

  const topoFormatted = formatEditorResult({
    pending: false,
    job: { id: 'job-test-topo', exit_code: 0 },
    response: {
      action: 'set_mesh_topology',
      message: '已更新网格拓扑：2 个子网格 / 10 索引。',
      asset_path: meshPath,
      vertex_count: 18,
      triangle_count: 10,
      bounds_size: [2, 1, 1],
      bounds_center: [0, 0.5, 0],
      mesh_attributes: ['normal', 'uv0'],
      submesh_count: 2,
      mesh_submeshes: [
        { index: 0, topology: 'triangles', index_count: 6, triangle_count: 2, bounds_center: [0, 0, 0], bounds_size: [2, 0, 1] },
        { index: 1, topology: 'quads', index_count: 4, triangle_count: 2, bounds_center: [0, 0, 0], bounds_size: [2, 0, 1] },
      ],
    },
  })
  assert.match(topoFormatted, /编辑器动作完成：set_mesh_topology · job job-test-topo \(exit=0\)/)
  assert.match(topoFormatted, /子网格数量：2/)
  assert.match(topoFormatted, /- \[0\] triangles · 6 索引 \/ 2 三角形 · 包围盒 2×0×1/)
  assert.match(topoFormatted, /- \[1\] quads · 4 索引 \/ 2 三角形 · 包围盒 2×0×1/)
  assert.match(topoFormatted, /资源：Assets\/Game\/PreviewLab\/TopoMesh\.asset/)

  const previewFormatted = formatEditorResult({
    pending: false,
    job: { id: 'job-test-preview', exit_code: 0 },
    response: {
      action: 'capture_preview',
      message: '已生成资产预览截图：asset / mesh · 512×512（9721 字节）。资源：Assets/Game/PreviewLab/TopoMesh.asset',
      preview_kind: 'asset',
      preview_asset_type: 'mesh',
      preview_width: 512,
      preview_height: 512,
      preview_bytes: 9721,
      preview_transparent: true,
      preview_path: 'C:/ws/Previews/mesh.png',
      asset_path: meshPath,
    },
  })
  assert.match(previewFormatted, /编辑器动作完成：capture_preview · job job-test-preview \(exit=0\)/)
  assert.match(previewFormatted, /预览：asset \/ mesh · 512×512 · 9721 字节 · 透明背景 RGBA/)
  assert.match(previewFormatted, /预览文件：C:\/ws\/Previews\/mesh\.png/)
  assert.match(previewFormatted, /资源：Assets\/Game\/PreviewLab\/TopoMesh\.asset/)

  const editorTool = tools.find(t => t.name === 'game_unity_editor')
  for (const action of ['set_mesh_topology', 'capture_preview']) {
    assert.ok(editorTool.parameters.properties.action.enum.includes(action), action)
  }
  const schema = editorTool.parameters.properties
  assert.equal(schema.submeshes.type, 'array')
  assert.equal(schema.submeshes.minItems, 1)
  assert.equal(schema.submeshes.maxItems, 16)
  assert.deepEqual(schema.submeshes.items.required, ['topology', 'indices'])
  assert.deepEqual(schema.submeshes.items.properties.topology.enum, MESH_TOPOLOGIES)
  assert.equal(schema.submeshes.items.properties.indices.items.type, 'integer')
  for (const field of ['asset_path', 'output_path']) assert.equal(schema[field].type, 'string', field)
  for (const field of ['width', 'height']) {
    assert.equal(schema[field].type, 'integer', field)
    assert.equal(schema[field].minimum, 64)
    assert.equal(schema[field].maximum, 2048)
  }
  assert.equal(schema.background_color.minItems, 3)
  assert.equal(schema.background_color.maxItems, 4)
  assert.equal(schema.transparent_background.type, 'boolean')
  for (const field of ['camera_position', 'camera_target', 'camera_up', 'light_direction']) {
    assert.equal(schema[field].type, 'array', field)
    assert.equal(schema[field].minItems, 3, field)
    assert.equal(schema[field].maxItems, 3, field)
  }
  assert.equal(schema.camera_fov.minimum, 1)
  assert.equal(schema.camera_fov.maximum, 179)
  assert.equal(schema.camera_orthographic.type, 'boolean')
  assert.equal(schema.camera_orthographic_size.minimum, 0.01)
  assert.equal(schema.camera_orthographic_size.maximum, 10000)
  assert.equal(schema.light_intensity.minimum, 0.01)
  assert.equal(schema.light_intensity.maximum, 8)
  for (const field of ['light_color', 'ambient_color']) {
    assert.equal(schema[field].minItems, 3, field)
    assert.equal(schema[field].maxItems, 4, field)
  }
  assert.match(skill.content, /set_mesh_topology/)
  assert.match(skill.content, /capture_preview/)
  assert.match(skill.content, /camera_position/)
  assert.match(skill.content, /transparent_background/)
  assert.match(skill.content, /版本低于 0\.7\.23/)

  for (const template of ['rollball-3d', 'unity-slice']) {
    const bridge = fs.readFileSync(path.join(root, 'templates', template, 'Assets', 'GameHarness', 'Editor', 'HarnessBridge.cs'), 'utf8')
    for (const action of ['set_mesh_topology', 'capture_preview']) {
      assert.match(bridge, new RegExp(`case "${action}"`))
    }
    for (const fragment of ['SetMeshTopology(', 'CapturePreview(', 'CaptureAssetPreview(', 'CaptureScenePreview(', 'RenderCameraToPng(', 'TryGetObjectRendererBounds(', 'ParsePreviewBackground(', 'ParsePreviewSettings(', 'ApplyExplicitPreviewCamera(', 'ApplySceneCameraOverrides(', 'ComputePreviewOrthoSize(', 'MaxMeshTopologySubmeshes', 'MaxMeshTopologyIndices', 'MinPreviewSize', 'MaxPreviewSize', 'preview_transparent', 'transparent_background', 'renderer.sharedMaterials = previewMaterials', 'mesh.SetIndices(']) {
      assert.ok(bridge.includes(fragment), `bridge is missing ${fragment}`)
    }
    assert.match(bridge, /public const string BridgeVersion = "0\.7\.23"/)
  }

  const wsCmd = tempDir()
  initDemo(wsCmd)
  const fakeEditor = path.join(wsCmd, 'Unity.exe')
  fs.writeFileSync(fakeEditor, '')
  updateProject(wsCmd, { editor_path: fakeEditor })
  fs.mkdirSync(path.join(wsCmd, 'UnityProject'), { recursive: true })
  const defaultCmd = buildEditorBridgeCommand(readProject(wsCmd), wsCmd, { requestPath: path.join(wsCmd, 'req.json'), responsePath: path.join(wsCmd, 'resp.json'), action: 'get_mesh' })
  assert.ok(defaultCmd.args.includes('-nographics'), 'non-preview actions keep -nographics')
  assert.ok(defaultCmd.args.indexOf('-batchmode') < defaultCmd.args.indexOf('-nographics'))
  const graphicsCmd = buildEditorBridgeCommand(readProject(wsCmd), wsCmd, { requestPath: path.join(wsCmd, 'req.json'), responsePath: path.join(wsCmd, 'resp.json'), action: 'capture_preview', graphics: true })
  assert.equal(graphicsCmd.args.includes('-nographics'), false, 'capture_preview must launch with graphics enabled')
  assert.ok(graphicsCmd.args.includes('-batchmode'))
  assert.ok(graphicsCmd.args.indexOf('-batchmode') < graphicsCmd.args.indexOf('-executeMethod'))

  const probeRoot = path.join(root, 'examples', 'probes', 'mesh-topology-preview')
  const topologyTests = fs.readFileSync(path.join(probeRoot, 'UnityProject', 'Assets', 'Game', 'PreviewLab', 'Tests', 'Editor', 'MeshTopologyTests.cs'), 'utf8')
  assert.match(topologyTests, /mesh\.subMeshCount/)
  assert.match(topologyTests, /MeshTopology\.Quads/)
  assert.match(topologyTests, /MeshTopology\.Lines/)
  assert.match(topologyTests, /MeshTopology\.LineStrip/)
  assert.match(topologyTests, /MeshTopology\.Points/)
  assert.match(topologyTests, /tangent sign at /)
  const previewTests = fs.readFileSync(path.join(probeRoot, 'UnityProject', 'Assets', 'Game', 'PreviewLab', 'Tests', 'Editor', 'PreviewTests.cs'), 'utf8')
  assert.match(previewTests, /0x89, 0x50, 0x4E, 0x47/)
  assert.match(previewTests, /AssertPng\(ReadPreview\("scene\.png"\), 960, 540/)
  assert.match(previewTests, /AssertPng\(ReadPreview\("scene-nocamera\.png"\), 960, 540/)
  assert.match(previewTests, /AssertPng\(ReadPreview\("mesh\.png"\), 512, 512/)
  assert.match(previewTests, /AssertPng\(ReadPreview\("texture\.png"\), 512, 512/)
  assert.match(previewTests, /AssertPng\(ReadPreview\("material-slots\.png"\), 960, 540/)
  assert.match(previewTests, /SlotScenePersistsTwoMaterialPaths/)
  assert.match(previewTests, /Assets\/Game\/PreviewLab\/PreviewMatB\.mat/)
  assert.match(previewTests, /NoCameraSceneHasNoPersistedCameraAndRenderedPreview/)
  assert.match(previewTests, /ParameterizedAssetPreviewsUseTransparentBackground/)
  assert.match(previewTests, /ParameterizedScenePreviewContainsRenderedGeometry/)
  assert.match(previewTests, /Assert.AreEqual\(6, bytes\[25\]/)
  for (const file of ['scene.png', 'scene-nocamera.png', 'mesh.png', 'mesh-tangent.png', 'material.png', 'texture.png', 'material-slots.png', 'mesh-params.png', 'mesh-ortho.png', 'scene-params.png']) {
    const png = path.join(probeRoot, 'Previews', file)
    assert.ok(fs.existsSync(png), `missing probe preview ${file}`)
    assert.equal(fs.readFileSync(png).subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `${file} PNG header`)
  }
  for (const file of ['mesh-params.png', 'mesh-ortho.png']) {
    assert.equal(fs.readFileSync(path.join(probeRoot, 'Previews', file))[25], 6, `${file} should be RGBA`)
  }
  assert.equal(fs.readFileSync(path.join(probeRoot, 'Previews', 'scene-params.png'))[25], 2, 'scene-params.png should be RGB')
  const probeTasks = JSON.parse(fs.readFileSync(path.join(probeRoot, '.game-harness', 'tasks.json'), 'utf8'))
  assert.equal(probeTasks.tasks[0].id, 'T1')
  assert.equal(probeTasks.tasks[0].status, 'done')
  const latestEvidence = probeTasks.tasks[0].evidence.at(-1)
  assert.equal(latestEvidence.verified.checks[0].tests.platform, 'EditMode')
  assert.equal(latestEvidence.verified.checks[0].tests.passed, 15)
  assert.equal(latestEvidence.verified.checks[0].tests.total, 15)
  assert.equal(probeTasks.tasks[1].id, 'T2')
  assert.equal(probeTasks.tasks[1].status, 'done')
  const latestV18Evidence = probeTasks.tasks[1].evidence.at(-1)
  assert.equal(latestV18Evidence.verified.checks[0].tests.platform, 'EditMode')
  assert.equal(latestV18Evidence.verified.checks[0].tests.passed, 17)
  assert.equal(latestV18Evidence.verified.checks[0].tests.total, 17)
  const probeProject = JSON.parse(fs.readFileSync(path.join(probeRoot, '.game-harness', 'project.json'), 'utf8'))
  assert.equal(probeProject.gates.find(gate => gate.id === 'G0').status, 'passed')
  assert.equal(probeProject.gates.find(gate => gate.id === 'G1').status, 'pending')
})

test('mesh copy and reference sync validate payloads, formatting, schema and bridge implementation', () => {
  const root = path.resolve(path.dirname(CLI_PATH), '..')
  const sourcePath = 'Assets/Game/MeshLab/ProbeModel.obj'
  const assetPath = 'Assets/Game/MeshLab/ModelCopy.asset'
  const scenePath = 'Assets/Game/Scenes/ColliderScene.unity'

  const copied = buildRequestPayload('copy_mesh_to_asset', {
    source_path: 'Assets\\Game\\MeshLab\\ProbeModel.obj',
    asset_path: 'Assets\\Game\\MeshLab\\ModelCopy.asset',
  })
  assert.deepEqual(copied, { action: 'copy_mesh_to_asset', source_path: sourcePath, asset_path: assetPath })
  const namedCopy = buildRequestPayload('copy_mesh_to_asset', {
    source_path: sourcePath,
    asset_path: assetPath,
    mesh_name: 'RampMid',
    mesh_index: 1,
    overwrite: true,
  })
  assert.equal(namedCopy.mesh_name, 'RampMid')
  assert.equal(namedCopy.mesh_index, 1)
  assert.equal(namedCopy.overwrite, true)
  const assetCopy = buildRequestPayload('copy_mesh_to_asset', {
    source_path: assetPath,
    asset_path: 'Assets/Game/MeshLab/ModelCopy2.asset',
  })
  assert.equal(assetCopy.source_path, assetPath)

  assert.throws(() => buildRequestPayload('copy_mesh_to_asset', { asset_path: assetPath }), err => err.code === 'INVALID_INPUT' && /source_path/.test(err.message))
  assert.throws(() => buildRequestPayload('copy_mesh_to_asset', { source_path: sourcePath }), err => err.code === 'INVALID_INPUT' && /asset_path/.test(err.message))
  assert.throws(() => buildRequestPayload('copy_mesh_to_asset', { source_path: 'Assets/../ProbeModel.obj', asset_path: assetPath }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('copy_mesh_to_asset', { source_path: 'Assets/ProbeModel.obj.meta', asset_path: assetPath }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('copy_mesh_to_asset', { source_path: 'Assets/Probe.prefab', asset_path: assetPath }), err => err.code === 'INVALID_INPUT' && /只支持/.test(err.message))
  assert.throws(() => buildRequestPayload('copy_mesh_to_asset', { source_path: sourcePath, asset_path: 'Assets/ModelCopy.obj' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('copy_mesh_to_asset', { source_path: sourcePath, asset_path: 'Assets/../ModelCopy.asset' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('copy_mesh_to_asset', { source_path: assetPath, asset_path: assetPath }), err => err.code === 'INVALID_INPUT' && /不能相同/.test(err.message))
  assert.throws(() => buildRequestPayload('copy_mesh_to_asset', { source_path: sourcePath, asset_path: assetPath, mesh_name: ' ' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('copy_mesh_to_asset', { source_path: sourcePath, asset_path: assetPath, mesh_index: -1 }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('copy_mesh_to_asset', { source_path: sourcePath, asset_path: assetPath, mesh_index: 1.5 }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('copy_mesh_to_asset', { source_path: sourcePath, asset_path: assetPath, overwrite: 'yes' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('copy_mesh_to_asset', { source_path: sourcePath, asset_path: assetPath, scene_path: scenePath }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('copy_mesh_to_asset', { source_path: sourcePath, asset_path: assetPath, mesh_path: assetPath }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('get_mesh', { mesh_path: assetPath, source_path: sourcePath }), err => err.code === 'INVALID_INPUT' && /copy_mesh_to_asset/.test(err.message))
  assert.throws(() => buildRequestPayload('get_mesh', { mesh_path: assetPath, asset_path: assetPath }), err => err.code === 'INVALID_INPUT')

  const sync = buildRequestPayload('sync_mesh_references', {
    scene_path: 'Assets\\Game\\Scenes\\ColliderScene.unity',
    object_path: 'ColliderBody',
    mesh_path: assetPath,
  })
  assert.deepEqual(sync, { action: 'sync_mesh_references', scene_path: scenePath, object_path: 'ColliderBody', mesh_path: assetPath, save: true })
  const syncMinimal = buildRequestPayload('sync_mesh_references', { scene_path: scenePath, object_path: '  ' })
  assert.deepEqual(syncMinimal, { action: 'sync_mesh_references', scene_path: scenePath, save: true })
  assert.equal(buildRequestPayload('sync_mesh_references', { scene_path: scenePath, save: false }).save, false)

  assert.throws(() => buildRequestPayload('sync_mesh_references', {}), err => err.code === 'INVALID_INPUT' && /scene_path/.test(err.message))
  assert.throws(() => buildRequestPayload('sync_mesh_references', { scene_path: 'Assets/Game/Scenes/Main' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('sync_mesh_references', { scene_path: 'Assets/../Main.unity' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('sync_mesh_references', { scene_path: scenePath, object_path: 3 }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('sync_mesh_references', { scene_path: scenePath, mesh_path: sourcePath }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('sync_mesh_references', { scene_path: scenePath, save: 'no' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('sync_mesh_references', { scene_path: scenePath, asset_path: assetPath }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('sync_mesh_references', { scene_path: scenePath, component_type: 'MeshCollider' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('sync_mesh_references', { scene_path: scenePath, source_path: sourcePath }), err => err.code === 'INVALID_INPUT')

  const copyFormatted = formatEditorResult({
    pending: false,
    job: { id: 'job-test-copy', exit_code: 0 },
    response: {
      action: 'copy_mesh_to_asset',
      message: '已复制网格 default -> Assets/Game/MeshLab/ModelCopy.asset（16 顶点，可读）。',
      source_path: sourcePath,
      asset_path: assetPath,
      mesh_name: 'default',
      mesh_count: 1,
      source_was_readable: false,
      importer_restored: true,
      vertex_count: 16,
      triangle_count: 6,
      bounds_size: [1, 1, 1],
      bounds_center: [0, 0.5, 0],
      mesh_readable: true,
      mesh_attributes: ['normal', 'tangent'],
      submesh_count: 1,
      mesh_submeshes: [{ index: 0, topology: 'triangles', index_count: 18, triangle_count: 6, bounds_size: [1, 1, 1] }],
    },
  })
  assert.match(copyFormatted, /编辑器动作完成：copy_mesh_to_asset · job job-test-copy \(exit=0\)/)
  assert.match(copyFormatted, /来源网格资产：Assets\/Game\/MeshLab\/ProbeModel\.obj（default）/)
  assert.match(copyFormatted, /来源网格数量：1 · 源可读=否 · 导入器已恢复=是/)
  assert.match(copyFormatted, /网格属性：normal, tangent/)
  assert.match(copyFormatted, /资源：Assets\/Game\/MeshLab\/ModelCopy\.asset/)

  const syncFormatted = formatEditorResult({
    pending: false,
    job: { id: 'job-test-sync', exit_code: 0 },
    response: {
      action: 'sync_mesh_references',
      message: '已刷新网格引用：1 个对象 / 1 MeshFilter / 1 MeshCollider / 0 SkinnedMeshRenderer，已保存场景。',
      scene_path: scenePath,
      object_path: 'ColliderBody',
      asset_path: assetPath,
      refreshed_paths: ['ColliderBody'],
      mesh_filter_count: 1,
      mesh_collider_count: 1,
      skinned_mesh_renderer_count: 0,
      unresolved_count: 0,
      saved: true,
    },
  })
  assert.match(syncFormatted, /编辑器动作完成：sync_mesh_references · job job-test-sync \(exit=0\)/)
  assert.match(syncFormatted, /对象筛选：ColliderBody/)
  assert.match(syncFormatted, /网格筛选：Assets\/Game\/MeshLab\/ModelCopy\.asset/)
  assert.match(syncFormatted, /刷新对象：1 · MeshFilter 1 · MeshCollider 1 · SkinnedMeshRenderer 0 · 已保存场景/)
  assert.match(syncFormatted, /- ColliderBody/)
  assert.equal((syncFormatted.match(/对象筛选：ColliderBody/g) || []).length, 1)
  assert.equal((syncFormatted.match(/对象：ColliderBody/g) || []).length, 0)

  const editorTool = tools.find(t => t.name === 'game_unity_editor')
  const schema = editorTool.parameters.properties
  for (const action of ['copy_mesh_to_asset', 'sync_mesh_references']) {
    assert.ok(schema.action.enum.includes(action), action)
  }
  for (const field of ['source_path', 'mesh_name']) assert.equal(schema[field].type, 'string', field)
  assert.equal(schema.mesh_index.type, 'integer')
  assert.equal(schema.mesh_index.minimum, 0)
  assert.equal(schema.overwrite.type, 'boolean')
  assert.match(schema.asset_path.description, /copy_mesh_to_asset/)
  assert.match(schema.mesh_path.description, /sync_mesh_references/)
  assert.match(schema.save.description, /sync_mesh_references/)
  for (const fragment of ['copy_mesh_to_asset', 'sync_mesh_references', 'MESH_NOT_READABLE', 'ModelImporter.isReadable', 'refreshed_paths', '版本低于 0.7.23']) {
    assert.ok(skill.content.includes(fragment.replace(/\\/g, '')) || new RegExp(fragment).test(skill.content), `skill missing ${fragment}`)
  }

  for (const template of ['rollball-3d', 'unity-slice']) {
    const bridge = fs.readFileSync(path.join(root, 'templates', template, 'Assets', 'GameHarness', 'Editor', 'HarnessBridge.cs'), 'utf8')
    for (const action of ['copy_mesh_to_asset', 'sync_mesh_references']) {
      assert.match(bridge, new RegExp(`case "${action}"`))
    }
    for (const fragment of ['CopyMeshToAsset(', 'SyncMeshReferences(', 'MeshNotReadableError(', 'MESH_NOT_READABLE', 'source_was_readable', 'importer_restored', 'refreshed_paths', 'mesh_filter_count', 'mesh_collider_count', 'skinned_mesh_renderer_count', 'unresolved_count', 'request.overwrite', 'importer.SaveAndReimport()', 'mc.sharedMesh = null;', 'BridgeVersion = "0.7.23"']) {
      assert.ok(bridge.includes(fragment), `bridge is missing ${fragment}`)
    }
  }

  const probeRoot = path.join(root, 'examples', 'probes', 'mesh-edit')
  const probeTest = fs.readFileSync(path.join(probeRoot, 'UnityProject', 'Assets', 'Game', 'MeshLab', 'Tests', 'Editor', 'MeshEditTests.cs'), 'utf8')
  for (const fragment of ['CopiedModelMeshIsReadableAndSourceImporterRestored', 'SyncedColliderSceneUsesEditedMesh', 'source model importer is restored to non-readable', 'source model mesh stays non-readable', 'MeshCollider references edited mesh asset', 'refreshed collider bounds center', 'Assert.AreSame(copy, meshCollider.sharedMesh']) {
    assert.ok(probeTest.includes(fragment), `mesh-edit probe test is missing ${fragment}`)
  }
  assert.ok(fs.existsSync(path.join(probeRoot, 'UnityProject', 'Assets', 'Game', 'MeshLab', 'ProbeModel.obj')))
  assert.ok(fs.existsSync(path.join(probeRoot, 'UnityProject', 'Assets', 'Game', 'MeshLab', 'ModelCopy.asset')))
  assert.ok(fs.existsSync(path.join(probeRoot, 'UnityProject', 'Assets', 'Game', 'Scenes', 'ColliderScene.unity')))
  const probeTasks = JSON.parse(fs.readFileSync(path.join(probeRoot, '.game-harness', 'tasks.json'), 'utf8'))
  const t3 = probeTasks.tasks.find(task => task.id === 'T3')
  assert.ok(t3, 'T3 missing')
  assert.equal(t3.status, 'done')
  assert.equal(t3.evidence[0].verified.checks[0].tests.platform, 'EditMode')
  assert.equal(t3.evidence[0].verified.checks[0].tests.passed, 13)
  assert.equal(t3.evidence[0].verified.checks[0].tests.total, 13)
})

test('prefab asset actions validate payloads, formatting, schema and bridge implementation', () => {
  const root = path.resolve(path.dirname(CLI_PATH), '..')
  const prefabPath = 'Assets/Game/PrefabLab/Gate.prefab'
  const accentMat = 'Assets/Game/PrefabLab/Accent.mat'
  const darkMat = 'Assets/Game/PrefabLab/Dark.mat'

  assert.deepEqual(PREFAB_STEP_OPS, ['add_object', 'delete_object', 'rename_object', 'set_transform', 'set_parent', 'add_component', 'set_component', 'remove_component', 'assign_material'])

  const read = buildRequestPayload('get_prefab', { prefab_path: 'Assets\\Game\\PrefabLab\\Gate.prefab' })
  assert.deepEqual(read, { action: 'get_prefab', prefab_path: prefabPath })
  assert.throws(() => buildRequestPayload('get_prefab', {}), err => err.code === 'INVALID_INPUT' && /prefab_path/.test(err.message))
  assert.throws(() => buildRequestPayload('get_prefab', { prefab_path: 'Assets/Game/PrefabLab/Gate.unity' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('get_prefab', { prefab_path: 'Assets/../Gate.prefab' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('get_prefab', { prefab_path: 'Assets/Game/PrefabLab/Gate.prefab.meta' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('get_prefab', { prefab_path: prefabPath, steps: [{ op: 'delete_object', object_path: 'Gate' }] }), err => err.code === 'INVALID_INPUT' && /steps 只能用于 edit_prefab/.test(err.message))
  assert.throws(() => buildRequestPayload('get_prefab', { prefab_path: prefabPath, object_path: 'Gate' }), err => err.code === 'INVALID_INPUT' && /不接受顶层字段 object_path/.test(err.message))

  const steps = [
    { op: 'add_object', name: ' Mount ', primitive: 'CUBE', parent: ' Gate ', position: [0, 2.8, 0], rotation: [0, 45, 0], scale: [1, 2, 1], material_path: 'Assets\\Game\\PrefabLab\\Dark.mat', add_collider: true },
    { op: 'delete_object', object_path: ' Gate/Temp ' },
    { op: 'rename_object', object_path: 'Gate/Trim', new_name: ' Finial ' },
    { op: 'set_transform', object_path: 'Gate/Body', position: [0, 1.2, 0], rotation: [0, 0, 0], scale: [1.5, 2, 0.5], active: false },
    { op: 'set_parent', object_path: 'Gate/Banner', parent: '' },
    { op: 'add_component', object_path: 'Gate/Finial', component_type: 'Rigidbody', properties: [{ name: 'm_Mass', type: 'float', value: 2.5 }, { name: 'm_UseGravity', type: 'bool', value: false }] },
    { op: 'set_component', object_path: 'Gate/Finial', component_type: 'Rigidbody', component_index: 1, properties: [{ name: 'm_Mass', type: 'float', value: 3.25 }] },
    { op: 'remove_component', object_path: 'Gate/Finial', component_type: 'SphereCollider', component_index: 0 },
    { op: 'assign_material', object_path: 'Gate/Body', material_paths: ['Assets\\Game\\PrefabLab\\Accent.mat', 'Assets/Game/PrefabLab/Dark.mat'] },
    { op: 'assign_material', object_path: 'Gate/Finial', material_path: 'Assets\\Game\\PrefabLab\\Dark.mat' },
  ]
  const edited = buildRequestPayload('edit_prefab', { prefab_path: prefabPath, steps })
  assert.equal(edited.action, 'edit_prefab')
  assert.equal(edited.prefab_path, prefabPath)
  assert.equal(edited.steps.length, 10)
  assert.deepEqual(edited.steps[0], { op: 'add_object', name: 'Mount', primitive: 'cube', parent: 'Gate', position: [0, 2.8, 0], rotation: [0, 45, 0], scale: [1, 2, 1], material_path: darkMat, add_collider: true })
  assert.deepEqual(edited.steps[1], { op: 'delete_object', object_path: 'Gate/Temp' })
  assert.deepEqual(edited.steps[2], { op: 'rename_object', object_path: 'Gate/Trim', new_name: 'Finial' })
  assert.deepEqual(edited.steps[3], { op: 'set_transform', object_path: 'Gate/Body', position: [0, 1.2, 0], rotation: [0, 0, 0], scale: [1.5, 2, 0.5], active: false, set_active: true })
  assert.deepEqual(edited.steps[4], { op: 'set_parent', object_path: 'Gate/Banner', parent: '' })
  assert.deepEqual(edited.steps[5], { op: 'add_component', object_path: 'Gate/Finial', component_type: 'Rigidbody', properties: [{ name: 'm_Mass', type: 'float', float_value: 2.5 }, { name: 'm_UseGravity', type: 'bool', bool_value: false }] })
  assert.deepEqual(edited.steps[6], { op: 'set_component', object_path: 'Gate/Finial', component_type: 'Rigidbody', properties: [{ name: 'm_Mass', type: 'float', float_value: 3.25 }], component_index: 1, has_component_index: true })
  assert.deepEqual(edited.steps[7], { op: 'remove_component', object_path: 'Gate/Finial', component_type: 'SphereCollider', component_index: 0, has_component_index: true })
  assert.deepEqual(edited.steps[8], { op: 'assign_material', object_path: 'Gate/Body', material_paths: [accentMat, darkMat] })
  assert.deepEqual(edited.steps[9], { op: 'assign_material', object_path: 'Gate/Finial', material_path: darkMat })

  const minimalAdd = buildRequestPayload('edit_prefab', { prefab_path: prefabPath, steps: [{ op: 'add_object', name: 'Empty' }, { op: 'add_component', object_path: 'Gate/Empty', component_type: 'Rigidbody' }] })
  assert.deepEqual(minimalAdd.steps[0], { op: 'add_object', name: 'Empty' })
  assert.deepEqual(minimalAdd.steps[1], { op: 'add_component', object_path: 'Gate/Empty', component_type: 'Rigidbody' })

  assert.throws(() => buildRequestPayload('edit_prefab', { prefab_path: prefabPath }), err => err.code === 'INVALID_INPUT' && /非空 steps/.test(err.message))
  assert.throws(() => buildRequestPayload('edit_prefab', { prefab_path: prefabPath, steps: [] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('edit_prefab', { prefab_path: prefabPath, steps: 'x' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('edit_prefab', { prefab_path: prefabPath, steps: Array.from({ length: 101 }, (_, i) => ({ op: 'delete_object', object_path: `Gate/T${i}` })) }), err => err.code === 'INVALID_INPUT' && /最多 100 步/.test(err.message))
  assert.throws(() => buildRequestPayload('edit_prefab', { prefab_path: prefabPath, steps: [null] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('edit_prefab', { prefab_path: prefabPath, steps: [{ object_path: 'Gate' }] }), err => err.code === 'INVALID_INPUT' && /op 必填/.test(err.message))
  assert.throws(() => buildRequestPayload('edit_prefab', { prefab_path: prefabPath, steps: [{ op: 'explode', object_path: 'Gate' }] }), err => err.code === 'INVALID_INPUT' && /不支持/.test(err.message))
  assert.throws(() => buildRequestPayload('edit_prefab', { prefab_path: prefabPath, steps: [{ op: 'delete_object', object_path: 'Gate', new_name: 'X' }] }), err => err.code === 'INVALID_INPUT' && /不是 delete_object 支持的字段/.test(err.message))
  assert.throws(() => buildRequestPayload('edit_prefab', { prefab_path: prefabPath, steps: [{ op: 'add_object' }] }), err => err.code === 'INVALID_INPUT' && /name/.test(err.message))
  assert.throws(() => buildRequestPayload('edit_prefab', { prefab_path: prefabPath, steps: [{ op: 'add_object', name: 'A/B' }] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('edit_prefab', { prefab_path: prefabPath, steps: [{ op: 'add_object', name: 'A', primitive: 'torus' }] }), err => err.code === 'INVALID_INPUT' && /primitive/.test(err.message))
  assert.throws(() => buildRequestPayload('edit_prefab', { prefab_path: prefabPath, steps: [{ op: 'add_object', name: 'A', parent: 5 }] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('edit_prefab', { prefab_path: prefabPath, steps: [{ op: 'add_object', name: 'A', position: [0, 0] }] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('edit_prefab', { prefab_path: prefabPath, steps: [{ op: 'add_object', name: 'A', material_path: 'Assets/A.png' }] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('edit_prefab', { prefab_path: prefabPath, steps: [{ op: 'add_object', name: 'A', add_collider: 'yes' }] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('edit_prefab', { prefab_path: prefabPath, steps: [{ op: 'delete_object' }] }), err => err.code === 'INVALID_INPUT' && /object_path/.test(err.message))
  assert.throws(() => buildRequestPayload('edit_prefab', { prefab_path: prefabPath, steps: [{ op: 'rename_object', object_path: 'Gate/A', new_name: 'B/C' }] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('edit_prefab', { prefab_path: prefabPath, steps: [{ op: 'set_transform', object_path: 'Gate/A' }] }), err => err.code === 'INVALID_INPUT' && /至少需要/.test(err.message))
  assert.throws(() => buildRequestPayload('edit_prefab', { prefab_path: prefabPath, steps: [{ op: 'set_transform', object_path: 'Gate/A', active: 'false' }] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('edit_prefab', { prefab_path: prefabPath, steps: [{ op: 'set_parent', object_path: 'Gate/A' }] }), err => err.code === 'INVALID_INPUT' && /parent/.test(err.message))
  assert.throws(() => buildRequestPayload('edit_prefab', { prefab_path: prefabPath, steps: [{ op: 'set_parent', object_path: 'Gate/A', parent: 4 }] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('edit_prefab', { prefab_path: prefabPath, steps: [{ op: 'add_component', object_path: 'Gate/A' }] }), err => err.code === 'INVALID_INPUT' && /component_type/.test(err.message))
  assert.throws(() => buildRequestPayload('edit_prefab', { prefab_path: prefabPath, steps: [{ op: 'add_component', object_path: 'Gate/A', component_type: 'A/B' }] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('edit_prefab', { prefab_path: prefabPath, steps: [{ op: 'add_component', object_path: 'Gate/A', component_type: 'Rigidbody', properties: [] }] }), err => err.code === 'INVALID_INPUT' && /properties/.test(err.message))
  assert.throws(() => buildRequestPayload('edit_prefab', { prefab_path: prefabPath, steps: [{ op: 'add_component', object_path: 'Gate/A', component_type: 'Rigidbody', properties: [{ name: 'x', type: 'quaternion', value: 1 }] }] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('edit_prefab', { prefab_path: prefabPath, steps: [{ op: 'set_component', object_path: 'Gate/A', component_type: 'Rigidbody' }] }), err => err.code === 'INVALID_INPUT' && /set_component/.test(err.message))
  assert.throws(() => buildRequestPayload('edit_prefab', { prefab_path: prefabPath, steps: [{ op: 'remove_component', object_path: 'Gate/A', component_type: 'Rigidbody', component_index: -1 }] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('edit_prefab', { prefab_path: prefabPath, steps: [{ op: 'assign_material', object_path: 'Gate/A' }] }), err => err.code === 'INVALID_INPUT' && /material_path/.test(err.message))
  assert.throws(() => buildRequestPayload('edit_prefab', { prefab_path: prefabPath, steps: [{ op: 'assign_material', object_path: 'Gate/A', material_path: accentMat, material_paths: [accentMat] }] }), err => err.code === 'INVALID_INPUT' && /不能同时传/.test(err.message))
  assert.throws(() => buildRequestPayload('edit_prefab', { prefab_path: prefabPath, steps: [{ op: 'assign_material', object_path: 'Gate/A', material_paths: [] }] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('edit_prefab', { prefab_path: prefabPath, steps: [{ op: 'assign_material', object_path: 'Gate/A', material_paths: Array.from({ length: 17 }, () => accentMat) }] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('edit_prefab', { prefab_path: prefabPath, steps: [{ op: 'assign_material', object_path: 'Gate/A', material_path: 'Assets/A.txt' }] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('edit_prefab', { prefab_path: prefabPath, steps: [{ op: 'delete_object', object_path: 'Gate/A' }], object_path: 'Gate' }), err => err.code === 'INVALID_INPUT' && /不接受顶层字段 object_path/.test(err.message))
  assert.throws(() => buildRequestPayload('edit_prefab', { prefab_path: prefabPath, steps: [{ op: 'delete_object', object_path: 'Gate/A' }], material_path: accentMat }), err => err.code === 'INVALID_INPUT' && /不接受顶层字段 material_path/.test(err.message))

  const hierarchy = [
    { path: 'Gate', name: 'Gate', depth: 0, active: true, components: ['Transform'], local_position: [0, 0, 0], local_euler: [0, 0, 0], local_scale: [1, 1, 1] },
    { path: 'Gate/Body', name: 'Body', depth: 1, active: true, components: ['Transform', 'MeshFilter', 'BoxCollider', 'MeshRenderer'], local_position: [0, 1.2, 0], local_euler: [0, 0, 0], local_scale: [1.5, 2, 0.5] },
    { path: 'Gate/Module', name: 'Module', depth: 1, active: false, components: ['Transform'], local_position: [0, 2.8, 0], local_euler: [0, 0, 0], local_scale: [1, 1, 1], prefab: 'Assets/Game/PrefabLab/Module.prefab' },
  ]
  const slots = [{ object_path: 'Gate/Body', material_paths: [accentMat], material_count: 1, mesh_submesh_count: 1 }]
  const readFormatted = formatEditorResult({
    pending: false,
    job: { id: 'job-test-prefab-read', exit_code: 0 },
    response: {
      action: 'get_prefab',
      message: '已读取预制体（3 个对象，1 个材质槽对象，只读未保存）。',
      prefab_path: prefabPath,
      prefab_object_count: 3,
      prefab_hierarchy: hierarchy,
      prefab_material_slots: slots,
      prefab_bounds_center: [0, 1.7, 0],
      prefab_bounds_size: [1.5, 3, 0.5],
      saved: false,
    },
  })
  assert.match(readFormatted, /编辑器动作完成：get_prefab · job job-test-prefab-read \(exit=0\)/)
  assert.match(readFormatted, /预制体：Assets\/Game\/PrefabLab\/Gate\.prefab/)
  assert.match(readFormatted, /对象数量：3/)
  assert.match(readFormatted, /- Gate \[Transform\] · pos=0,0,0 rot=0,0,0 scale=1,1,1/)
  assert.match(readFormatted, /  - Gate\/Body \[Transform, MeshFilter, BoxCollider, MeshRenderer\] · pos=0,1\.2,0 rot=0,0,0 scale=1\.5,2,0\.5/)
  assert.match(readFormatted, /  - Gate\/Module \(inactive\) \[Transform\] \(嵌套预制体: Assets\/Game\/PrefabLab\/Module\.prefab\) · pos=0,2\.8,0/)
  assert.match(readFormatted, /材质槽对象数量：1/)
  assert.match(readFormatted, /- Gate\/Body · 1 槽 · 网格子网格 1 · \[0\] Assets\/Game\/PrefabLab\/Accent\.mat/)
  assert.match(readFormatted, /包围盒中心：0, 1\.7, 0/)
  assert.match(readFormatted, /包围盒尺寸：1\.5 × 3 × 0\.5/)
  assert.doesNotMatch(readFormatted, /编辑步骤/)

  const editFormatted = formatEditorResult({
    pending: false,
    job: { id: 'job-test-prefab-edit', exit_code: 0 },
    response: {
      action: 'edit_prefab',
      message: '已批处理编辑预制体（2 步）并保存。',
      prefab_path: prefabPath,
      prefab_object_count: 3,
      prefab_hierarchy: hierarchy,
      prefab_material_slots: slots,
      prefab_bounds_center: [0, 1.7, 0],
      prefab_bounds_size: [1.5, 3, 0.5],
      applied_count: 2,
      modified_paths: ['Gate/Body', 'Gate/Mount'],
      saved: true,
    },
  })
  assert.match(editFormatted, /编辑器动作完成：edit_prefab · job job-test-prefab-edit \(exit=0\)/)
  assert.match(editFormatted, /编辑步骤：已执行 2 步 · 已保存预制体/)
  assert.match(editFormatted, /- Gate\/Body\n- Gate\/Mount/)

  const editorTool = tools.find(t => t.name === 'game_unity_editor')
  const schema = editorTool.parameters.properties
  for (const action of ['get_prefab', 'edit_prefab']) assert.ok(schema.action.enum.includes(action), action)
  assert.match(editorTool.description, /get_prefab/)
  assert.match(editorTool.description, /edit_prefab/)
  assert.match(editorTool.description, /最多 100 步/)
  assert.match(schema.prefab_path.description, /get_prefab \/ edit_prefab/)
  assert.equal(schema.steps.type, 'array')
  assert.equal(schema.steps.minItems, 1)
  assert.equal(schema.steps.maxItems, 100)
  assert.deepEqual(schema.steps.items.required, ['op'])
  assert.deepEqual(schema.steps.items.properties.op.enum, PREFAB_STEP_OPS)
  assert.equal(schema.steps.items.additionalProperties, false)
  assert.deepEqual(schema.steps.items.properties.primitive.enum, ['empty', 'cube', 'sphere', 'capsule', 'cylinder', 'plane', 'quad'])
  assert.equal(schema.steps.items.properties.properties.items.properties.type.enum.includes('object'), true)
  for (const fragment of ['get_prefab', 'edit_prefab', '版本低于 0.7.23']) {
    assert.ok(skill.content.includes(fragment), `skill missing ${fragment}`)
  }
  assert.match(skill.content, /不落盘|不保存/)

  for (const template of ['rollball-3d', 'unity-slice']) {
    const bridge = fs.readFileSync(path.join(root, 'templates', template, 'Assets', 'GameHarness', 'Editor', 'HarnessBridge.cs'), 'utf8')
    for (const action of ['get_prefab', 'edit_prefab']) assert.match(bridge, new RegExp(`case "${action}"`))
    for (const fragment of ['GetPrefab(', 'EditPrefab(', 'ApplyPrefabStep(', 'AddPrefabObject(', 'ApplyRendererMaterialAssignment(', 'ResolveComponentOnObject(', 'NormalizePrefabPath(', 'FindPrefabObject(', 'RequirePrefabObject(', 'AppendPrefabHierarchy(', 'FillPrefabResponse(', 'LoadPrefabContents(', 'UnloadPrefabContents(', 'SaveAsPrefabAsset(', 'request.steps', 'modified_paths', 'applied_count', 'prefab_object_count', 'prefab_hierarchy', 'prefab_material_slots', 'prefab_bounds_center', 'prefab_bounds_size', 'cannot delete the prefab root object', 'return AddPrefabObject(root, step, index);', 'objectRoot', 'BridgeVersion = "0.7.23"']) {
      assert.ok(bridge.includes(fragment), `${template} bridge is missing ${fragment}`)
    }
  }

  const probeRoot = path.join(root, 'examples', 'probes', 'prefab-edit')
  const probeTest = fs.readFileSync(path.join(probeRoot, 'UnityProject', 'Assets', 'PrefabLab', 'Tests', 'Editor', 'PrefabEditTests.cs'), 'utf8')
  for (const fragment of ['GatePrefabStructureMatchesBatchEdits', 'EditedPrefabInstantiatesWithExpectedComponents', 'AssertEditedHierarchy', 'BodyMutated', 'SphereCollider should be removed by remove_component', 'Rigidbody should be added by add_component', 'set_component should overwrite the mass', 'Banner should have been reparented under Mount', 'Banner world position should reflect Mount(2.8) + Banner(0.3)']) {
    assert.ok(probeTest.includes(fragment), `prefab-edit probe test is missing ${fragment}`)
  }
  const gatePrefabPath = path.join(probeRoot, 'UnityProject', 'Assets', 'PrefabLab', 'Gate.prefab')
  assert.ok(fs.existsSync(gatePrefabPath), 'Gate.prefab missing')
  assert.equal(createHash('sha256').update(fs.readFileSync(gatePrefabPath)).digest('hex').toUpperCase(), '0F7EF4F9228C92DE6EE63E54AC34A94643456C39D6DE82F79BED3D1261280C5F')
  for (const file of ['Accent.mat', 'Dark.mat', 'Lab.unity']) assert.ok(fs.existsSync(path.join(probeRoot, 'UnityProject', 'Assets', 'PrefabLab', file)), `${file} missing`)
  const probeTasks = JSON.parse(fs.readFileSync(path.join(probeRoot, '.game-harness', 'tasks.json'), 'utf8'))
  assert.equal(probeTasks.tasks[0].id, 'T1')
  assert.equal(probeTasks.tasks[0].status, 'done')
  const latestEvidence = probeTasks.tasks[0].evidence.at(-1)
  assert.equal(latestEvidence.verified.checks[0].tests.platform, 'EditMode')
  assert.equal(latestEvidence.verified.checks[0].tests.passed, 9)
  assert.equal(latestEvidence.verified.checks[0].tests.total, 9)
  const probeProject = JSON.parse(fs.readFileSync(path.join(probeRoot, '.game-harness', 'project.json'), 'utf8'))
  assert.equal(probeProject.gates.find(gate => gate.id === 'G0').status, 'passed')
  assert.equal(probeProject.gates.find(gate => gate.id === 'G1').status, 'pending')
})

test('renderer material slots validate payloads, formatting, schema and bridge implementation', () => {
  const read = buildRequestPayload('get_renderer_materials', { object_path: 'TopoMesh' })
  assert.deepEqual(read, { action: 'get_renderer_materials', object_path: 'TopoMesh' })
  assert.throws(() => buildRequestPayload('get_renderer_materials', {}), err => err.code === 'INVALID_INPUT' && /object_path/.test(err.message))
  assert.throws(() => buildRequestPayload('get_renderer_materials', { object_path: 'A', material_path: 'Assets/M.mat' }), err => err.code === 'INVALID_INPUT' && /不接受 material_path/.test(err.message))
  assert.throws(() => buildRequestPayload('get_renderer_materials', { object_path: 'A', material_paths: ['Assets/M.mat'] }), err => err.code === 'INVALID_INPUT')

  const single = buildRequestPayload('assign_material', { object_path: 'A', material_path: 'Assets\\Game\\M.mat' })
  assert.equal(single.material_path, 'Assets/Game/M.mat')
  assert.equal(single.save, true)
  assert.equal('material_paths' in single, false)
  const multi = buildRequestPayload('assign_material', { object_path: 'A', material_paths: ['Assets/Game/A.mat', 'Assets/Game/B.mat'], save: false })
  assert.deepEqual(multi.material_paths, ['Assets/Game/A.mat', 'Assets/Game/B.mat'])
  assert.equal(multi.save, false)
  assert.equal('material_path' in multi, false)

  assert.throws(() => buildRequestPayload('assign_material', { object_path: 'A' }), err => err.code === 'INVALID_INPUT' && /material_path/.test(err.message))
  assert.throws(() => buildRequestPayload('assign_material', { object_path: 'A', material_path: 'Assets/M.mat', material_paths: ['Assets/M.mat'] }), err => err.code === 'INVALID_INPUT' && /不能同时传/.test(err.message))
  assert.throws(() => buildRequestPayload('assign_material', { object_path: 'A', material_paths: [] }), err => err.code === 'INVALID_INPUT' && /非空数组/.test(err.message))
  assert.throws(() => buildRequestPayload('assign_material', { object_path: 'A', material_paths: Array.from({ length: 17 }, (_, i) => `Assets/M${i}.mat`) }), err => err.code === 'INVALID_INPUT' && /最多 16/.test(err.message))
  assert.throws(() => buildRequestPayload('assign_material', { object_path: 'A', material_paths: ['Assets/../Secret.mat'] }), err => err.code === 'INVALID_INPUT' && /不带 \.\./.test(err.message))
  assert.throws(() => buildRequestPayload('assign_material', { object_path: 'A', material_paths: ['Assets/M.png'] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('assign_material', { object_path: 'A', material_paths: [123] }), err => err.code === 'INVALID_INPUT')

  const formattedRead = formatEditorResult({
    job: { id: 'job-test-0001', exit_code: 0 },
    response: { action: 'get_renderer_materials', scene_path: 'Assets/S.unity', object_path: 'TopoMesh', material_paths: ['Assets/A.mat', ''], material_count: 2, mesh_submesh_count: 2, message: '已读取对象的 2 个材质槽。' },
  })
  assert.match(formattedRead, /材质槽数量：2 · 网格子网格 2/)
  assert.match(formattedRead, /- \[0\] Assets\/A\.mat/)
  assert.match(formattedRead, /- \[1\] （空）/)
  const formattedMulti = formatEditorResult({
    job: { id: 'job-test-0002', exit_code: 0 },
    response: { action: 'assign_material', scene_path: 'Assets/S.unity', object_path: 'TopoMesh', material_paths: ['Assets/A.mat', 'Assets/B.mat'], material_count: 2, mesh_submesh_count: 2, message: '已给对象赋 2 个材质槽。' },
  })
  assert.match(formattedMulti, /已给对象赋 2 个材质槽/)
  assert.match(formattedMulti, /材质槽数量：2 · 网格子网格 2/)

  const editorTool = tools.find(tool => tool.name === 'game_unity_editor')
  assert.ok(editorTool.parameters.properties.action.enum.includes('get_renderer_materials'))
  assert.equal(editorTool.parameters.properties.material_paths.maxItems, 16)
  assert.match(editorTool.description, /get_renderer_materials/)

  const root = path.resolve(path.dirname(CLI_PATH), '..')
  const bridge = fs.readFileSync(path.join(root, 'templates', 'rollball-3d', 'Assets', 'GameHarness', 'Editor', 'HarnessBridge.cs'), 'utf8')
  for (const fragment of ['case "get_renderer_materials"', 'GetRendererMaterials(', 'ApplyRendererMaterialAssignment(', 'materialPaths.Length != mesh.subMeshCount', 'must equal mesh submesh count', 'renderer.sharedMaterials = materials;', 'assign_material accepts either material_path or material_paths, not both', 'NormalizeMaterialPath(']) {
    assert.ok(bridge.includes(fragment), `bridge is missing ${fragment}`)
  }
})

test('grid-content schema and validator accept the shipped template content and reject cross-field errors', () => {
  const repoRoot = path.resolve(path.dirname(CLI_PATH), '..')
  const contentDir = path.join(repoRoot, 'templates', 'unity-slice', 'Assets', 'Game', 'Resources')
  const contentFile = path.join(contentDir, 'grid-content.json')
  const schemaFile = path.join(contentDir, 'grid-content.schema.json')
  const schema = JSON.parse(fs.readFileSync(schemaFile, 'utf8'))
  assert.equal(schema.title, 'Game Harness GridRun Content')
  assert.deepEqual(schema.required, ['schemaVersion', 'id', 'title', 'board', 'run', 'enemies', 'floors', 'upgrades'])

  const result = validateGridContentFile(contentFile)
  assert.equal(result.valid, true, JSON.stringify(result.errors))
  assert.equal(result.errors.length, 0)
  assert.equal(result.summary.id, 'gridrun-default')
  assert.equal(result.summary.floorCount, 10)
  assert.equal(result.summary.enemyCount, 2)
  assert.equal(result.summary.upgradeCount, 6)
  assert.equal(result.summary.totalSpawns, 35)
  assert.equal(result.summary.maxSpawnsPerFloor, 5)

  const data = JSON.parse(fs.readFileSync(contentFile, 'utf8'))
  data.floors[0].spawns[0].enemyId = 'ghost'
  data.floors.pop()
  data.upgrades[0].extra = true
  data.enemies[0].attackPerFloorDivisor = 0
  const bad = validateGridContent(data)
  assert.equal(bad.valid, false)
  assert.ok(bad.errors.some(e => e.path === '$.floors[0].spawns[0].enemyId' && /未定义的敌人/.test(e.message)))
  assert.ok(bad.errors.some(e => e.path === '$.floors' && /1\.\.10/.test(e.message)))
  assert.ok(bad.errors.some(e => e.path === '$.upgrades[0].extra' && /未知字段/.test(e.message)))
  assert.ok(bad.errors.some(e => e.path === '$.enemies[0].attackPerFloorDivisor' && /1\.\.99/.test(e.message)))

  const tooMany = JSON.parse(fs.readFileSync(contentFile, 'utf8'))
  tooMany.board.width = 2
  tooMany.board.height = 2
  const capacity = validateGridContent(tooMany)
  assert.equal(capacity.valid, false)
  assert.ok(capacity.errors.some(e => /可容纳上限 2/.test(e.message)))

  const brokenJson = parseGridContent('{"schemaVersion":1,}')
  assert.equal(brokenJson.valid, false)
  assert.match(brokenJson.errors[0].message, /JSON 语法错误/)

  // Runtime-strict token rules: 20.0 and duplicate keys must be rejected before Unity ever runs.
  const rawContent = fs.readFileSync(contentFile, 'utf8')
  const decimal = parseGridContent(rawContent.replace('"startHp": 20', '"startHp": 20.0'))
  assert.equal(decimal.valid, false)
  assert.ok(decimal.errors.some(e => e.path === '$.run.startHp' && /小数或指数记法/.test(e.message)))
  const exponent = parseGridContent(rawContent.replace('"startAttack": 3', '"startAttack": 3e0'))
  assert.equal(exponent.valid, false)
  assert.ok(exponent.errors.some(e => e.path === '$.run.startAttack' && /小数或指数记法/.test(e.message)))
  const duplicate = parseGridContent(rawContent.replace('"schemaVersion": 1,', '"schemaVersion": 1,\n  "id": "duplicate",'))
  assert.equal(duplicate.valid, false)
  assert.ok(duplicate.errors.some(e => e.path === '$.id' && /重复/.test(e.message)))
  assert.throws(() => validateGridContentFile(path.join(contentDir, 'missing.json')), err => err.code === 'CONTENT_FILE_MISSING')
})

test('content validation tool and CLI validate workspace grid-content.json', async () => {
  const ws = tempDir()
  initDemo(ws)
  // grid-content.json 属于旧夹具模板（默认模板已换成 survivor 新旗舰），这里显式选 grid。
  const result = scaffoldUnityProject(ws, { template: 'grid' })
  const contentFile = path.join(result.unityProject, 'Assets', 'Game', 'Resources', 'grid-content.json')
  assert.ok(fs.existsSync(contentFile))
  assert.ok(fs.existsSync(path.join(result.unityProject, 'Assets', 'Game', 'Resources', 'grid-content.schema.json')))

  const okText = await callTool('game_content_validate', { workspace: ws }, { defaultWorkspace: ws })
  assert.match(okText, /内容校验：通过/)
  assert.match(okText, /id=gridrun-default/)
  assert.match(okText, /grid-content\.schema\.json/)

  const cliOk = spawnSync(process.execPath, [CLI_PATH, 'content-validate', '--workspace', ws], { encoding: 'utf8' })
  assert.equal(cliOk.status, 0, cliOk.stderr)
  assert.match(cliOk.stdout, /内容校验：通过/)

  const data = JSON.parse(fs.readFileSync(contentFile, 'utf8'))
  data.floors[0].spawns[0].enemyId = 'unknown-enemy'
  fs.writeFileSync(contentFile, JSON.stringify(data, null, 2))
  const badText = await callTool('game_content_validate', { workspace: ws }, { defaultWorkspace: ws })
  assert.match(badText, /内容校验：未通过/)
  assert.match(badText, /未定义的敌人：unknown-enemy/)
  const cliBad = spawnSync(process.execPath, [CLI_PATH, 'content-validate', '--workspace', ws], { encoding: 'utf8' })
  assert.equal(cliBad.status, 1)
  assert.match(cliBad.stdout, /内容校验：未通过/)
})

test('context export writes compact project map and stays optional', async () => {
  const ws = tempDir()
  initDemo(ws)
  scaffoldUnityProject(ws, { template: 'grid' })
  createTask(ws, { title: '实现数据驱动关卡内容', area: 'content', priority: 'P0', acceptance: '校验通过并跑通 EditMode' })

  const snapshotOnly = exportProjectContext(ws, { write: false })
  assert.equal(snapshotOnly.written, false)
  assert.equal(snapshotOnly.paths, null)
  assert.ok(!fs.existsSync(path.join(ws, '.game-harness', 'context')))
  assert.match(snapshotOnly.markdown, /# Game Harness 项目上下文/)
  assert.match(snapshotOnly.markdown, /实现数据驱动关卡内容/)

  const exported = exportProjectContext(ws)
  assert.equal(exported.written, true)
  assert.ok(fs.existsSync(path.join(ws, '.game-harness', 'context', CONTEXT_JSON_FILE)))
  assert.ok(fs.existsSync(path.join(ws, '.game-harness', 'context', CONTEXT_MD_FILE)))
  const saved = JSON.parse(fs.readFileSync(exported.paths.json, 'utf8'))
  assert.equal(saved.schemaVersion, 1)
  assert.equal(saved.project.mode, 'guided')
  assert.equal(saved.unity.available, true)
  assert.equal(saved.unity.counts.assemblies >= 3, true)
  assert.equal(saved.unity.diagnostics.summary.errors, 0)
  assert.equal(saved.content.exists, true)
  assert.equal(saved.content.valid, true)
  assert.equal(saved.content.summary.id, 'gridrun-default')
  assert.equal(saved.tasks.open.length, 1)
  assert.equal(saved.tasks.open[0].title, '实现数据驱动关卡内容')
  assert.ok(Array.isArray(saved.suggestions) && saved.suggestions.length > 0)
  const markdown = fs.readFileSync(exported.paths.markdown, 'utf8')
  assert.match(markdown, /Unity 工程/)
  assert.match(markdown, /grid-content\.json/)
  assert.match(markdown, /校验：通过/)

  const toolText = await callTool('game_context_export', { workspace: ws, max_items: 5 }, { defaultWorkspace: ws })
  assert.match(toolText, /已导出项目上下文/)
  assert.match(toolText, /project-context\.md/)
  assert.match(toolText, /不限制强 AI/)
  const stdoutText = await callTool('game_context_export', { workspace: ws, write: false }, { defaultWorkspace: ws })
  assert.match(stdoutText, /^# Game Harness 项目上下文/)
  const cli = spawnSync(process.execPath, [CLI_PATH, 'context-export', '--workspace', ws, '--max-items', '3'], { encoding: 'utf8' })
  assert.equal(cli.status, 0, cli.stderr)
  assert.match(cli.stdout, /已导出项目上下文/)

  const quick = buildProjectContext(ws, { max_items: 1 })
  assert.ok(quick.tasks.open.length <= 1)
  assert.ok(quick.unity.scenes.length <= 1)
  assert.ok(quick.unity.prefabs.length <= 1)
})

function writeFakeSculta(dir, filename = 'fake-sculta.js', options = {}) {
  const file = path.join(dir, filename)
  const source = `#!/usr/bin/env node
const fs = require('node:fs')
const path = require('node:path')
const argv = process.argv.slice(2)
if (process.env.FAKE_SCULTA_LOG) {
  fs.writeFileSync(process.env.FAKE_SCULTA_LOG, JSON.stringify(argv))
}
if (argv.includes('--version')) {
  console.log('${options.version || 'sculta 0.4.7'}')
  process.exit(0)
}
if (argv[0] === '-y') argv.splice(0, 2)
if (argv[0] !== 'eval') {
  console.error('unexpected fake sculta args: ' + JSON.stringify(argv))
  process.exit(2)
}
const outs = []
let render = null
let script = null
for (let i = 1; i < argv.length; i += 1) {
  if (argv[i] === '--out') { outs.push(argv[i + 1]); i += 1 }
  else if (argv[i] === '--render') { render = argv[i + 1]; i += 1 }
  else if (argv[i] === '--strict' || argv[i] === '--no-strict' || argv[i] === '--json') { /* flag */ }
  else if (!argv[i].startsWith('--')) script = argv[i]
}
if (!script || !fs.existsSync(script)) {
  console.log(JSON.stringify({ ok: false, error: 'script not found' }))
  process.exit(1)
}
const text = fs.readFileSync(script, 'utf8')
if (text.includes('FAIL')) {
  console.log(JSON.stringify({ ok: false, error: 'simulated sculta failure' }))
  process.exit(1)
}
const obj = 'v 0 0 0\\nv 1 0 0\\nv 0 1 0\\nf 1 2 3\\n'
for (const out of outs) {
  if (out.toLowerCase().endsWith('.obj')) fs.writeFileSync(out, obj)
  else if (out.toLowerCase().endsWith('.glb')) fs.writeFileSync(out, Buffer.from('glTF-fake'))
}
if (render) fs.writeFileSync(render, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl8Z7sAAAAASUVORK5CYII=', 'base64'))
console.log(JSON.stringify({
  ok: true,
  elapsed_ms: 12.3,
  parts: { crate: {
    verts: 24, edges: 48, faces: 26, tris: 44, watertight: true,
    non_manifold_edges: 0, boundary_edges: 0, components: 1, volume: 0.781,
    bbox_min: [-0.5, -0.5, 0], bbox_max: [0.5, 0.5, 0.8], size: [1, 1, 0.8]
  } },
  warnings: []
}))
`
  fs.writeFileSync(file, source, 'utf8')
  return file
}

test('flagship first-slice ledger is populated with evidence jobs and leaves unmet G3/G5 pending', () => {
  const root = path.resolve(path.dirname(CLI_PATH), '..')
  const slice = path.join(root, 'examples', 'first-slice')
  const project = JSON.parse(fs.readFileSync(path.join(slice, '.game-harness', 'project.json'), 'utf8'))
  const tasks = JSON.parse(fs.readFileSync(path.join(slice, '.game-harness', 'tasks.json'), 'utf8'))
  assert.equal(project.mode_policy, 'user_only')
  const gateStatus = Object.fromEntries(project.gates.map(g => [g.id, g.status]))
  assert.deepEqual(gateStatus, { G0: 'passed', G1: 'passed', G2: 'passed', G3: 'pending', G4: 'passed', G5: 'pending' })
  for (const id of ['G0', 'G1', 'G2', 'G4']) {
    const gate = project.gates.find(g => g.id === id)
    assert.ok(gate.evidence.length >= 1)
    const item = gate.evidence.at(-1)
    const evidenceText = item.text || item.verified?.text || ''
    assert.match(evidenceText, /job-[a-z0-9]+-[a-z0-9]+/)
    assert.equal(item.verified.text, item.text || item.note)
  }
  assert.equal(tasks.tasks.length, 3)
  for (const task of tasks.tasks) {
    assert.equal(task.status, 'done', `${task.id} should be done`)
    assert.ok(task.evidence.length >= 1, `${task.id} should have evidence`)
    const item = task.evidence.at(-1)
    assert.match(item.text, /job-[a-z0-9]+-[a-z0-9]+/)
    assert.equal(item.verified.text, item.text)
  }
  const gdd = fs.readFileSync(path.join(slice, 'docs', 'design', 'GDD.md'), 'utf8')
  const upgradeRows = gdd.match(/^\| \d+ \| [a-z-]+ \| [^|]+ \| [^|]+ \| (?:已实现|规划（未实现）) \|$/gm) || []
  assert.equal(upgradeRows.length, 20)
  assert.equal((gdd.match(/\| 已实现 \|$/gm) || []).length, 6)
  assert.equal((gdd.match(/\| 规划（未实现） \|$/gm) || []).length, 14)
  const decisions = fs.readFileSync(path.join(slice, 'docs', 'design', 'DECISIONS.md'), 'utf8')
  assert.match(decisions, /2026-12-23 — 旗舰示例账本只记录真实签名证据/)
  const playtests = fs.readFileSync(path.join(slice, 'docs', 'qa', 'PLAYTESTS.md'), 'utf8')
  assert.equal((playtests.match(/^## \d{4}-\d{2}-\d{2} · fun/gm) || []).length, 2, 'G3 stays pending until 5 real playtests exist')
})

test('template bridges, build scripts, content runtime and package version stay in sync', () => {
  const root = path.resolve(path.dirname(CLI_PATH), '..')
  const all = fs.readdirSync(root, { recursive: true })
    .map(entry => String(entry).replace(/\\/g, '/'))
    .filter(entry => !entry.startsWith('node_modules/') && !entry.startsWith('.git/'))
  const bridges = all.filter(entry => entry.endsWith('/HarnessBridge.cs'))
  assert.ok(bridges.length >= 11, `expected templates and probes bridges, got ${bridges.length}`)
  const referenceBridge = fs.readFileSync(path.join(root, bridges[0]), 'utf8')
  assert.match(referenceBridge, new RegExp(`public const string BridgeVersion = "${MIN_BRIDGE_VERSION.replace(/\./g, '\\.')}";`))
  assert.match(referenceBridge, /primitive and mesh_path are mutually exclusive/)
  for (const rel of bridges) {
    assert.equal(fs.readFileSync(path.join(root, rel), 'utf8'), referenceBridge, `bridge out of sync: ${rel}`)
    const asmdef = fs.readFileSync(path.join(root, rel.replace(/HarnessBridge\.cs$/, 'GameHarness.Bridge.Editor.asmdef')), 'utf8')
    assert.match(asmdef, /GAME_HARNESS_UGUI/, `bridge asmdef missing UGUI versionDefine: ${rel}`)
    assert.match(asmdef, /com\.unity\.ugui/, `bridge asmdef missing UGUI package: ${rel}`)
  }
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
  assert.equal(pkg.version, MIN_BRIDGE_VERSION, 'package version must match MIN_BRIDGE_VERSION')

  const buildScripts = all.filter(entry => entry.endsWith('/BuildGame.cs'))
  assert.ok(buildScripts.length >= 8, `expected BuildGame.cs copies, got ${buildScripts.length}`)
  const referenceBuild = fs.readFileSync(path.join(root, buildScripts[0]), 'utf8')
  assert.match(referenceBuild, /No enabled scenes/)
  assert.doesNotMatch(referenceBuild, /EnsurePlaceholderScene/)
  for (const rel of buildScripts) {
    assert.equal(fs.readFileSync(path.join(root, rel), 'utf8'), referenceBuild, `BuildGame.cs out of sync: ${rel}`)
  }

  const paired = [
    ['templates/unity-slice/Assets/Game/Presentation/GridGameApp.cs', 'examples/first-slice/UnityProject/Assets/Game/Presentation/GridGameApp.cs'],
    ['templates/unity-slice/Assets/Game/Tests/EditMode/GridContentTests.cs', 'examples/first-slice/UnityProject/Assets/Game/Tests/EditMode/GridContentTests.cs'],
    ['templates/survivor-slice/Assets/Game/Presentation/SurvivorGameApp.cs', 'examples/survivor-slice/UnityProject/Assets/Game/Presentation/SurvivorGameApp.cs'],
    ['templates/survivor-slice/Assets/Game/Presentation/SurvivorBootstrap.cs', 'examples/survivor-slice/UnityProject/Assets/Game/Presentation/SurvivorBootstrap.cs'],
    ['templates/survivor-slice/Assets/Game/Runtime/SurvivorRun.cs', 'examples/survivor-slice/UnityProject/Assets/Game/Runtime/SurvivorRun.cs'],
    ['templates/survivor-slice/Assets/Game/Runtime/SurvivorContent.cs', 'examples/survivor-slice/UnityProject/Assets/Game/Runtime/SurvivorContent.cs'],
    ['templates/survivor-slice/Assets/Game/Tests/EditMode/SurvivorRunTests.cs', 'examples/survivor-slice/UnityProject/Assets/Game/Tests/EditMode/SurvivorRunTests.cs'],
    ['templates/survivor-slice/Assets/Game/Tests/EditMode/SurvivorContentTests.cs', 'examples/survivor-slice/UnityProject/Assets/Game/Tests/EditMode/SurvivorContentTests.cs'],
    ['templates/rollball-3d/Assets/RollBall/Tests/PlayMode/RollBall.Tests.PlayMode.asmdef', 'examples/probes/playmode-tests/UnityProject/Assets/RollBall/Tests/PlayMode/RollBall.Tests.PlayMode.asmdef'],
    ['templates/rollball-3d/Assets/RollBall/Tests/PlayMode/RollBallPlayModeTests.cs', 'examples/probes/playmode-tests/UnityProject/Assets/RollBall/Tests/PlayMode/RollBallPlayModeTests.cs'],
  ]
  for (const [a, b] of paired) {
    assert.equal(fs.readFileSync(path.join(root, a), 'utf8'), fs.readFileSync(path.join(root, b), 'utf8'), `copy out of sync: ${b}`)
  }
  const contentRuntime = fs.readFileSync(path.join(root, 'templates/unity-slice/Assets/Game/Presentation/GridGameApp.cs'), 'utf8')
  assert.match(contentRuntime, /grid-content-loaded/)
  assert.match(contentRuntime, /grid-content-fallback/)
  const survivorRuntime = fs.readFileSync(path.join(root, 'templates/survivor-slice/Assets/Game/Presentation/SurvivorGameApp.cs'), 'utf8')
  assert.match(survivorRuntime, /survivor-content-loaded/)
  assert.match(survivorRuntime, /survivor-smoke-ok/)
})

test('Sculta optional detection, pinned npx fallback and license boundary', async () => {
  const dir = tempDir()
  const fake = writeFakeSculta(dir)
  const direct = detectSculta({ sculta_bin: fake, env: {} })
  assert.equal(direct.available, true)
  assert.equal(direct.runner, 'binary')
  assert.equal(direct.label, 'node fake-sculta.js')
  assert.equal(direct.source, fake)

  const missing = detectSculta({ sculta_bin: path.join(dir, 'nope.exe'), env: {} })
  assert.equal(missing.available, false)
  assert.match(missing.error, /不存在/)

  const fakeNpx = path.join(dir, 'fake-npx-cli.js')
  fs.writeFileSync(fakeNpx, `#!/usr/bin/env node\nconst { spawnSync } = require('node:child_process')\nconst args = process.argv.slice(2)\nconsole.log(JSON.stringify(args))\n`, 'utf8')
  const npxDetection = detectSculta({ env: { ...process.env, GAME_HARNESS_NPX_CLI: fakeNpx } })
  assert.equal(npxDetection.available, true)
  assert.equal(npxDetection.runner, 'npx')
  assert.equal(npxDetection.source, SCULTA_NPM_PACKAGE)
  assert.ok(npxDetection.baseArgs.includes(SCULTA_NPM_PACKAGE))
  assert.equal(npxDetection.baseArgs.includes('-y'), true)

  const status = await getScultaStatus({ workspace: dir, sculta_bin: fake, check_version: true })
  assert.equal(status.available, true)
  assert.equal(status.version, 'sculta 0.4.7')
  assert.equal(status.version_error, '')
  const statusText = formatScultaStatus(status)
  assert.match(statusText, /状态：可用/)
  assert.match(statusText, /适配版本：0\.4\.7/)
  assert.match(statusText, /GPL-3\.0-or-later/)
  assert.match(statusText, /不捆绑/)

  const wrongVersion = writeFakeSculta(dir, 'old-sculta.js', { version: 'sculta 0.4.6' })
  const rejected = detectSculta({ sculta_bin: wrongVersion, env: {} })
  assert.equal(rejected.available, false)
  assert.equal(rejected.runner, null)
  assert.match(rejected.error, /只支持固定版本 0\.4\.7/)
  assert.match(rejected.error, /0\.4\.6/)
  const rejectedStatus = await getScultaStatus({ workspace: dir, sculta_bin: wrongVersion, check_version: true })
  assert.equal(rejectedStatus.available, false)
  assert.match(formatScultaStatus(rejectedStatus), /当前不可用/)

  const pkg = JSON.parse(fs.readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'package.json'), 'utf8'))
  assert.equal(pkg.dependencies?.sculta ?? pkg.optionalDependencies?.['sculta-3d'] ?? null, null)
  assert.equal(pkg.license, 'MIT')

  const toolStatus = await callTool('game_sculta_status', { workspace: dir, sculta_bin: fake }, { defaultWorkspace: dir })
  assert.match(toolStatus, /Sculta 可选建模工具状态/)
  assert.match(toolStatus, /原生二进制/)
})

test('Sculta generation writes source/OBJ/preview/report and copies OBJ into Unity project', async () => {
  const ws = tempDir()
  initDemo(ws)
  const scaffold = scaffoldUnityProject(ws)
  const binDir = tempDir()
  const fake = writeFakeSculta(binDir)

  const text = await callTool('game_sculta_generate', {
    workspace: ws,
    name: 'Crate',
    script: 'crate = box(1.0, 1.0, 0.8) | align(z, min, 0)',
    sculta_bin: fake,
  }, { defaultWorkspace: ws })
  assert.match(text, /Sculta 生成完成：Crate/)
  assert.match(text, /水密 是/)
  assert.match(text, /rotation.*-90/)
  assert.match(text, /GPL-3\.0-or-later/)

  const sourceDir = path.join(ws, 'SourceArt', 'Sculta')
  const scriptFile = path.join(sourceDir, 'Crate.sculta')
  const objFile = path.join(sourceDir, 'Crate.obj')
  const pngFile = path.join(sourceDir, 'Crate.png')
  const reportFile = path.join(sourceDir, 'Crate.sculta-report.json')
  const unityObj = path.join(scaffold.unityProject, 'Assets', 'Art', 'Sculta', 'Crate.obj')
  for (const file of [scriptFile, objFile, pngFile, reportFile, unityObj]) {
    assert.ok(fs.existsSync(file), `missing ${file}`)
  }
  assert.match(fs.readFileSync(scriptFile, 'utf8'), /align\(z, min, 0\)/)
  assert.match(fs.readFileSync(objFile, 'utf8'), /^v 0 0 0/m)
  assert.equal(fs.readFileSync(objFile).length, fs.readFileSync(unityObj).length)
  const report = JSON.parse(fs.readFileSync(reportFile, 'utf8'))
  assert.equal(report.license, 'GPL-3.0-or-later')
  assert.equal(report.runner.kind, 'binary')
  assert.equal(report.outputs.unity_obj, 'UnityProject/Assets/Art/Sculta/Crate.obj')
  assert.equal(report.summary.watertight, true)
  assert.equal(report.summary.tris, 44)
  assert.ok(!fs.readdirSync(sourceDir).some(name => name.startsWith('.tmp-')))

  const inspected = inspectArtAssets({ workspace: ws })
  assert.equal(inspected.counts.models, 1)
  assert.equal(inspected.models[0].path, 'Assets/Art/Sculta/Crate.obj')
  assert.ok(inspected.pipeline.some(line => /Sculta/.test(line)))

  const scriptPath = path.join(ws, 'custom-src', 'Barrel.sculta')
  fs.mkdirSync(path.dirname(scriptPath), { recursive: true })
  fs.writeFileSync(scriptPath, 'barrel = box(0.8, 0.8, 1.0)\n', 'utf8')
  const fromFile = await callTool('game_sculta_generate', {
    workspace: ws,
    name: 'Barrel',
    script_path: scriptPath,
    sculta_bin: fake,
    include_glb: true,
    import_to_unity: false,
  }, { defaultWorkspace: ws })
  assert.match(fromFile, /GLB：/)
  assert.match(fromFile, /未复制到 Unity 工程/)
  assert.ok(fs.existsSync(path.join(sourceDir, 'Barrel.glb')))
  assert.ok(!fs.existsSync(path.join(scaffold.unityProject, 'Assets', 'Art', 'Sculta', 'Barrel.obj')))

  await assert.rejects(
    () => callTool('game_sculta_generate', { workspace: ws, name: '../Bad', script: 'x = box()', sculta_bin: fake }, { defaultWorkspace: ws }),
    err => err.code === 'INVALID_INPUT',
  )

  // script_path must stay inside workspace and use .sculta suffix.
  const outsideScript = path.join(tempDir(), 'outside.sculta')
  fs.writeFileSync(outsideScript, 'x = box()\n', 'utf8')
  await assert.rejects(
    () => callTool('game_sculta_generate', { workspace: ws, name: 'Outside', script_path: outsideScript, sculta_bin: fake }, { defaultWorkspace: ws }),
    err => err.code === 'INVALID_INPUT' && /workspace 内/.test(err.message),
  )
  const txtScript = path.join(ws, 'custom-src', 'notes.txt')
  fs.writeFileSync(txtScript, 'x = box()\n', 'utf8')
  await assert.rejects(
    () => callTool('game_sculta_generate', { workspace: ws, name: 'WrongExt', script_path: txtScript, sculta_bin: fake }, { defaultWorkspace: ws }),
    err => err.code === 'INVALID_INPUT' && /\.sculta/.test(err.message),
  )

  // Same-name regeneration refuses to clobber without overwrite, and backs up with overwrite.
  const oldObj = fs.readFileSync(objFile, 'utf8')
  await assert.rejects(
    () => callTool('game_sculta_generate', { workspace: ws, name: 'Crate', script: 'crate = box(2, 2, 2)', sculta_bin: fake }, { defaultWorkspace: ws }),
    err => err.code === 'SCULTA_TARGET_EXISTS' && /overwrite: true/.test(err.message),
  )
  assert.equal(fs.readFileSync(objFile, 'utf8'), oldObj)
  const overwritten = await callTool('game_sculta_generate', {
    workspace: ws,
    name: 'Crate',
    script: 'crate = box(1.2, 1.2, 0.8)',
    sculta_bin: fake,
    overwrite: true,
  }, { defaultWorkspace: ws })
  assert.match(overwritten, /Sculta 生成完成：Crate/)
  assert.match(overwritten, /覆盖前已备份/)
  const sourceFilesAfter = fs.readdirSync(sourceDir)
  const crateBackups = sourceFilesAfter.filter(name => name.startsWith('Crate.') && name.includes('.bak-'))
  assert.ok(crateBackups.length >= 4, `expected backups for Crate outputs, got ${crateBackups.length}`)
  const unityObjBackups = fs.readdirSync(path.dirname(unityObj)).filter(name => name.startsWith('Crate.obj.bak-'))
  assert.ok(unityObjBackups.length >= 1)
  const backupObj = crateBackups.find(name => name.startsWith('Crate.obj.bak-'))
  assert.equal(fs.readFileSync(path.join(sourceDir, backupObj), 'utf8'), oldObj)
  const oldReport = JSON.parse(fs.readFileSync(crateBackups.find(name => name.startsWith('Crate.sculta-report.json.bak-')) ? path.join(sourceDir, crateBackups.find(n => n.startsWith('Crate.sculta-report.json.bak-'))) : reportFile, 'utf8'))
  assert.equal(oldReport.summary.tris, 44)
  const newReport = JSON.parse(fs.readFileSync(reportFile, 'utf8'))
  assert.ok(Array.isArray(newReport.backups) && newReport.backups.length >= 4)
  assert.match(fs.readFileSync(scriptFile, 'utf8'), /box\(1\.2, 1\.2, 0\.8\)/)

  await assert.rejects(
    () => callTool('game_sculta_generate', { workspace: ws, name: 'Both', script: 'x = box()', script_path: scriptPath, sculta_bin: fake }, { defaultWorkspace: ws }),
    err => err.code === 'INVALID_INPUT',
  )
  await assert.rejects(
    () => callTool('game_sculta_generate', { workspace: ws, name: 'Broken', script: 'FAIL', sculta_bin: fake }, { defaultWorkspace: ws }),
    err => err.code === 'SCULTA_FAILED' && /simulated sculta failure/.test(err.message),
  )
  assert.ok(!fs.existsSync(path.join(sourceDir, 'Broken.obj')))
  assert.ok(!fs.readdirSync(sourceDir).some(name => name.startsWith('.tmp-')))

  const cli = spawnSync(process.execPath, [CLI_PATH, 'sculta', 'CliCrate', '--script-file', scriptPath, '--workspace', ws, '--sculta-bin', fake], { encoding: 'utf8' })
  assert.equal(cli.status, 0, cli.stderr)
  assert.match(cli.stdout, /Sculta 生成完成：CliCrate/)
  assert.ok(fs.existsSync(path.join(scaffold.unityProject, 'Assets', 'Art', 'Sculta', 'CliCrate.obj')))
  const cliStatus = spawnSync(process.execPath, [CLI_PATH, 'sculta', 'status', '--workspace', ws, '--sculta-bin', fake], { encoding: 'utf8' })
  assert.equal(cliStatus.status, 0, cliStatus.stderr)
  assert.match(cliStatus.stdout, /Sculta 可选建模工具状态/)
})

test('Sculta npx fallback invokes pinned package as a separate process', async () => {
  const ws = tempDir()
  initDemo(ws)
  scaffoldUnityProject(ws)
  const dir = tempDir()
  const log = path.join(dir, 'npx-args.json')
  const fakeNpx = path.join(dir, 'fake-npx-cli.js')
  const fakeSculta = writeFakeSculta(dir)
  const npxSource = `#!/usr/bin/env node
const fs = require('node:fs')
const { spawnSync } = require('node:child_process')
const args = process.argv.slice(2)
fs.writeFileSync(${JSON.stringify(log)}, JSON.stringify(args))
if (args.includes('--version')) { console.log('sculta 0.4.7 (npx)'); process.exit(0) }
const result = spawnSync(process.execPath, [${JSON.stringify(fakeSculta)}, ...args], { encoding: 'utf8' })
if (result.stdout) process.stdout.write(result.stdout)
if (result.stderr) process.stderr.write(result.stderr)
process.exit(result.status ?? 1)
`
  fs.writeFileSync(fakeNpx, npxSource, 'utf8')
  const env = { ...process.env, GAME_HARNESS_NPX_CLI: fakeNpx }
  const result = await generateWithSculta({
    workspace: ws,
    name: 'NpxCrate',
    script: 'crate = box(1, 1, 1)',
    env,
  })
  assert.equal(result.runner.kind, 'npx')
  assert.equal(result.runner.package, SCULTA_NPM_PACKAGE)
  const args = JSON.parse(fs.readFileSync(log, 'utf8'))
  assert.deepEqual(args.slice(0, 2), ['-y', SCULTA_NPM_PACKAGE])
  assert.equal(args[2], 'eval')
  assert.ok(args.includes('--strict'))
  assert.ok(args.includes('--json'))
  assert.match(formatScultaResult(result), /npx sculta-3d@0\.4\.7/)
  assert.ok(fs.existsSync(path.join(ws, 'SourceArt', 'Sculta', 'NpxCrate.obj')))
})

test('Sculta built-in prop recipes are listed, validated and passed through generation and CLI', async () => {
  const ws = tempDir()
  initDemo(ws)
  const scaffold = scaffoldUnityProject(ws)
  const binDir = tempDir()
  const fake = writeFakeSculta(binDir)

  const recipes = listScultaRecipes()
  assert.deepEqual(
    recipes.map(recipe => recipe.name).sort(),
    ['barrel', 'barrier', 'crate', 'door', 'gear', 'pipe', 'platform', 'wall_module'],
  )
  for (const recipe of recipes) {
    assert.match(recipe.file, /^[a-z0-9_]+\.sculta$/)
    assert.ok(fs.existsSync(recipe.path), `missing template ${recipe.path}`)
    assert.equal(recipe.expected?.watertight, true, `${recipe.name} must declare watertight expected result`)
    assert.equal(recipe.expected?.size?.length, 3, `${recipe.name} must declare expected size`)
    assert.ok(recipe.expected.tris > 0, `${recipe.name} must declare expected tris`)
    assert.equal(recipe.unity?.rotation?.[0], -90, `${recipe.name} must rotate X=-90 for Unity`)
    const content = fs.readFileSync(recipe.path, 'utf8')
    assert.match(content, /align\(z, min, 0\)/, `${recipe.name} must align its base to z=0`)
    assert.match(content, /\w+\s*=/, `${recipe.name} must assign a model part`)
  }
  const recipeListText = formatScultaRecipes()
  assert.match(recipeListText, /Sculta 内置硬表面道具配方（8 个）/)
  assert.match(recipeListText, /crate（封闭木箱）/)
  assert.match(recipeListText, /gear（12 齿齿轮）/)
  assert.equal(getScultaRecipe('crate').file, 'crate.sculta')
  assert.throws(() => getScultaRecipe('missing'), err => err.code === 'INVALID_INPUT' && /未知的内置 Sculta 配方/.test(err.message))
  assert.throws(() => getScultaRecipe('../crate'), err => err.code === 'INVALID_INPUT')

  const log = path.join(binDir, 'recipe-args.json')
  const result = await generateWithSculta({
    workspace: ws,
    recipe: 'crate',
    sculta_bin: fake,
    env: { ...process.env, FAKE_SCULTA_LOG: log },
  })
  assert.equal(result.name, 'crate')
  assert.equal(result.recipe, 'crate')
  assert.equal(result.recipe_label, '封闭木箱')
  assert.equal(result.recipe_file, 'crate.sculta')
  assert.equal(result.script_origin, 'recipe')
  assert.match(fs.readFileSync(result.script_path, 'utf8'), /inset\(sides, 0\.08, -0\.035\)/)
  const report = JSON.parse(fs.readFileSync(result.report_path, 'utf8'))
  assert.deepEqual(report.recipe, {
    name: 'crate',
    label: '封闭木箱',
    file: 'templates/sculta-props/crate.sculta',
    license: 'MIT',
  })
  assert.match(formatScultaResult(result), /配方：封闭木箱（crate）/)
  assert.match(formatScultaResult(result), /模板脚本（MIT 许可/)
  const args = JSON.parse(fs.readFileSync(log, 'utf8'))
  assert.ok(args.includes('crate.sculta'))

  const sourceDir = path.join(ws, 'SourceArt', 'Sculta')
  const viaTool = await callTool('game_sculta_generate', {
    workspace: ws, name: 'CrateRecipe', recipe: 'crate', sculta_bin: fake,
  }, { defaultWorkspace: ws })
  assert.match(viaTool, /Sculta 生成完成：CrateRecipe/)
  assert.match(viaTool, /配方：封闭木箱（crate）/)
  assert.ok(fs.existsSync(path.join(sourceDir, 'CrateRecipe.obj')))
  assert.ok(fs.existsSync(path.join(scaffold.unityProject, 'Assets', 'Art', 'Sculta', 'CrateRecipe.obj')))

  await assert.rejects(
    () => callTool('game_sculta_generate', { workspace: ws, recipe: 'crate', script: 'x = box()', sculta_bin: fake }, { defaultWorkspace: ws }),
    err => err.code === 'INVALID_INPUT' && /三选一/.test(err.message),
  )
  await assert.rejects(
    () => callTool('game_sculta_generate', { workspace: ws, recipe: 'nope', sculta_bin: fake }, { defaultWorkspace: ws }),
    err => err.code === 'INVALID_INPUT' && /可用配方/.test(err.message),
  )
  await assert.rejects(
    () => callTool('game_sculta_generate', { workspace: ws, script: 'x = box()', sculta_bin: fake }, { defaultWorkspace: ws }),
    err => err.code === 'INVALID_INPUT' && /name/.test(err.message),
  )
  await assert.rejects(
    () => callTool('game_sculta_generate', { workspace: ws, sculta_bin: fake }, { defaultWorkspace: ws }),
    err => err.code === 'INVALID_INPUT',
  )

  const cliRecipes = spawnSync(process.execPath, [CLI_PATH, 'sculta', 'recipes', '--workspace', ws], { encoding: 'utf8' })
  assert.equal(cliRecipes.status, 0, cliRecipes.stderr)
  assert.match(cliRecipes.stdout, /crate（封闭木箱）/)
  assert.match(cliRecipes.stdout, /barrier（路障）/)
  const cliRecipe = spawnSync(process.execPath, [CLI_PATH, 'sculta', 'CliGear', '--recipe', 'gear', '--workspace', ws, '--sculta-bin', fake], { encoding: 'utf8' })
  assert.equal(cliRecipe.status, 0, cliRecipe.stderr)
  assert.match(cliRecipe.stdout, /Sculta 生成完成：CliGear/)
  assert.match(cliRecipe.stdout, /配方：12 齿齿轮（gear）/)
  assert.ok(fs.existsSync(path.join(sourceDir, 'CliGear.obj')))
  const cliDefaultName = spawnSync(process.execPath, [CLI_PATH, 'sculta', '--recipe', 'platform', '--workspace', ws, '--sculta-bin', fake, '--no-import'], { encoding: 'utf8' })
  assert.equal(cliDefaultName.status, 0, cliDefaultName.stderr)
  assert.match(cliDefaultName.stdout, /Sculta 生成完成：platform/)
  assert.ok(fs.existsSync(path.join(sourceDir, 'platform.obj')))
  const cliStatus = spawnSync(process.execPath, [CLI_PATH, 'sculta', 'status', '--workspace', ws, '--sculta-bin', fake], { encoding: 'utf8' })
  assert.equal(cliStatus.status, 0, cliStatus.stderr)
  assert.match(cliStatus.stdout, /内置道具配方：8 个/)
})

test('animation clip actions validate payloads, formatting, schema and bridge implementation', () => {
  const root = path.resolve(path.dirname(CLI_PATH), '..')
  const clipPath = 'Assets/Game/Animations/Door.anim'
  const scenePath = 'Assets/Game/Animations/Lab.unity'
  const prefabPath = 'Assets/Game/Animations/Actor.prefab'

  assert.deepEqual(ANIMATION_PROPERTY_TYPES, ['localPosition', 'localRotation', 'localScale'])
  assert.deepEqual(ANIMATION_INTERPOLATIONS, ['linear', 'constant', 'smooth'])

  const read = buildRequestPayload('get_animation_clip', { animation_clip_path: 'Assets\\Game\\Animations\\Door.anim' })
  assert.deepEqual(read, { action: 'get_animation_clip', animation_clip_path: clipPath })
  assert.throws(() => buildRequestPayload('get_animation_clip', {}), err => err.code === 'INVALID_INPUT' && /animation_clip_path/.test(err.message))
  assert.throws(() => buildRequestPayload('get_animation_clip', { animation_clip_path: 'Assets/Game/Animations/Door.controller' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('get_animation_clip', { animation_clip_path: 'Assets/Game/Animations/Door.anim.meta' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('get_animation_clip', { animation_clip_path: 'Assets/../Door.anim' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('get_animation_clip', { animation_clip_path: clipPath, loop: false }), err => err.code === 'INVALID_INPUT' && /不接受字段 loop/.test(err.message))

  const written = buildRequestPayload('set_animation_clip', {
    animation_clip_path: 'Assets\\Game\\Animations\\Door.anim',
    loop: false,
    frame_rate: 24,
    curves: [
      { property: 'localPosition', keys: [{ time: 0, value: [0, 0, 0] }, { time: 1, value: [0, 1, 0], interpolation: 'SMOOTH' }] },
      { path: ' Arm ', property: 'localRotation', keys: [{ time: 0, value: [0, 0, 0, 2], interpolation: 'constant' }, { time: 0.5, value: [0, 0.7071, 0, 0.7071] }] },
    ],
  })
  assert.equal(written.action, 'set_animation_clip')
  assert.equal(written.animation_clip_path, clipPath)
  assert.equal(written.loop, false)
  assert.equal(written.frame_rate, 24)
  assert.deepEqual(written.curves[0], {
    path: '',
    property: 'localPosition',
    keys: [{ time: 0, value: [0, 0, 0], interpolation: 'linear' }, { time: 1, value: [0, 1, 0], interpolation: 'smooth' }],
  })
  assert.equal(written.curves[1].path, 'Arm')
  assert.deepEqual(written.curves[1].keys[0], { time: 0, value: [0, 0, 0, 2], interpolation: 'constant' })
  assert.deepEqual(written.curves[1].keys[1], { time: 0.5, value: [0, 0.7071, 0, 0.7071], interpolation: 'linear' })

  const minimalWrite = buildRequestPayload('set_animation_clip', {
    animation_clip_path: clipPath,
    curves: [{ property: 'localScale', keys: [{ time: 0, value: [1, 1, 1] }] }],
  })
  assert.equal(minimalWrite.loop, true)
  assert.equal(minimalWrite.frame_rate, 30)
  assert.equal(minimalWrite.curves[0].path, '')

  const curve = (property = 'localPosition', extra = {}) => ({ property, keys: [{ time: 0, value: property === 'localRotation' ? [0, 0, 0, 1] : [0, 0, 0] }], ...extra })
  assert.throws(() => buildRequestPayload('set_animation_clip', { animation_clip_path: clipPath }), err => err.code === 'INVALID_INPUT' && /非空 curves/.test(err.message))
  assert.throws(() => buildRequestPayload('set_animation_clip', { animation_clip_path: clipPath, curves: [] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_animation_clip', { animation_clip_path: clipPath, curves: 'x' }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_animation_clip', { animation_clip_path: clipPath, curves: Array.from({ length: 25 }, (_, i) => curve('localPosition', { path: `C${i}` })) }), err => err.code === 'INVALID_INPUT' && /最多 24 组曲线/.test(err.message))
  assert.throws(() => buildRequestPayload('set_animation_clip', { animation_clip_path: clipPath, curves: [curve(), curve()] }), err => err.code === 'INVALID_INPUT' && /重复/.test(err.message))
  assert.throws(() => buildRequestPayload('set_animation_clip', { animation_clip_path: clipPath, curves: [curve('localPosition', { path: '/Body' })] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_animation_clip', { animation_clip_path: clipPath, curves: [curve('localPosition', { path: 'Body/' })] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_animation_clip', { animation_clip_path: clipPath, curves: [curve('localPosition', { path: 'Body//Arm' })] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_animation_clip', { animation_clip_path: clipPath, curves: [curve('localPosition', { path: '../Arm' })] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_animation_clip', { animation_clip_path: clipPath, curves: [curve('localPosition', { path: 3 })] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_animation_clip', { animation_clip_path: clipPath, curves: [curve('localEulerAngles')] }), err => err.code === 'INVALID_INPUT' && /localPosition/.test(err.message))
  assert.throws(() => buildRequestPayload('set_animation_clip', { animation_clip_path: clipPath, curves: [curve('localPosition', { tangents: [] })] }), err => err.code === 'INVALID_INPUT' && /不是动画曲线支持的字段/.test(err.message))
  assert.throws(() => buildRequestPayload('set_animation_clip', { animation_clip_path: clipPath, curves: [curve('localPosition', { keys: [] })] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_animation_clip', { animation_clip_path: clipPath, curves: [curve('localPosition', { keys: Array.from({ length: 257 }, (_, i) => ({ time: i, value: [0, 0, 0] })) })] }), err => err.code === 'INVALID_INPUT' && /最多 256 个关键帧/.test(err.message))
  assert.throws(() => buildRequestPayload('set_animation_clip', { animation_clip_path: clipPath, curves: [curve('localPosition', { keys: [null] })] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_animation_clip', { animation_clip_path: clipPath, curves: [curve('localPosition', { keys: [{ time: 0, value: [0, 0, 0], easing: 'x' }] })] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_animation_clip', { animation_clip_path: clipPath, curves: [curve('localPosition', { keys: [{ time: -1, value: [0, 0, 0] }] })] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_animation_clip', { animation_clip_path: clipPath, curves: [curve('localPosition', { keys: [{ time: 3601, value: [0, 0, 0] }] })] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_animation_clip', { animation_clip_path: clipPath, curves: [curve('localPosition', { keys: [{ time: '0', value: [0, 0, 0] }] })] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_animation_clip', { animation_clip_path: clipPath, curves: [curve('localPosition', { keys: [{ time: 0, value: [0, 0, 0] }, { time: 0, value: [1, 0, 0] }] })] }), err => err.code === 'INVALID_INPUT' && /严格递增/.test(err.message))
  assert.throws(() => buildRequestPayload('set_animation_clip', { animation_clip_path: clipPath, curves: [curve('localPosition', { keys: [{ time: 0, value: [0, 0] }] })] }), err => err.code === 'INVALID_INPUT' && /3 个有限数字/.test(err.message))
  assert.throws(() => buildRequestPayload('set_animation_clip', { animation_clip_path: clipPath, curves: [curve('localPosition', { keys: [{ time: 0, value: [0, 0, '1'] }] })] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_animation_clip', { animation_clip_path: clipPath, curves: [curve('localPosition', { keys: [{ time: 0, value: [0, 0, 1e7] }] })] }), err => err.code === 'INVALID_INPUT' && /1e6/.test(err.message))
  assert.throws(() => buildRequestPayload('set_animation_clip', { animation_clip_path: clipPath, curves: [curve('localRotation', { keys: [{ time: 0, value: [0, 0, 0, 0] }] })] }), err => err.code === 'INVALID_INPUT' && /零向量/.test(err.message))
  assert.throws(() => buildRequestPayload('set_animation_clip', { animation_clip_path: clipPath, curves: [curve('localRotation', { keys: [{ time: 0, value: [0, 0, 0] }] })] }), err => err.code === 'INVALID_INPUT' && /4 个有限数字/.test(err.message))
  assert.throws(() => buildRequestPayload('set_animation_clip', { animation_clip_path: clipPath, curves: [curve('localPosition', { keys: [{ time: 0, value: [0, 0, 0], interpolation: 'bezier' }] })] }), err => err.code === 'INVALID_INPUT' && /linear \/ constant \/ smooth/.test(err.message))
  assert.throws(() => buildRequestPayload('set_animation_clip', { animation_clip_path: clipPath, curves: [curve('localPosition', { keys: [{ time: 0, value: [0, 0, 0], interpolation: 1 }] })] }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => buildRequestPayload('set_animation_clip', { animation_clip_path: clipPath, loop: 'false', curves: [curve()] }), err => err.code === 'INVALID_INPUT' && /loop 必须是布尔值/.test(err.message))
  for (const badFrameRate of [0, 241, 1.5, '30']) {
    assert.throws(() => buildRequestPayload('set_animation_clip', { animation_clip_path: clipPath, frame_rate: badFrameRate, curves: [curve()] }), err => err.code === 'INVALID_INPUT' && /frame_rate/.test(err.message))
  }
  assert.throws(() => buildRequestPayload('set_animation_clip', {
    animation_clip_path: clipPath,
    curves: Array.from({ length: 17 }, (_, i) => curve('localPosition', { path: `T${i}`, keys: Array.from({ length: 241 }, (_, k) => ({ time: k, value: [0, 0, 0] })) })),
  }), err => err.code === 'INVALID_INPUT' && /关键帧总数最多 4096/.test(err.message))
  assert.throws(() => buildRequestPayload('set_animation_clip', {
    animation_clip_path: clipPath,
    curves: Array.from({ length: 17 }, (_, i) => curve('localRotation', { path: `J${i}` })),
  }), err => err.code === 'INVALID_INPUT' && /标量曲线最多 64/.test(err.message))

  const scenePreview = buildRequestPayload('capture_preview', {
    scene_path: scenePath,
    animation_clip_path: clipPath,
    animation_object_path: ' Actor/Arm ',
    animation_time: 1,
    width: 128,
    height: 128,
  })
  assert.equal(scenePreview.action, 'capture_preview')
  assert.equal(scenePreview.animation_clip_path, clipPath)
  assert.equal(scenePreview.animation_object_path, 'Actor/Arm')
  assert.equal(scenePreview.animation_time, 1)
  assert.equal(scenePreview.has_animation_time, true)

  const assetPreview = buildRequestPayload('capture_preview', { asset_path: prefabPath, animation_clip_path: clipPath, animation_time: 0, width: 128, height: 128 })
  assert.equal(assetPreview.asset_path, prefabPath)
  assert.equal(assetPreview.has_animation_time, true)
  assert.equal('animation_object_path' in assetPreview, false)
  const modelPreview = buildRequestPayload('capture_preview', { asset_path: 'Assets/Game/Models/Rig.fbx', animation_clip_path: clipPath, animation_object_path: 'Rig/Arm', animation_time: 0, width: 128, height: 128 })
  assert.equal(modelPreview.animation_object_path, 'Rig/Arm')

  assert.throws(() => buildRequestPayload('capture_preview', { scene_path: scenePath, animation_clip_path: clipPath, animation_time: 0 }), err => err.code === 'INVALID_INPUT' && /需要 animation_object_path/.test(err.message))
  assert.throws(() => buildRequestPayload('capture_preview', { scene_path: scenePath, animation_clip_path: clipPath, animation_object_path: '   ', animation_time: 0 }), err => err.code === 'INVALID_INPUT' && /animation_object_path/.test(err.message))
  assert.throws(() => buildRequestPayload('capture_preview', { scene_path: scenePath, animation_clip_path: clipPath, animation_object_path: 'Actor', animation_time: -1 }), err => err.code === 'INVALID_INPUT' && /animation_time/.test(err.message))
  assert.throws(() => buildRequestPayload('capture_preview', { scene_path: scenePath, animation_clip_path: clipPath, animation_object_path: 'Actor', animation_time: 3601 }), err => err.code === 'INVALID_INPUT' && /animation_time/.test(err.message))
  assert.throws(() => buildRequestPayload('capture_preview', { scene_path: scenePath, animation_clip_path: clipPath, animation_object_path: 'Actor', animation_time: '1' }), err => err.code === 'INVALID_INPUT' && /animation_time/.test(err.message))
  assert.throws(() => buildRequestPayload('capture_preview', { scene_path: scenePath, animation_clip_path: clipPath, animation_object_path: 'Actor' }), err => err.code === 'INVALID_INPUT' && /animation_time/.test(err.message))
  assert.throws(() => buildRequestPayload('capture_preview', { scene_path: scenePath, animation_object_path: 'Actor', animation_time: 0 }), err => err.code === 'INVALID_INPUT' && /animation_clip_path/.test(err.message))
  assert.throws(() => buildRequestPayload('capture_preview', { asset_path: 'Assets/Game/Materials/M.mat', animation_clip_path: clipPath, animation_time: 0 }), err => err.code === 'INVALID_INPUT' && /prefab\/model/.test(err.message))
  assert.throws(() => buildRequestPayload('capture_preview', { asset_path: prefabPath, animation_clip_path: clipPath, animation_object_path: 5, animation_time: 0 }), err => err.code === 'INVALID_INPUT' && /路径字符串/.test(err.message))
  assert.throws(() => buildRequestPayload('capture_preview', { asset_path: prefabPath, animation_clip_path: 'Assets/Game/Door.anim.meta', animation_time: 0 }), err => err.code === 'INVALID_INPUT' && /animation_clip_path/.test(err.message))

  const readFormatted = formatEditorResult({
    job: { id: 'job-test-anim-read', exit_code: 0 },
    response: {
      action: 'get_animation_clip',
      message: '已读取动画片段（10 条标量曲线，时长 1 秒，只读未保存）。',
      animation_clip_path: clipPath,
      animation_length: 1,
      animation_frame_rate: 30,
      animation_wrap_mode: 'Loop',
      animation_loop: true,
      animation_curve_count: 10,
      animation_curves: [
        {
          path: '',
          property: 'localPosition.y',
          unity_property: 'm_LocalPosition.y',
          property_type: 'Transform',
          type: 'float',
          key_count: 2,
          keys: [
            { time: 0, value: 0, in_tangent: 0, out_tangent: 1.5, in_weight: 0, out_weight: 0, interpolation: 'linear' },
            { time: 1, value: 1.5, in_tangent: 1.5, out_tangent: 0, in_weight: 0, out_weight: 0, interpolation: 'linear' },
          ],
        },
      ],
      saved: false,
    },
  })
  assert.match(readFormatted, /编辑器动作完成：get_animation_clip · job job-test-anim-read \(exit=0\)/)
  assert.match(readFormatted, /动画片段：Assets\/Game\/Animations\/Door\.anim/)
  assert.match(readFormatted, /时长：1 秒 · 采样率：30 fps · 循环：是 \(Loop\) · 曲线数：10/)
  assert.match(readFormatted, /- \(根对象\) localPosition\.y \(m_LocalPosition\.y\) · Transform\/float · 2 关键帧/)
  assert.match(readFormatted, /t=0 value=0 in=0 out=1\.5 interp=linear/)
  assert.match(readFormatted, /t=1 value=1\.5 in=1\.5 out=0 interp=linear/)

  const writeFormatted = formatEditorResult({
    job: { id: 'job-test-anim-write', exit_code: 0 },
    response: {
      action: 'set_animation_clip',
      message: '已替换动画片段（1 组曲线 / 3 条标量曲线 / 2 关键帧）并保存。',
      animation_clip_path: clipPath,
      animation_length: 1,
      animation_frame_rate: 30,
      animation_wrap_mode: 'Loop',
      animation_loop: true,
      animation_curve_count: 3,
      animation_curves: [],
      animation_clip_created: false,
      applied_curve_count: 1,
      animation_binding_count: 3,
      keyframe_count: 2,
      saved: true,
    },
  })
  assert.match(writeFormatted, /编辑器动作完成：set_animation_clip · job job-test-anim-write \(exit=0\)/)
  assert.match(writeFormatted, /写入：替换 · 1 组曲线 \/ 3 条标量曲线 \/ 2 关键帧 · 已保存动画片段/)

  const previewFormatted = formatEditorResult({
    job: { id: 'job-test-anim-preview', exit_code: 0 },
    response: {
      action: 'capture_preview',
      message: '已生成场景预览截图：scene / scene · 320×320（7173 字节）。',
      preview_kind: 'scene',
      preview_width: 320,
      preview_height: 320,
      preview_bytes: 7173,
      preview_path: '/tmp/preview.png',
      scene_path: scenePath,
      preview_animation_applied: true,
      preview_animation_clip_path: clipPath,
      preview_animation_object_path: 'Actor',
      preview_animation_time: 1,
      preview_animation_length: 1,
    },
  })
  assert.match(previewFormatted, /动画采样：Assets\/Game\/Animations\/Door\.anim → Actor @ 1 秒（片段长度 1 秒）/)
  const assetFormatted = formatEditorResult({
    job: { id: 'job-test-anim-asset-preview', exit_code: 0 },
    response: {
      action: 'capture_preview',
      message: '已生成资产预览截图：asset / prefab · 320×320（8095 字节）。',
      preview_kind: 'asset',
      preview_asset_type: 'prefab',
      preview_width: 320,
      preview_height: 320,
      preview_bytes: 8095,
      preview_path: '/tmp/actor.png',
      asset_path: prefabPath,
      preview_transparent: true,
      preview_animation_applied: true,
      preview_animation_clip_path: clipPath,
      preview_animation_object_path: '',
      preview_animation_time: 1,
      preview_animation_length: 1,
    },
  })
  assert.match(assetFormatted, /透明背景 RGBA/)
  assert.match(assetFormatted, /动画采样：Assets\/Game\/Animations\/Door\.anim → \(根对象\) @ 1 秒（片段长度 1 秒）/)

  const editorTool = tools.find(t => t.name === 'game_unity_editor')
  const schema = editorTool.parameters.properties
  for (const action of ['get_animation_clip', 'set_animation_clip']) assert.ok(schema.action.enum.includes(action), action)
  assert.match(editorTool.description, /get_animation_clip/)
  assert.match(editorTool.description, /set_animation_clip/)
  assert.match(editorTool.description, /SampleAnimation|采样/)
  assert.equal(schema.animation_clip_path.type, 'string')
  assert.equal(schema.animation_object_path.type, 'string')
  assert.equal(schema.animation_time.type, 'number')
  assert.equal(schema.animation_time.minimum, 0)
  assert.equal(schema.animation_time.maximum, 3600)
  assert.equal(schema.loop.type, 'boolean')
  assert.equal(schema.frame_rate.type, 'integer')
  assert.equal(schema.frame_rate.minimum, 1)
  assert.equal(schema.frame_rate.maximum, 240)
  assert.equal(schema.curves.type, 'array')
  assert.equal(schema.curves.minItems, 1)
  assert.equal(schema.curves.maxItems, 24)
  assert.deepEqual(schema.curves.items.required, ['property', 'keys'])
  assert.equal(schema.curves.items.additionalProperties, false)
  assert.deepEqual(schema.curves.items.properties.property.enum, ANIMATION_PROPERTY_TYPES)
  assert.equal(schema.curves.items.properties.keys.minItems, 1)
  assert.equal(schema.curves.items.properties.keys.maxItems, 256)
  assert.deepEqual(schema.curves.items.properties.keys.items.required, ['time', 'value'])
  assert.deepEqual(schema.curves.items.properties.keys.items.properties.interpolation.enum, ANIMATION_INTERPOLATIONS)
  for (const fragment of ['get_animation_clip', 'set_animation_clip', 'animation_object_path', '版本低于 0.7.23']) {
    assert.ok(skill.content.includes(fragment), `skill missing ${fragment}`)
  }

  const templatePath = path.join(root, 'templates', 'unity-slice', 'Assets', 'GameHarness', 'Editor', 'HarnessBridge.cs')
  const templateBridge = fs.readFileSync(templatePath, 'utf8')
  for (const fragment of [
    'GetAnimationClip(', 'SetAnimationClip(', 'FillAnimationClipResponse(', 'SampleTransformAnimation(', 'ApplyScenePreviewAnimation(',
    'AnimationPoseBackup', 'LoadPreviewAnimationClip(', 'ResolveAssetAnimationTarget(', 'FindRelativeTransform(', 'NormalizeAnimationBindingPath(',
    'MapAnimationPropertyName(', 'AnimationKeyInterpolation(', 'ClampForever', 'preview_animation_applied', 'has_animation_time',
    'animation_clip_created', 'request.curves', 'm_LocalRotation.', 'exceeds clip length', 'animation target object not found',
    'animation_object_path', 'animation_clip_path', 'BridgeVersion = "0.7.23"',
  ]) {
    assert.ok(templateBridge.includes(fragment), `unity-slice bridge is missing ${fragment}`)
  }

  const templateHash = createHash('sha256').update(templateBridge).digest('hex')
  const bridgePaths = [templatePath]
  for (const template of ['rollball-3d']) bridgePaths.push(path.join(root, 'templates', template, 'Assets', 'GameHarness', 'Editor', 'HarnessBridge.cs'))
  for (const entry of fs.readdirSync(path.join(root, 'examples', 'probes'), { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const probeBridge = path.join(root, 'examples', 'probes', entry.name, 'UnityProject', 'Assets', 'GameHarness', 'Editor', 'HarnessBridge.cs')
    if (fs.existsSync(probeBridge)) bridgePaths.push(probeBridge)
  }
  assert.equal(bridgePaths.length, 15, 'expected 2 template bridges + 13 probe bridges')
  for (const bridgePath of bridgePaths) {
    assert.ok(fs.existsSync(bridgePath), `${bridgePath} missing`)
    const hash = createHash('sha256').update(fs.readFileSync(bridgePath)).digest('hex')
    assert.equal(hash, templateHash, `${path.relative(root, bridgePath)} bridge is not synced to ${MIN_BRIDGE_VERSION}`)
  }

  const probeRoot = path.join(root, 'examples', 'probes', 'animation-clip')
  const probeTest = fs.readFileSync(path.join(probeRoot, 'UnityProject', 'Assets', 'AnimLab', 'Tests', 'Editor', 'AnimationClipTests.cs'), 'utf8')
  for (const fragment of ['LiftClipHasExpectedTransformCurves', 'ActorPrefabMatchesAnimationRig', 'm_LocalPosition.y', 'm_LocalRotation.y', 'Smooth two-key curve should ease through 1.2 at mid-time', 'Actor should contain root + Cube + Arm']) {
    assert.ok(probeTest.includes(fragment), `animation-clip probe test is missing ${fragment}`)
  }
  const animDir = path.join(probeRoot, 'UnityProject', 'Assets', 'AnimLab')
  for (const file of ['Lift.anim', 'Actor.prefab', 'Lab.unity', 'Accent.mat', 'Dark.mat']) {
    assert.ok(fs.existsSync(path.join(animDir, file)), `${file} missing`)
  }
  assert.equal(createHash('sha256').update(fs.readFileSync(path.join(animDir, 'Lift.anim'))).digest('hex').toUpperCase(), '8D5F1D0DF3ED42EBCFD5ADEB75DFAAD7E966BB499BFFA22325082E616853F511')
  for (const [file, bytes, colorType] of [
    ['Previews/scene-t0.png', 5084, 2],
    ['Previews/scene-t1.png', 6201, 2],
    ['Previews/actor-t0.png', 5410, 6],
    ['Previews/actor-t1.png', 8095, 6],
  ]) {
    const filePath = path.join(probeRoot, file)
    const buffer = fs.readFileSync(filePath)
    assert.equal(buffer.length, bytes, `${file} size changed`)
    assert.deepEqual(imageDimensions(filePath), { width: 320, height: 320, format: 'png' })
    assert.equal(buffer[25], colorType, `${file} PNG color type`)
  }
  assert.notDeepEqual(fs.readFileSync(path.join(probeRoot, 'Previews/scene-t0.png')), fs.readFileSync(path.join(probeRoot, 'Previews/scene-t1.png')))
  assert.notDeepEqual(fs.readFileSync(path.join(probeRoot, 'Previews/actor-t0.png')), fs.readFileSync(path.join(probeRoot, 'Previews/actor-t1.png')))

  const probeTasks = JSON.parse(fs.readFileSync(path.join(probeRoot, '.game-harness', 'tasks.json'), 'utf8'))
  assert.equal(probeTasks.tasks[0].id, 'T1')
  assert.equal(probeTasks.tasks[0].status, 'done')
  const latestEvidence = probeTasks.tasks[0].evidence.at(-1)
  const editModeCheck = latestEvidence.verified.checks.find(check => check.tests && check.tests.platform === 'EditMode')
  assert.ok(editModeCheck, 'EditMode check missing from animation-clip probe evidence')
  assert.equal(editModeCheck.tests.passed, 9)
  assert.equal(editModeCheck.tests.total, 9)
  const probeProject = JSON.parse(fs.readFileSync(path.join(probeRoot, '.game-harness', 'project.json'), 'utf8'))
  assert.equal(probeProject.gates.find(gate => gate.id === 'G0').status, 'passed')
  assert.equal(probeProject.gates.find(gate => gate.id === 'G1').status, 'pending')
})

test('capture_runtime_preview validates inputs, formats runtime snapshots and keeps runtime-preview probe in sync', () => {
  const root = path.resolve(path.dirname(CLI_PATH), '..')
  const ws = tempDir()
  const scenePath = 'Assets/Scenes/Main.unity'

  const defaults = buildRequestPayload('capture_runtime_preview', { scene_path: scenePath }, { workspace: ws })
  assert.equal(defaults.action, 'capture_runtime_preview')
  assert.equal(defaults.scene_path, scenePath)
  assert.equal(defaults.width, 960)
  assert.equal(defaults.height, 540)
  assert.equal(defaults.wait_frames, 30)
  assert.equal('camera_path' in defaults, false)
  assert.ok(defaults.output_path.startsWith(path.join(path.resolve(ws), '.game-harness', 'previews')))
  assert.match(path.basename(defaults.output_path), /^runtime-.*\.png$/)

  const explicit = buildRequestPayload('capture_runtime_preview', {
    scene_path: scenePath,
    output_path: 'Previews/run.png',
    width: 480,
    height: 270,
    wait_frames: 0,
    camera_path: ' Rig/Cam ',
    background_color: [0.1, 0.2, 0.3, 1],
  }, { workspace: ws })
  assert.equal(explicit.output_path, path.resolve(ws, 'Previews/run.png'))
  assert.equal(explicit.width, 480)
  assert.equal(explicit.height, 270)
  assert.equal(explicit.wait_frames, 0)
  assert.equal(explicit.camera_path, 'Rig/Cam')
  assert.deepEqual(explicit.background_color, [0.1, 0.2, 0.3, 1])
  const blankCamera = buildRequestPayload('capture_runtime_preview', { scene_path: scenePath, camera_path: '  ' }, { workspace: ws })
  assert.equal('camera_path' in blankCamera, false)

  for (const [args, pattern] of [
    [{}, /scene_path/],
    [{ scene_path: 'Assets/Scenes/Main.txt' }, /scene_path/],
    [{ scene_path: 'Assets/../Main.unity' }, /scene_path/],
    [{ scene_path: scenePath, asset_path: 'Assets/Scenes/Main.unity' }, /asset_path/],
    [{ scene_path: scenePath, object_path: 'Main Camera' }, /不接受 object_path/],
    [{ scene_path: scenePath, camera_position: [0, 2, -5] }, /camera_position/],
    [{ scene_path: scenePath, light_direction: [0, -1, 0] }, /light_direction/],
    [{ scene_path: scenePath, transparent_background: true }, /transparent_background/],
    [{ scene_path: scenePath, animation_clip_path: 'Assets/A.anim' }, /animation_clip_path/],
    [{ scene_path: scenePath, wait_frames: -1 }, /wait_frames/],
    [{ scene_path: scenePath, wait_frames: 601 }, /wait_frames/],
    [{ scene_path: scenePath, wait_frames: 1.5 }, /wait_frames/],
    [{ scene_path: scenePath, wait_frames: '30' }, /wait_frames/],
    [{ scene_path: scenePath, width: 63 }, /width/],
    [{ scene_path: scenePath, height: 2049 }, /height/],
    [{ scene_path: scenePath, width: 480.5 }, /width/],
    [{ scene_path: scenePath, output_path: '../escape.png' }, /workspace 内/],
    [{ scene_path: scenePath, output_path: 'Previews/run.jpg' }, /\.png/],
    [{ scene_path: scenePath, camera_path: 5 }, /路径字符串/],
    [{ scene_path: scenePath, camera_path: 'Rig//Cam' }, /camera_path/],
    [{ scene_path: scenePath, camera_path: '/Rig/Cam' }, /camera_path/],
    [{ scene_path: scenePath, background_color: [0.1, 0.2] }, /background_color/],
    [{ scene_path: scenePath, background_color: [0, 0, 1.2] }, /background_color/],
  ]) {
    assert.throws(
      () => buildRequestPayload('capture_runtime_preview', args, { workspace: ws }),
      err => err.code === 'INVALID_INPUT' && pattern.test(err.message),
      JSON.stringify(args),
    )
  }
  assert.throws(() => buildRequestPayload('capture_preview', { scene_path: scenePath, wait_frames: 10 }, { workspace: ws }),
    err => err.code === 'INVALID_INPUT' && /wait_frames 只能用于 capture_runtime_preview/.test(err.message))
  assert.throws(() => buildRequestPayload('capture_preview', { scene_path: scenePath, camera_path: 'Main Camera' }, { workspace: ws }),
    err => err.code === 'INVALID_INPUT' && /camera_path 只能用于 capture_runtime_preview/.test(err.message))

  const formatted = formatEditorResult({
    job: { id: 'job-test-runtime', exit_code: 0 },
    response: {
      action: 'capture_runtime_preview',
      message: '已生成运行态预览截图：scene · 480×270（57822 字节）。',
      preview_kind: 'runtime',
      preview_width: 480,
      preview_height: 270,
      preview_bytes: 57822,
      preview_path: '/tmp/runtime.png',
      scene_path: 'Assets/RuntimeLab/RuntimeLab.unity',
      runtime_scene_path: 'Assets/RuntimeLab/RuntimeLab.unity',
      runtime_frames: 3,
      runtime_time_seconds: 0.025,
      runtime_realtime_seconds: 0.252,
      runtime_object_count: 18,
      runtime_console_error_count: 1,
      runtime_console_errors: ['[Error] RuntimeErrorProbe expected error'],
      runtime_camera_path: 'Main Camera',
      runtime_camera_created: false,
    },
  })
  assert.match(formatted, /编辑器动作完成：capture_runtime_preview · job job-test-runtime \(exit=0\)/)
  assert.match(formatted, /运行态预览：Play Mode 第 3 帧 \/ 游戏时间 0\.025 秒 \/ 真实耗时 0\.252 秒 · 480×270 · 57822 字节/)
  assert.match(formatted, /相机：Main Camera/)
  assert.match(formatted, /场景对象数量：18/)
  assert.match(formatted, /运行态 Console 错误：1/)
  assert.match(formatted, /- \[Error\] RuntimeErrorProbe expected error/)
  assert.match(formatted, /预览文件：\/tmp\/runtime\.png/)

  const editorTool = tools.find(t => t.name === 'game_unity_editor')
  const schema = editorTool.parameters.properties
  assert.ok(schema.action.enum.includes('capture_runtime_preview'))
  assert.match(editorTool.description, /capture_runtime_preview/)
  assert.match(editorTool.description, /runtime_console_error_count/)
  assert.match(skill.content, /capture_runtime_preview/)
  assert.match(skill.content, /版本低于 0\.7\.23/)
  assert.equal(schema.wait_frames.type, 'integer')
  assert.equal(schema.wait_frames.minimum, 0)
  assert.equal(schema.wait_frames.maximum, 600)
  assert.equal(schema.camera_path.type, 'string')

  const cmdWs = tempDir()
  initDemo(cmdWs)
  const fakeEditor = path.join(cmdWs, 'Unity.exe')
  fs.writeFileSync(fakeEditor, '')
  updateProject(cmdWs, { editor_path: fakeEditor })
  fs.mkdirSync(path.join(cmdWs, 'UnityProject'), { recursive: true })
  const cmdProject = readProject(cmdWs)
  const cmd = buildEditorBridgeCommand(cmdProject, cmdWs, {
    requestPath: path.join(cmdWs, 'req.json'),
    responsePath: path.join(cmdWs, 'resp.json'),
    action: 'capture_runtime_preview',
    graphics: true,
    keepAlive: true,
    statePath: path.join(cmdWs, 'runtime-state.json'),
  })
  assert.equal(cmd.args.includes('-quit'), false, 'runtime preview must keep the Unity process alive without -quit')
  assert.equal(cmd.args.includes('-nographics'), false, 'runtime preview must launch with graphics enabled')
  assert.equal(cmd.env.GAME_HARNESS_BRIDGE_KEEP_ALIVE, '1')
  assert.equal(cmd.env.GAME_HARNESS_BRIDGE_STATE, path.join(cmdWs, 'runtime-state.json'))
  const quitCmd = buildEditorBridgeCommand(cmdProject, cmdWs, {
    requestPath: path.join(cmdWs, 'req.json'), responsePath: path.join(cmdWs, 'resp.json'), action: 'get_hierarchy',
  })
  assert.ok(quitCmd.args.includes('-quit'))
  assert.equal(quitCmd.env.GAME_HARNESS_BRIDGE_KEEP_ALIVE, undefined)

  const templatePath = path.join(root, 'templates', 'unity-slice', 'Assets', 'GameHarness', 'Editor', 'HarnessBridge.cs')
  const templateBridge = fs.readFileSync(templatePath, 'utf8')
  for (const fragment of [
    '[InitializeOnLoad]', 'BridgeVersion = "0.7.23"', 'RuntimePreviewState', 'TryLoadRuntimeState(', 'HookRuntimePreview(',
    'OnRuntimePreviewLog(', 'StartRuntimePreview(', 'FailRuntimePreview(', 'RuntimePreviewUpdate(', 'CaptureRuntimePreviewNow(',
    'EditorApplication.EnterPlaymode()', 'EditorApplication.Exit(0)', 'EditorApplication.Exit(1)', 'GAME_HARNESS_BRIDGE_KEEP_ALIVE',
    'GAME_HARNESS_BRIDGE_STATE', 'UnityEditor.Search.SearchDatabase', 'runtime_console_error_count', 'runtime_console_errors',
    'runtime_object_count', 'runtime_realtime_seconds', 'runtime_camera_created', 'request.wait_frames', 'runtimeRequest = request', 'public string camera_path;',
    'PreviewSettings', 'case "capture_runtime_preview":', 'capture_runtime_preview is handled asynchronously by Run',
  ]) {
    assert.ok(templateBridge.includes(fragment), `unity-slice bridge is missing ${fragment}`)
  }

  const probeRoot = path.join(root, 'examples', 'probes', 'runtime-preview')
  const probeTest = fs.readFileSync(path.join(probeRoot, 'UnityProject', 'Assets', 'RuntimeLab', 'Tests', 'Editor', 'RuntimePreviewTests.cs'), 'utf8')
  for (const fragment of ['RuntimeLabSceneHasMoverAndCamera', 'MoverPositionAdvancesDeterministicallyWithFrameCount', 'RuntimeMarker must only exist in Play Mode', 'EditorSceneManager.OpenScene']) {
    assert.ok(probeTest.includes(fragment), `runtime-preview probe test is missing ${fragment}`)
  }
  const runtimeDir = path.join(probeRoot, 'UnityProject', 'Assets', 'RuntimeLab')
  for (const file of ['RuntimeLab.unity', 'ErrorLab.unity', 'Accent.mat', 'Floor.mat', 'Runtime/Mover.cs', 'Runtime/RuntimeErrorProbe.cs', 'Runtime/RuntimeLab.Runtime.asmdef']) {
    assert.ok(fs.existsSync(path.join(runtimeDir, file)), `${file} missing`)
  }
  assert.equal(createHash('sha256').update(fs.readFileSync(path.join(runtimeDir, 'RuntimeLab.unity'))).digest('hex').toUpperCase(), 'FF2D5C3A47A7B1EC44C1FF499304EEDE114F8D2060BE38A5AAE13524C53068EC')
  for (const [file, bytes, colorType, width, height] of [
    ['Previews/runtime-f3.png', 57822, 2, 480, 270],
    ['Previews/runtime-f35.png', 56355, 2, 480, 270],
    ['Previews/error-runtime.png', 26670, 2, 320, 180],
  ]) {
    const filePath = path.join(probeRoot, file)
    const buffer = fs.readFileSync(filePath)
    assert.equal(buffer.length, bytes, `${file} size changed`)
    assert.deepEqual(imageDimensions(filePath), { width, height, format: 'png' })
    assert.equal(buffer[25], colorType, `${file} PNG color type`)
  }
  assert.notDeepEqual(fs.readFileSync(path.join(probeRoot, 'Previews/runtime-f3.png')), fs.readFileSync(path.join(probeRoot, 'Previews/runtime-f35.png')))
  assert.equal(fs.existsSync(path.join(probeRoot, 'Previews/neg-camera.png')), false, 'failed runtime preview must not leave a PNG')

  const probeTasks = JSON.parse(fs.readFileSync(path.join(probeRoot, '.game-harness', 'tasks.json'), 'utf8'))
  assert.equal(probeTasks.tasks[0].id, 'T1')
  assert.equal(probeTasks.tasks[0].status, 'done')
  const latestEvidence = probeTasks.tasks[0].evidence.at(-1)
  const editModeCheck = latestEvidence.verified.checks.find(check => check.tests && check.tests.platform === 'EditMode')
  assert.ok(editModeCheck, 'EditMode check missing from runtime-preview probe evidence')
  assert.equal(editModeCheck.tests.passed, 9)
  assert.equal(editModeCheck.tests.total, 9)
  const runtimeCheckIds = latestEvidence.verified.checks.map(check => check.job_id)
  for (const id of ['job-my07zykg-a7d3', 'job-my0807ch-64ba', 'job-my080fqv-403b']) assert.ok(runtimeCheckIds.includes(id), `missing runtime job ${id}`)
  const probeProject = JSON.parse(fs.readFileSync(path.join(probeRoot, '.game-harness', 'project.json'), 'utf8'))
  assert.equal(probeProject.gates.find(gate => gate.id === 'G0').status, 'passed')
  assert.equal(probeProject.gates.find(gate => gate.id === 'G1').status, 'pending')
})


test('UI canvas and layout actions validate payloads, formatting, schema and keep ui-canvas probe in sync', () => {
  const root = path.resolve(path.dirname(CLI_PATH), '..')
  const ws = tempDir()
  const scenePath = 'Assets/UiLab/UiLab.unity'

  const defaults = buildRequestPayload('create_ui_canvas', { scene_path: scenePath }, { workspace: ws })
  assert.equal(defaults.action, 'create_ui_canvas')
  assert.equal(defaults.scene_path, scenePath)
  assert.equal(defaults.name, 'Canvas')
  assert.equal(defaults.ui_scale_mode, 'constant_pixel_size')
  assert.equal(defaults.ui_scale_factor, 1)
  assert.deepEqual(defaults.ui_reference_resolution, [1920, 1080])
  assert.equal(defaults.ui_match_width_or_height, 0.5)
  assert.equal(defaults.ui_sort_order, 0)
  assert.equal(defaults.ui_pixel_perfect, false)
  assert.equal(defaults.ui_event_system, true)
  assert.equal(defaults.save, true)

  const scaled = buildRequestPayload('create_ui_canvas', {
    scene_path: scenePath,
    name: ' HUD ',
    ui_scale_mode: 'scale_with_screen_size',
    ui_reference_resolution: [1280, 720],
    ui_match_width_or_height: 0,
    ui_sort_order: -3,
    ui_pixel_perfect: true,
    ui_event_system: false,
    save: false,
  }, { workspace: ws })
  assert.equal(scaled.name, 'HUD')
  assert.equal(scaled.ui_scale_mode, 'scale_with_screen_size')
  assert.equal(scaled.ui_scale_factor, 1)
  assert.deepEqual(scaled.ui_reference_resolution, [1280, 720])
  assert.equal(scaled.ui_match_width_or_height, 0)
  assert.equal(scaled.ui_sort_order, -3)
  assert.equal(scaled.ui_pixel_perfect, true)
  assert.equal(scaled.ui_event_system, false)
  assert.equal(scaled.save, false)

  for (const [args, pattern] of [
    [{}, /scene_path/],
    [{ scene_path: 'Assets/Ui.txt' }, /scene_path/],
    [{ scene_path: 'Assets/../Ui.unity' }, /scene_path/],
        [{ scene_path: scenePath, ui_scale_mode: 'world' }, /ui_scale_mode/],
    [{ scene_path: scenePath, ui_reference_resolution: [1920, 1080] }, /ui_reference_resolution 只能用于 scale_with_screen_size/],
    [{ scene_path: scenePath, ui_match_width_or_height: 0.5 }, /ui_match_width_or_height 只能用于 scale_with_screen_size/],
    [{ scene_path: scenePath, ui_scale_factor: 0 }, /ui_scale_factor/],
    [{ scene_path: scenePath, ui_scale_factor: 101 }, /ui_scale_factor/],
    [{ scene_path: scenePath, ui_scale_factor: '2' }, /ui_scale_factor/],
    [{ scene_path: scenePath, ui_scale_mode: 'scale_with_screen_size', ui_scale_factor: 2 }, /ui_scale_factor 只能用于 constant_pixel_size/],
    [{ scene_path: scenePath, ui_scale_mode: 'scale_with_screen_size', ui_reference_resolution: [1280] }, /ui_reference_resolution/],
    [{ scene_path: scenePath, ui_scale_mode: 'scale_with_screen_size', ui_reference_resolution: [0, 720] }, /ui_reference_resolution/],
    [{ scene_path: scenePath, ui_scale_mode: 'scale_with_screen_size', ui_reference_resolution: [1280.5, 720] }, /ui_reference_resolution/],
    [{ scene_path: scenePath, ui_scale_mode: 'scale_with_screen_size', ui_reference_resolution: [20000, 720] }, /ui_reference_resolution/],
    [{ scene_path: scenePath, ui_scale_mode: 'scale_with_screen_size', ui_match_width_or_height: 1.1 }, /ui_match_width_or_height/],
    [{ scene_path: scenePath, ui_scale_mode: 'scale_with_screen_size', ui_match_width_or_height: -0.1 }, /ui_match_width_or_height/],
    [{ scene_path: scenePath, ui_scale_mode: 'scale_with_screen_size', ui_match_width_or_height: '0.5' }, /ui_match_width_or_height/],
    [{ scene_path: scenePath, ui_sort_order: 1.5 }, /ui_sort_order/],
    [{ scene_path: scenePath, ui_sort_order: 40000 }, /ui_sort_order/],
    [{ scene_path: scenePath, ui_pixel_perfect: 'yes' }, /ui_pixel_perfect/],
    [{ scene_path: scenePath, ui_event_system: 1 }, /ui_event_system/],
    [{ scene_path: scenePath, name: 'A/B' }, /name/],
    [{ scene_path: scenePath, name: '   ' }, /name/],
    [{ scene_path: scenePath, save: 'yes' }, /save/],
    [{ scene_path: scenePath, color: [1, 0, 0] }, /create_ui_canvas 不接受 color/],
  ]) {
    assert.throws(
      () => buildRequestPayload('create_ui_canvas', args, { workspace: ws }),
      err => err.code === 'INVALID_INPUT' && pattern.test(err.message),
      JSON.stringify(args),
    )
  }

  assert.throws(() => buildRequestPayload('create_scene', { scene_path: scenePath, ui_sort_order: 3 }, { workspace: ws }),
    err => err.code === 'INVALID_INPUT' && /ui_sort_order 只能用于 create_ui_canvas/.test(err.message))
  assert.throws(() => buildRequestPayload('set_object', { scene_path: scenePath, object_path: 'X', canvas_path: 'Canvas' }, { workspace: ws }),
    err => err.code === 'INVALID_INPUT' && /canvas_path 只能用于 add_ui_element \/ get_ui_layout/.test(err.message))
  assert.throws(() => buildRequestPayload('set_object', { scene_path: scenePath, object_path: 'X', elements: [] }, { workspace: ws }),
    err => err.code === 'INVALID_INPUT' && /elements 只能用于 add_ui_element/.test(err.message))
  assert.throws(() => buildRequestPayload('create_scene', { scene_path: scenePath, anchor_preset: 'top_left' }, { workspace: ws }),
    err => err.code === 'INVALID_INPUT' && /anchor_preset 只能用于 add_ui_element/.test(err.message))
  assert.throws(() => buildRequestPayload('create_scene', { scene_path: scenePath, text: 'x' }, { workspace: ws }),
    err => err.code === 'INVALID_INPUT' && /text 只能用于 add_ui_element/.test(err.message))

  const added = buildRequestPayload('add_ui_element', {
    scene_path: scenePath,
    canvas_path: ' Canvas ',
    elements: [
      { name: ' Panel ', type: 'panel', anchor_preset: 'stretch' },
      { name: 'Label', type: 'text', parent: 'Canvas/Panel', text: 'Hi', font_size: 30, alignment: 'center' },
      { name: 'Btn', type: 'button', color: [0.2, 0.3, 0.4], interactable: false },
      { name: 'Empty', type: 'empty' },
      { name: 'List', type: 'panel', layout: { type: 'vertical', padding: [1, 2, 3, 4], spacing: 6, child_control_width: true } },
      { name: 'Grid', type: 'panel', layout: { type: 'grid', spacing: [4, 6], cell_size: [80, 40], constraint: 'fixed_column_count', constraint_count: 2 } },
    ],
  }, { workspace: ws })
  assert.equal(added.action, 'add_ui_element')
  assert.equal(added.canvas_path, 'Canvas')
  assert.equal(added.save, true)
  assert.equal(added.elements.length, 6)
  const panelSpec = added.elements[0]
  assert.equal(panelSpec.name, 'Panel')
  assert.equal(panelSpec.type, 'panel')
  assert.equal(panelSpec.parent, 'Canvas')
  assert.deepEqual(panelSpec.anchor_min, [0, 0])
  assert.deepEqual(panelSpec.anchor_max, [1, 1])
  assert.deepEqual(panelSpec.pivot, [0.5, 0.5])
  assert.deepEqual(panelSpec.size_delta, [0, 0])
  assert.deepEqual(panelSpec.color, [1, 1, 1, 1])
  assert.equal(panelSpec.raycast_target, true)
  assert.equal(panelSpec.has_raycast_target, true)
  const textSpec = added.elements[1]
  assert.equal(textSpec.parent, 'Canvas/Panel')
  assert.equal(textSpec.text, 'Hi')
  assert.equal(textSpec.font_size, 30)
  assert.equal(textSpec.alignment, 'middle_center')
  assert.equal(textSpec.raycast_target, false)
  assert.equal(textSpec.has_raycast_target, true)
  assert.equal('interactable' in textSpec, false)
  const buttonSpec = added.elements[2]
  assert.deepEqual(buttonSpec.color, [0.2, 0.3, 0.4, 1])
  assert.equal(buttonSpec.interactable, false)
  assert.equal(buttonSpec.has_interactable, true)
  assert.equal(buttonSpec.raycast_target, true)
  const emptySpec = added.elements[3]
  assert.equal(emptySpec.raycast_target, false)
  assert.equal(emptySpec.has_raycast_target, false)
  assert.equal('color' in emptySpec, false)
  assert.equal('has_interactable' in emptySpec, false)
  const vertical = added.elements[4].layout
  assert.deepEqual(vertical.padding, [1, 2, 3, 4])
  assert.deepEqual(vertical.spacing, [6, 0])
  assert.equal(vertical.child_alignment, 'upper_left')
  assert.equal(vertical.child_control_width, true)
  assert.equal(vertical.child_control_height, false)
  assert.equal(vertical.child_force_expand_width, false)
  assert.equal(vertical.child_force_expand_height, false)
  assert.deepEqual(vertical.cell_size, [0, 0])
  const grid = added.elements[5].layout
  assert.equal(grid.type, 'grid')
  assert.deepEqual(grid.spacing, [4, 6])
  assert.deepEqual(grid.cell_size, [80, 40])
  assert.equal(grid.constraint, 'fixed_column_count')
  assert.equal(grid.constraint_count, 2)
  assert.equal(grid.child_control_width, false)
  assert.equal(grid.child_control_height, false)

  const gridDefaults = buildRequestPayload('add_ui_element', {
    scene_path: scenePath,
    canvas_path: 'Canvas',
    elements: [{ name: 'Grid', type: 'panel', layout: { type: 'grid' } }],
  }, { workspace: ws })
  assert.deepEqual(gridDefaults.elements[0].layout.cell_size, [100, 100])
  assert.equal(gridDefaults.elements[0].layout.constraint, 'flexible')
  assert.equal(gridDefaults.elements[0].layout.constraint_count, 2)
  assert.deepEqual(gridDefaults.elements[0].layout.spacing, [0, 0])

  const defaultText = buildRequestPayload('add_ui_element', {
    scene_path: scenePath,
    canvas_path: 'Canvas',
    elements: [{ name: 'Label', type: 'text' }, { name: 'Btn', type: 'button' }],
  }, { workspace: ws })
  assert.equal(defaultText.elements[0].text, 'Text')
  assert.equal(defaultText.elements[0].font_size, 24)
  assert.equal(defaultText.elements[0].alignment, 'middle_center')
  assert.equal(defaultText.elements[1].interactable, true)

  for (const [args, pattern] of [
    [{ scene_path: scenePath, canvas_path: 'Canvas' }, /elements/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [] }, /elements/],
    [{ scene_path: scenePath, elements: [{ name: 'A', type: 'panel' }] }, /canvas_path/],
    [{ scene_path: scenePath, canvas_path: 'Canvas/Bad//Path', elements: [{ name: 'A', type: 'panel' }] }, /canvas_path/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: Array.from({ length: 101 }, (_, i) => ({ name: `E${i}`, type: 'empty' })) }, /最多 100/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', name: 'TopLevel', elements: [{ name: 'A', type: 'panel' }] }, /不接受顶层 name/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', save: 'yes', elements: [{ name: 'A', type: 'panel' }] }, /save/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A', type: 'panel', bogus: 1 }] }, /bogus 不是支持的字段/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A', type: 'slider' }] }, /\.type 只能是/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ type: 'panel' }] }, /\.name/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A/B', type: 'panel' }] }, /不能包含 \/ 或/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A', type: 'panel', parent: 'Other/Panel' }] }, /parent 必须是 canvas_path/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A', type: 'panel', parent: 'Canvas/../Bad' }] }, /parent 路径格式非法/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A', type: 'panel', anchor_preset: 'top' }] }, /anchor_preset/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A', type: 'panel', anchor_min: [0.8, 0], anchor_max: [0.2, 1] }] }, /anchor_min 不能大于 anchor_max/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A', type: 'panel', anchor_min: [0, 1.2] }] }, /anchor_min/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A', type: 'panel', pivot: [-0.1, 0] }] }, /pivot/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A', type: 'panel', anchored_position: [0, 1000001] }] }, /anchored_position/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A', type: 'panel', size_delta: '100' }] }, /size_delta/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A', type: 'panel', color: [1, 0] }] }, /color/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A', type: 'panel', color: [1, 0, 2] }] }, /color/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A', type: 'empty', color: [1, 0, 0] }] }, /color 只能用于带 Graphic/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A', type: 'empty', raycast_target: true }] }, /raycast_target 只能用于带 Graphic/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A', type: 'panel', raycast_target: 'yes' }] }, /raycast_target 必须是布尔值/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A', type: 'panel', text: 'x' }] }, /text 只能用于 text/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A', type: 'panel', font_size: 20 }] }, /font_size 只能用于 text/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A', type: 'panel', alignment: 'center' }] }, /alignment 只能用于 text/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A', type: 'text', font_size: 0 }] }, /font_size/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A', type: 'text', font_size: 513 }] }, /font_size/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A', type: 'text', font_size: 1.5 }] }, /font_size/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A', type: 'text', alignment: 'top' }] }, /alignment/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A', type: 'panel', interactable: true }] }, /interactable 只能用于 button/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A', type: 'button', interactable: 'no' }] }, /interactable 必须是布尔值/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A', type: 'panel', layout: { type: 'grid', bogus: 1 } }] }, /bogus 不是支持的字段/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A', type: 'panel', layout: { type: 'flow' } }] }, /layout\.type 只能是/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A', type: 'panel', layout: { type: 'grid', spacing: 4 } }] }, /spacing/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A', type: 'panel', layout: { type: 'vertical', spacing: [1, 0] } }] }, /spacing/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A', type: 'panel', layout: { type: 'grid', cell_size: [80] } }] }, /cell_size/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A', type: 'panel', layout: { type: 'grid', constraint: 'dense' } }] }, /constraint/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A', type: 'panel', layout: { type: 'grid', constraint_count: 0 } }] }, /constraint_count/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A', type: 'panel', layout: { type: 'grid', constraint_count: 1.5 } }] }, /constraint_count/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A', type: 'panel', layout: { type: 'grid', child_control_width: true } }] }, /child_control_width/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A', type: 'panel', layout: { type: 'vertical', cell_size: [10, 10] } }] }, /cell_size 只能用于 grid/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A', type: 'panel', layout: { type: 'vertical', constraint: 'flexible' } }] }, /constraint 只能用于 grid/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A', type: 'panel', layout: { type: 'vertical', padding: [1, 2, 3] } }] }, /padding/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A', type: 'panel', layout: { type: 'vertical', padding: [-1, 0, 0, 0] } }] }, /padding/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'A', type: 'panel', layout: { type: 'vertical', padding: [1.5, 0, 0, 0] } }] }, /padding/],
    [{ scene_path: scenePath, canvas_path: 'Canvas', elements: [{ name: 'Dup', type: 'panel' }, { name: 'Dup', type: 'image' }] }, /重复的对象路径/],
  ]) {
    assert.throws(
      () => buildRequestPayload('add_ui_element', args, { workspace: ws }),
      err => err.code === 'INVALID_INPUT' && pattern.test(err.message),
      JSON.stringify(args).slice(0, 300),
    )
  }

  const layoutAll = buildRequestPayload('get_ui_layout', { scene_path: scenePath }, { workspace: ws })
  assert.equal(layoutAll.action, 'get_ui_layout')
  assert.equal(layoutAll.scene_path, scenePath)
  assert.equal('canvas_path' in layoutAll, false)
  assert.equal('save' in layoutAll, false)
  const layoutOne = buildRequestPayload('get_ui_layout', { scene_path: scenePath, canvas_path: ' Canvas/Sub ' }, { workspace: ws })
  assert.equal(layoutOne.canvas_path, 'Canvas/Sub')
  assert.equal('save' in layoutOne, false)
  for (const [args, pattern] of [
    [{ scene_path: scenePath, save: true }, /只读动作，不接受 save/],
    [{ scene_path: scenePath, canvas_path: 'Canvas//Sub' }, /canvas_path/],
    [{ scene_path: scenePath, elements: [] }, /elements 只能用于 add_ui_element/],
    [{ scene_path: scenePath, ui_sort_order: 1 }, /ui_sort_order 只能用于 create_ui_canvas/],
    [{ scene_path: scenePath, text: 'x' }, /text 只能用于 add_ui_element/],
    [{ scene_path: scenePath, layout: { type: 'vertical' } }, /layout 只能用于 add_ui_element/],
    [{}, /scene_path/],
  ]) {
    assert.throws(
      () => buildRequestPayload('get_ui_layout', args, { workspace: ws }),
      err => err.code === 'INVALID_INPUT' && pattern.test(err.message),
      JSON.stringify(args),
    )
  }

  const formattedCreate = formatEditorResult({
    job: { id: 'job-test-ui', exit_code: 0 },
    response: {
      action: 'create_ui_canvas',
      canvas_path: 'Canvas',
      canvas_render_mode: 'ScreenSpaceOverlay',
      canvas_sort_order: 3,
      canvas_pixel_perfect: false,
      canvas_scaler_ui_scale_mode: 'constant_pixel_size',
      canvas_scaler_scale_factor: 1,
      canvas_scaler_reference_resolution: [1920, 1080],
      canvas_scaler_match_width_or_height: 0.5,
      event_system_created: true,
      event_system_path: 'EventSystem',
      saved: true,
    },
  })
  assert.match(formattedCreate, /编辑器动作完成：create_ui_canvas · job job-test-ui \(exit=0\)/)
  assert.match(formattedCreate, /UI Canvas：Canvas · ScreenSpaceOverlay · sort=3 · pixelPerfect=否/)
  assert.match(formattedCreate, /CanvasScaler：constant_pixel_size · scaleFactor=1 · reference=1920×1080 · match=0\.5/)
  assert.match(formattedCreate, /事件系统：已创建 · EventSystem/)
  assert.match(formattedCreate, /保存：已保存场景/)

  const formattedAdd = formatEditorResult({
    job: { id: 'job-test-ui', exit_code: 0 },
    response: {
      action: 'add_ui_element',
      canvas_path: 'Canvas',
      count: 2,
      element_paths: ['Canvas/Hud', 'Canvas/Hud/Title'],
      saved: false,
    },
  })
  assert.match(formattedAdd, /Canvas：Canvas/)
  assert.match(formattedAdd, /新增 UI 元素数量：2 · 未保存场景/)
  assert.match(formattedAdd, /- Canvas\/Hud/)
  assert.match(formattedAdd, /- Canvas\/Hud\/Title/)

  const formattedLayout = formatEditorResult({
    job: { id: 'job-test-ui', exit_code: 0 },
    response: {
      action: 'get_ui_layout',
      ui_canvas_count: 1,
      ui_event_system_count: 1,
      ui_canvases: [{
        path: 'Canvas', render_mode: 'ScreenSpaceOverlay', sort_order: 3, pixel_perfect: false,
        canvas_scale_factor: 1, canvas_pixel_rect_x: 0, canvas_pixel_rect_y: 0,
        canvas_pixel_rect_width: 640, canvas_pixel_rect_height: 480, has_graphic_raycaster: true,
      }],
      ui_element_count: 2,
      ui_elements: [
        {
          path: 'Canvas/Hud', depth: 0, active: true, components: ['RectTransform', 'CanvasRenderer', 'Image'],
          graphic_type: 'Image', color: [0.05, 0.06, 0.1, 0.85], raycast_target: true,
          anchor_min: [0, 0], anchor_max: [1, 1], anchored_position: [0, 0], size_delta: [0, 0],
          world_rect_x: 0, world_rect_y: 0, world_rect_width: 640, world_rect_height: 480,
          screen_rect_x: 0, screen_rect_y: 0, screen_rect_width: 640, screen_rect_height: 480,
          layout_type: 'vertical', layout_padding: [16, 16, 12, 12], layout_spacing: [6, 0], layout_cell_size: [0, 0],
        },
        {
          path: 'Canvas/Hud/Title', depth: 1, active: true, components: ['RectTransform', 'CanvasRenderer', 'Text'],
          graphic_type: 'Text', color: [1, 0.85, 0.2, 1], raycast_target: false,
          has_text: true, text: 'RUNNER HUD', font_size: 30, alignment: 'middle_left',
          anchor_min: [0, 0.5], anchor_max: [0, 0.5], anchored_position: [16, 0], size_delta: [320, 40],
          world_rect_x: 16, world_rect_y: 428, world_rect_width: 320, world_rect_height: 40,
          screen_rect_x: 16, screen_rect_y: 428, screen_rect_width: 320, screen_rect_height: 40,
          has_button: true, button_interactable: false,
        },
      ],
    },
  })
  assert.match(formattedLayout, /UI Canvas 数量：1 · 事件系统：1/)
  assert.match(formattedLayout, /- Canvas · ScreenSpaceOverlay · sort=3 · pixelPerfect=否 · scale=1 · rect=0,0 640×480 · GraphicRaycaster/)
  assert.match(formattedLayout, /UI 元素数量：2/)
  assert.match(formattedLayout, /- Canvas\/Hud \[RectTransform, CanvasRenderer, Image\] · graphic=Image rgba\(0\.05,0\.06,0\.1,0\.85\) raycast · layout=vertical padding=16,16,12,12 spacing=6,0/)
  assert.match(formattedLayout, /world=0,0 640×480 · screen=0,0 640×480/)
  assert.match(formattedLayout, /  - Canvas\/Hud\/Title \[RectTransform, CanvasRenderer, Text\] · graphic=Text rgba\(1,0\.85,0\.2,1\) · text="RUNNER HUD" fontSize=30 align=middle_left · button interactable=否/)
  assert.match(formattedLayout, /anchors=0,0\.5→0,0\.5 · pos=16,0 size=320,40 · world=16,428 320×40 · screen=16,428 320×40/)

  const editorTool = tools.find(t => t.name === 'game_unity_editor')
  const schema = editorTool.parameters.properties
  for (const action of ['create_ui_canvas', 'add_ui_element', 'get_ui_layout']) {
    assert.ok(schema.action.enum.includes(action), `action missing: ${action}`)
  }
  assert.match(editorTool.description, /create_ui_canvas/)
  assert.match(editorTool.description, /add_ui_element/)
  assert.match(editorTool.description, /get_ui_layout/)
  assert.match(editorTool.description, /Screen Space Overlay/)
  assert.match(skill.content, /create_ui_canvas/)
  assert.match(skill.content, /get_ui_layout/)
  assert.match(skill.content, /版本低于 0\.7\.23/)
  assert.deepEqual(schema.ui_scale_mode.enum, ['constant_pixel_size', 'scale_with_screen_size'])
  assert.equal(schema.ui_scale_factor.type, 'number')
  assert.equal(schema.ui_reference_resolution.type, 'array')
  assert.equal(schema.element_count, undefined)
  assert.equal(schema.elements.type, 'array')
  assert.ok(schema.elements.items.properties.name)
  assert.ok(schema.elements.items.properties.layout.properties.type.enum.includes('grid'))
  assert.ok(schema.layout === undefined)

  const templatePath = path.join(root, 'templates', 'unity-slice', 'Assets', 'GameHarness', 'Editor', 'HarnessBridge.cs')
  const templateAsmdefPath = path.join(root, 'templates', 'unity-slice', 'Assets', 'GameHarness', 'Editor', 'GameHarness.Bridge.Editor.asmdef')
  const templateBridge = fs.readFileSync(templatePath, 'utf8')
  const templateAsmdef = fs.readFileSync(templateAsmdefPath, 'utf8')
  assert.match(templateAsmdef, /"name": "com\.unity\.ugui"/)
  assert.match(templateAsmdef, /"expression": "1\.0\.0"/)
  assert.match(templateAsmdef, /"define": "GAME_HARNESS_UGUI"/)
  for (const fragment of [
    '#if GAME_HARNESS_UGUI', 'BridgeVersion = "0.7.23"', 'using UnityEngine.UI;', 'using UnityEngine.EventSystems;',
    'case "create_ui_canvas":', 'case "add_ui_element":', 'case "get_ui_layout":',
    'CreateUiCanvas(', 'AddUiElements(', 'GetUiLayout(', 'ValidateUiElementSpec(', 'ValidateUiLayoutSpec(', 'ApplyUiLayout(',
    'BuildUiElementInfo(', 'MissingUguiMessage', 'StandaloneInputModule', 'CanvasScaler', 'GraphicRaycaster',
    'HorizontalLayoutGroup', 'VerticalLayoutGroup', 'GridLayoutGroup', 'LegacyRuntime.ttf', 'Arial.ttf',
    'ForceRebuildLayoutImmediate', 'Canvas.ForceUpdateCanvases()', 'WorldToScreenPoint', 'has_raycast_target', 'has_interactable',
    'if (spec.layout != null && string.IsNullOrWhiteSpace(spec.layout.type)) spec.layout = null;',
  ]) {
    assert.ok(templateBridge.includes(fragment), `unity-slice bridge is missing ${fragment}`)
  }
  assert.match(templateBridge, /#else[\s\S]*MissingUguiMessage/)

  const scaffoldSource = fs.readFileSync(path.join(root, 'lib', 'scaffold.mjs'), 'utf8')
  assert.match(scaffoldSource, /com\.unity\.ugui/)
  assert.match(scaffoldSource, /builtinUguiVersion/)

  const probeRoot = path.join(root, 'examples', 'probes', 'ui-canvas')
  const probeTest = fs.readFileSync(path.join(probeRoot, 'UnityProject', 'Assets', 'UiLab', 'Tests', 'Editor', 'UiCanvasTests.cs'), 'utf8')
  const probeAsmdef = fs.readFileSync(path.join(probeRoot, 'UnityProject', 'Assets', 'UiLab', 'Tests', 'Editor', 'GameHarness.UiLab.Tests.EditMode.asmdef'), 'utf8')
  for (const fragment of ['UiCanvasHierarchyPersistsAcrossReopen', 'UiLayoutMatchesExpectedRects', 'GridLayoutGroup', 'EditorSceneManager.OpenScene']) {
    assert.ok(probeTest.includes(fragment), `ui-canvas probe test is missing ${fragment}`)
  }
  assert.match(probeAsmdef, /UnityEngine\.UI/)
  const probeManifest = JSON.parse(fs.readFileSync(path.join(probeRoot, 'UnityProject', 'Packages', 'manifest.json'), 'utf8'))
  assert.equal(probeManifest.dependencies['com.unity.ugui'], '2.7.0')
  const probeScene = path.join(probeRoot, 'UnityProject', 'Assets', 'UiLab', 'UiLab.unity')
  assert.ok(fs.existsSync(probeScene))
  assert.equal(createHash('sha256').update(fs.readFileSync(probeScene)).digest('hex').toUpperCase(), '97C7F046181C714EFCA3C3D54FFE936A284F35301AABEDAA1051868479119158')
  assert.ok(fs.existsSync(path.join(probeRoot, 'README.md')))
  const probeTasks = JSON.parse(fs.readFileSync(path.join(probeRoot, '.game-harness', 'tasks.json'), 'utf8'))
  assert.equal(probeTasks.tasks[0].id, 'T1')
  assert.equal(probeTasks.tasks[0].status, 'done')
  const latestEvidence = probeTasks.tasks[0].evidence.at(-1)
  const editModeCheck = latestEvidence.verified.checks.find(check => check.tests && check.tests.platform === 'EditMode')
  assert.ok(editModeCheck, 'EditMode check missing from ui-canvas probe evidence')
  assert.equal(editModeCheck.tests.passed, 9)
  assert.equal(editModeCheck.tests.total, 9)
  const layoutCheck = latestEvidence.verified.checks.find(check => check.job_id === 'job-my09768i-c816')
  assert.ok(layoutCheck, 'layout check missing from ui-canvas probe evidence')
  assert.ok(latestEvidence.verified.checks.some(check => check.job_id === 'job-my097es9-4caa'))
  const probeProject = JSON.parse(fs.readFileSync(path.join(probeRoot, '.game-harness', 'project.json'), 'utf8'))
  assert.equal(probeProject.gates.find(gate => gate.id === 'G0').status, 'passed')
  assert.equal(probeProject.gates.find(gate => gate.id === 'G1').status, 'pending')
})
test('snapshots: create/list/restore round-trip, exclusions, nested pre-restore snapshot and clear errors', () => {
  const ws = tempDir()
  initDemo(ws)
  fs.mkdirSync(path.join(ws, 'UnityProject', 'Assets'), { recursive: true })
  fs.writeFileSync(path.join(ws, 'UnityProject', 'Assets', 'data.json'), '{"v":1}\n')
  for (const [dir, file] of [['Library', 'huge.bin'], ['Builds/Windows', 'game.exe'], ['Temp', 't.txt'], ['Logs', 'l.log'], ['obj', 'o.txt'], ['UserSettings', 'u.txt']]) {
    fs.mkdirSync(path.join(ws, 'UnityProject', dir), { recursive: true })
    fs.writeFileSync(path.join(ws, 'UnityProject', dir, file), 'x'.repeat(64))
  }
  fs.mkdirSync(path.join(ws, 'node_modules', 'pkg'), { recursive: true })
  fs.writeFileSync(path.join(ws, 'node_modules', 'pkg', 'index.js'), '')
  fs.mkdirSync(path.join(ws, '.game-harness', 'jobs'), { recursive: true })
  fs.writeFileSync(path.join(ws, '.game-harness', 'jobs', 'job-a.log'), 'log')
  fs.mkdirSync(path.join(ws, '.game-harness', 'previews'), { recursive: true })
  fs.writeFileSync(path.join(ws, '.game-harness', 'previews', 'p.png'), 'png')

  assert.equal(latestSnapshot(ws), null)
  const s1 = createSnapshot(ws, { reason: 'test', summary: '初始版本' })
  assert.equal(s1.seq, 1)
  assert.equal(s1.parent, null)
  assert.equal(s1.reason, 'test')
  assert.equal(s1.summary, '初始版本')
  assert.match(s1.digest, /^[0-9a-f]{64}$/)
  assert.equal(s1.path, '.game-harness/snapshots/0001')
  assert.ok(fs.existsSync(path.join(ws, '.game-harness', 'snapshots', '0001', 'UnityProject', 'Assets', 'data.json')))
  assert.ok(fs.existsSync(path.join(ws, '.game-harness', 'snapshots', '0001', '.game-harness', 'project.json')), 'ledger files belong in a snapshot')
  for (const excluded of ['UnityProject/Library', 'UnityProject/Builds', 'UnityProject/Temp', 'UnityProject/Logs', 'UnityProject/obj', 'UnityProject/UserSettings', 'node_modules', '.game-harness/jobs', '.game-harness/previews', '.game-harness/snapshots', '.game-harness/snapshots.json']) {
    assert.ok(!fs.existsSync(path.join(ws, '.game-harness', 'snapshots', '0001', ...excluded.split('/'))), `snapshot must exclude ${excluded}`)
  }

  const originalHash = createHash('sha256').update(fs.readFileSync(path.join(ws, 'UnityProject', 'Assets', 'data.json'))).digest('hex')

  fs.writeFileSync(path.join(ws, 'UnityProject', 'Assets', 'data.json'), '{"v":2}\n')
  fs.writeFileSync(path.join(ws, 'UnityProject', 'Assets', 'added.txt'), 'new file\n')
  const s2 = createSnapshot(ws, { reason: 'ai-round', summary: '第二版' })
  assert.equal(s2.seq, 2)
  assert.equal(s2.parent, 1)
  assert.notEqual(s2.digest, s1.digest)
  assert.deepEqual(listSnapshots(ws).map(item => item.seq), [1, 2])
  assert.equal(latestSnapshot(ws).seq, 2)

  const restored = restoreSnapshot(ws, 1)
  assert.equal(restored.restored.seq, 1)
  assert.equal(restored.before.seq, 3)
  assert.equal(restored.before.reason, 'restore:before:1')
  assert.equal(restored.verified, true)
  assert.equal(createHash('sha256').update(fs.readFileSync(path.join(ws, 'UnityProject', 'Assets', 'data.json'))).digest('hex'), originalHash)
  assert.ok(!fs.existsSync(path.join(ws, 'UnityProject', 'Assets', 'added.txt')))
  assert.ok(fs.existsSync(path.join(ws, 'UnityProject', 'Library', 'huge.bin')), 'excluded dirs are never deleted by restore')
  assert.ok(fs.existsSync(path.join(ws, 'UnityProject', 'Builds', 'Windows', 'game.exe')))
  assert.equal(fs.readFileSync(path.join(ws, '.game-harness', 'snapshots', '0003', 'UnityProject', 'Assets', 'data.json'), 'utf8'), '{"v":2}\n')
  assert.equal(latestSnapshot(ws).seq, 3)

  restoreSnapshot(ws, 3)
  assert.equal(fs.readFileSync(path.join(ws, 'UnityProject', 'Assets', 'data.json'), 'utf8'), '{"v":2}\n')
  assert.ok(fs.existsSync(path.join(ws, 'UnityProject', 'Assets', 'added.txt')))

  assert.throws(() => restoreSnapshot(ws, 99), err => err.code === 'SNAPSHOT_NOT_FOUND' && /找不到第 99 版/.test(err.message))
  assert.throws(() => createSnapshot(tempDir()), err => err.code === 'NOT_FOUND')

  fs.writeFileSync(path.join(ws, '.game-harness', 'snapshots', '0002', 'UnityProject', 'Assets', 'data.json'), '{"v":999}\n')
  const beforeTamper = hashTree(ws).digest
  assert.throws(() => restoreSnapshot(ws, 2), err => err.code === 'SNAPSHOT_CORRUPT' && /已损坏/.test(err.message))
  assert.equal(hashTree(ws).digest, beforeTamper, 'a corrupt snapshot must not touch the current workspace')
  fs.rmSync(path.join(ws, '.game-harness', 'snapshots', '0002'), { recursive: true, force: true })
  assert.throws(() => restoreSnapshot(ws, 2), err => err.code === 'SNAPSHOT_CORRUPT' && /丢失/.test(err.message))

  const idx = path.join(ws, '.game-harness', 'snapshots.json')
  const saved = fs.readFileSync(idx, 'utf8')
  fs.writeFileSync(idx, '{not json')
  assert.throws(() => listSnapshots(ws), err => err.code === 'SNAPSHOT_INDEX_CORRUPT')
  fs.writeFileSync(idx, saved)
  assert.equal(latestSnapshot(ws).seq, 4)
})

test('snapshots: CLI and tools expose create/list/restore with explicit confirmation and auto snapshot on task start', async () => {
  const ws = tempDir()
  initDemo(ws)
  fs.writeFileSync(path.join(ws, 'note.txt'), 'one\n')
  const created = spawnSync(process.execPath, [CLI_PATH, 'snapshot', 'create', '--workspace', ws, '--reason', 'cli-test', '--summary', '命令行存的'], { encoding: 'utf8' })
  assert.equal(created.status, 0, created.stderr)
  assert.match(created.stdout, /第 1 版快照已保存/)
  const listed = spawnSync(process.execPath, [CLI_PATH, 'snapshot', 'list', '--workspace', ws], { encoding: 'utf8' })
  assert.equal(listed.status, 0, listed.stderr)
  assert.match(listed.stdout, /第 1 版 .*cli-test.*命令行存的/)

  const listText = await callTool('game_snapshot_list', { workspace: ws }, { defaultWorkspace: ws })
  assert.match(listText, /第 1 版/)
  const createText = await callTool('game_snapshot_create', { workspace: ws, reason: 'tool-test' }, { defaultWorkspace: ws })
  assert.match(createText, /第 2 版快照已保存/)

  fs.writeFileSync(path.join(ws, 'note.txt'), 'two\n')
  await assert.rejects(() => callTool('game_snapshot_restore', { workspace: ws, seq: 1 }, { defaultWorkspace: ws }), err => err.code === 'CONFIRM_REQUIRED')
  assert.equal(fs.readFileSync(path.join(ws, 'note.txt'), 'utf8'), 'two\n', 'restore without confirm must not touch files')
  const restoreText = await callTool('game_snapshot_restore', { workspace: ws, seq: 1, confirm: true }, { defaultWorkspace: ws })
  assert.match(restoreText, /已回退到第 1 版快照/)
  assert.match(restoreText, /第 3 版/)
  assert.equal(fs.readFileSync(path.join(ws, 'note.txt'), 'utf8'), 'one\n')

  fs.writeFileSync(path.join(ws, 'note.txt'), 'three\n')
  const cliRestore = spawnSync(process.execPath, [CLI_PATH, 'snapshot', 'restore', '3', '--workspace', ws], { encoding: 'utf8' })
  assert.equal(cliRestore.status, 0, cliRestore.stderr)
  assert.match(cliRestore.stdout, /已回退到第 3 版快照/)
  assert.equal(fs.readFileSync(path.join(ws, 'note.txt'), 'utf8'), 'two\n')
  const badRestore = spawnSync(process.execPath, [CLI_PATH, 'snapshot', 'restore', '99', '--workspace', ws], { encoding: 'utf8' })
  assert.equal(badRestore.status, 1)
  assert.match(badRestore.stderr, /SNAPSHOT_NOT_FOUND/)

  const task = createTask(ws, { title: '自动快照任务', priority: 'P1', acceptance: '自动快照' })
  const before = latestSnapshot(ws).seq
  await callTool('game_task_update', { workspace: ws, id: task.id, status: 'doing' }, { defaultWorkspace: ws })
  const after = latestSnapshot(ws)
  assert.equal(after.seq, before + 1)
  assert.equal(after.reason, `task:start:${task.id}`)
})
test('playtests: legacy game_playtest_add syncs structured record and invalid input is rejected', async () => {
  const ws = tempDir()
  initDemo(ws)
  const out = addPlaytest(ws, { fun_score: 4, worked: '走格子很顺', confusion: '数值提示不清', next_action: '加伤害预览', date: '2026-12-21', minutes: 12, bored: '后半段重复' })
  const data = readPlaytests(ws)
  assert.equal(data.playtests.length, 1)
  const pt = data.playtests[0]
  assert.equal(pt.id, 'pt-1')
  assert.equal(pt.fun, 4)
  assert.equal(pt.seq, 0)
  assert.equal(pt.minutes, 12)
  assert.equal(pt.stuck, '数值提示不清')
  assert.equal(pt.bored, '后半段重复')
  assert.equal(pt.wish, '加伤害预览')
  assert.equal(pt.note, '走格子很顺')
  assert.match(out.file, /PLAYTESTS\.md$/)
  assert.equal(out.playtest.id, 'pt-1')

  const legacyTool = await callTool('game_playtest_add', { workspace: ws, fun_score: 3, worked: '还行', confusion: '卡在第二关' }, { defaultWorkspace: ws })
  assert.match(legacyTool, /已记录试玩（fun 3\/5，pt-2）/)
  assert.equal(readPlaytests(ws).playtests.length, 2)
  assert.match(fs.readFileSync(path.join(ws, 'docs', 'qa', 'PLAYTESTS.md'), 'utf8'), /卡在第二关/)

  assert.throws(() => recordPlaytest(ws, { fun: 9 }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => recordPlaytest(ws, { fun: 3, minutes: -1 }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => recordPlaytest(ws, { fun: 3, minutes: 9999 }), err => err.code === 'INVALID_INPUT')
  assert.equal(readPlaytests(ws).playtests.length, 2)
})

test('versions: 1–3 human summary creates snapshot, playtest links back, diff shows fun delta and text changes', async () => {
  const ws = tempDir()
  initDemo(ws)
  fs.writeFileSync(path.join(ws, 'game.txt'), 'v1\n')
  await assert.rejects(() => addVersion(ws, { title: '第一版', summary: [] }), err => err.code === 'INVALID_INPUT')
  await assert.rejects(() => addVersion(ws, { title: '第一版', summary: ['a', 'b', 'c', 'd'] }), err => err.code === 'INVALID_INPUT')
  await assert.rejects(() => addVersion(ws, { title: '  ', summary: ['a'] }), err => err.code === 'INVALID_INPUT')
  await assert.rejects(() => addVersion(ws, { title: '第一版', summary: ['  ', ''] }), err => err.code === 'INVALID_INPUT')

  const v1 = await addVersion(ws, { title: '能动了', summary: ['人物能走能打'] })
  assert.equal(v1.seq, 1)
  assert.equal(v1.auto_snapshot, true)
  assert.equal(v1.snapshot_id, 1)
  assert.equal(v1.previous_seq, null)
  assert.deepEqual(v1.summary, ['人物能走能打'])
  assert.equal(listSnapshots(ws).length, 1)

  const pt1 = recordPlaytest(ws, { fun: 3, minutes: 8, stuck: '不认识按钮', bored: '第二关就一个怪', wish: '加一种敌人' })
  assert.equal(pt1.id, 'pt-1')
  assert.equal(pt1.seq, 1)
  assert.equal(latestVersion(ws).playtest_id, 'pt-1')

  fs.writeFileSync(path.join(ws, 'game.txt'), 'v2\n')
  const v2 = await addVersion(ws, { title: '有敌人了', summary: ['加了蝙蝠', '第二关更热闹'] })
  assert.equal(v2.seq, 2)
  assert.equal(v2.snapshot_id, 2)
  assert.equal(v2.previous_seq, 1)
  const d2 = diffVersions(ws, 2)
  assert.equal(d2.previous_seq, 1)
  assert.deepEqual(d2.summary_added, ['加了蝙蝠', '第二关更热闹'])
  assert.deepEqual(d2.summary_removed, ['人物能走能打'])
  assert.equal(d2.fun_before, 3)
  assert.equal(d2.fun_after, null)
  assert.equal(d2.fun_delta, null)
  assert.match(d2.text, /第 1 版 → 第 2 版「有敌人了」/)
  assert.match(d2.text, /试玩分数：这一版还没有试玩记录/)

  recordPlaytest(ws, { fun: 4, minutes: 10, stuck: '蝙蝠太快', bored: '还是有点空', wish: '加个升级' })
  const d2b = diffVersions(ws)
  assert.equal(d2b.seq, 2)
  assert.equal(d2b.fun_before, 3)
  assert.equal(d2b.fun_after, 4)
  assert.equal(d2b.fun_delta, 1)
  assert.match(d2b.text, /试玩分数：3\/5 → 4\/5（\+1）/)
  assert.match(d2b.text, /下一轮任务输入：加个升级/)
  assert.equal(d2b.next_round_input, '加个升级')
  assert.equal(d2b.playtest.id, 'pt-2')
  assert.deepEqual(listVersions(ws).map(item => item.seq), [1, 2])
  assert.throws(() => diffVersions(ws, 42), err => err.code === 'VERSION_NOT_FOUND')

  // 第 2 版快照里是 v2 的内容，回退到第 1 版快照后文件回到 v1。
  assert.equal(fs.readFileSync(path.join(ws, '.game-harness', 'snapshots', '0002', 'game.txt'), 'utf8'), 'v2\n')
  restoreSnapshot(ws, 1)
  assert.equal(fs.readFileSync(path.join(ws, 'game.txt'), 'utf8'), 'v1\n')
})

test('versions & playtests: CLI and tool entry points work with repeated --summary flags', async () => {
  const ws = tempDir()
  initDemo(ws)
  const cliV = spawnSync(process.execPath, [CLI_PATH, 'version', 'add', '--workspace', ws, '--title', '第一版', '--summary', '能走能打', '--summary', '有两只怪'], { encoding: 'utf8' })
  assert.equal(cliV.status, 0, cliV.stderr)
  assert.match(cliV.stdout, /已记录第 1 版「第一版」/)
  assert.match(cliV.stdout, /自动存为第 1 版快照/)
  assert.match(cliV.stdout, /· 能走能打/)
  const cliP = spawnSync(process.execPath, [CLI_PATH, 'playtest', 'add', '--workspace', ws, '--fun', '4', '--minutes', '9', '--stuck', '找不到出口', '--bored', '太简单', '--wish', '加音效'], { encoding: 'utf8' })
  assert.equal(cliP.status, 0, cliP.stderr)
  assert.match(cliP.stdout, /已记录试玩 pt-1/)
  const cliShow = spawnSync(process.execPath, [CLI_PATH, 'version', 'show', '--workspace', ws], { encoding: 'utf8' })
  assert.equal(cliShow.status, 0, cliShow.stderr)
  assert.match(cliShow.stdout, /试玩分数：4\/5/)
  assert.match(cliShow.stdout, /下一轮任务输入：加音效/)
  const cliList = spawnSync(process.execPath, [CLI_PATH, 'version', 'list', '--workspace', ws], { encoding: 'utf8' })
  assert.match(cliList.stdout, /第 1 版「第一版」/)
  const cliPlaytestList = spawnSync(process.execPath, [CLI_PATH, 'playtest', 'list', '--workspace', ws], { encoding: 'utf8' })
  assert.match(cliPlaytestList.stdout, /pt-1 · 第 1 版 · 好玩 4\/5 · 玩了 9 分钟/)
  const cliBad = spawnSync(process.execPath, [CLI_PATH, 'version', 'add', '--workspace', ws, '--title', '没摘要'], { encoding: 'utf8' })
  assert.equal(cliBad.status, 1)
  assert.match(cliBad.stderr, /summary/)

  const t1 = await callTool('game_playtest_record', { workspace: ws, fun: 5, minutes: 6, wish: '再来一局' }, { defaultWorkspace: ws })
  assert.match(t1, /已记录试玩 pt-2/)
  const t2 = await callTool('game_version_add', { workspace: ws, title: '更好玩', summary: ['修了出口', '加了提示'] }, { defaultWorkspace: ws })
  assert.match(t2, /已记录第 2 版「更好玩」/)
  assert.match(t2, /与上一版对比/)
  assert.match(t2, /新增：修了出口；加了提示/)
  await callTool('game_playtest_record', { workspace: ws, fun: 5, minutes: 7, wish: '加第二关' }, { defaultWorkspace: ws })
  const d = diffVersions(ws)
  assert.equal(d.fun_before, 4)
  assert.equal(d.fun_after, 5)
  assert.equal(d.fun_delta, 1)
  assert.match(d.text, /试玩分数：4\/5 → 5\/5（\+1）/)
  assert.equal(d.next_round_input, '加第二关')
  const t3 = await callTool('game_version_list', { workspace: ws }, { defaultWorkspace: ws })
  assert.match(t3, /第 2 版「更好玩」/)
  assert.match(t3, /· 修了出口/)
  assert.equal(readPlaytests(ws).playtests.length, 3)
})

// ---------- studio v1（本地网页控制台） ----------

const STUDIO_BANNED = /\b(job|gate|guided|free|bridge|evidence|p0)\b|阶段门|垂直切片/i

async function fetchJson(url, options) {
  const res = await fetch(url, options)
  const data = await res.json()
  return { status: res.status, data }
}

function writeFakeJob(ws, job) {
  const dir = path.join(ws, '.game-harness', 'jobs')
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, job.id + '.json'), JSON.stringify(job))
}

test('studio: page speaks plain language with no internal jargon and every block exists', async () => {
  const ws = tempDir()
  initDemo(ws)
  scaffoldUnityProject(ws, { template: 'grid' })
  const studio = await startStudio(ws, { open: false })
  try {
    const res = await fetch(studio.url)
    assert.equal(res.status, 200)
    assert.match(res.headers.get('content-type'), /text\/html/)
    const html = await res.text()
    for (const text of ['我的游戏', '这一轮改了什么', '已确认', '▶ 试玩', '回到上一版', '发给朋友', '太难了', '太简单了', '加个新东西', '挺好', '给懂技术的人看', '让 AI 修']) {
      assert.ok(html.includes(text), '页面缺少：' + text)
    }
    assert.doesNotMatch(html, STUDIO_BANNED)
    assert.doesNotMatch(html, /\bG[0-5]\b/)
    assert.match(studio.url, /^http:\/\/127\.0\.0\.1:\d+\/$/)
    const { status, data } = await fetchJson(studio.url + 'api/state')
    assert.equal(status, 200)
    assert.equal(data.ok, true)
    assert.equal(data.game.name, '占位肉鸽')
    assert.equal(data.version_number, 0)
    assert.equal(data.stage.label, '刚起步')
    assert.equal(data.stage.stages.length, 5)
    assert.equal(data.stage.stages[4], '可以分享了')
    assert.deepEqual(data.shortcuts, ['太难了', '太简单了', '加个新东西', '挺好'])
    assert.equal(data.restore, null)
    assert.equal(data.error, null)
    assert.equal(data.shots.latest, null)
  } finally {
    await studio.close()
  }
})

test('studio: state reflects versions, playtests, confidence, errors and screenshots', async () => {
  const ws = tempDir()
  initDemo(ws)
  scaffoldUnityProject(ws, { template: 'grid' })
  const shotsDir = path.join(ws, 'docs', 'screenshots')
  fs.mkdirSync(shotsDir, { recursive: true })
  fs.writeFileSync(path.join(shotsDir, 'first.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 1, 1]))
  fs.writeFileSync(path.join(shotsDir, 'second.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 2, 2, 2]))
  const old = new Date(Date.now() - 120000)
  fs.utimesSync(path.join(shotsDir, 'first.png'), old, old)

  await addVersion(ws, { title: '第一版', summary: ['能走能打'] })
  await addVersion(ws, { title: '第二版', summary: ['加了新武器', '怪更聪明', '多了一条命'] })
  await callTool('game_playtest_record', { workspace: ws, fun: 3, minutes: 5 }, { defaultWorkspace: ws })
  await callTool('game_playtest_record', { workspace: ws, fun: 4, minutes: 6, wish: '加个远程怪' }, { defaultWorkspace: ws })

  writeFakeJob(ws, { id: 'job-t1', preset: 'unity_editmode_tests', label: 'EditMode 测试', status: 'passed', started_at: '2026-12-23 10:00:00', finished_at: '2026-12-23 10:00:30', tests: { total: 8, passed: 8, failed: 0, result: 'Passed' } })
  writeFakeJob(ws, { id: 'job-b1', preset: 'unity_build_windows', label: 'Windows 打包', status: 'passed', started_at: '2026-12-23 10:01:00', finished_at: '2026-12-23 10:01:40' })
  writeFakeJob(ws, { id: 'job-bridge', preset: 'unity_bridge', label: '桥动作', status: 'failed', started_at: '2026-12-23 10:02:00', finished_at: '2026-12-23 10:02:05' })

  const studio = await startStudio(ws, { open: false })
  try {
    let state = (await fetchJson(studio.url + 'api/state')).data
    assert.equal(state.version_number, 2)
    assert.equal(state.version.title, '第二版')
    assert.deepEqual(state.changes, ['加了新武器', '怪更聪明', '多了一条命'])
    assert.equal(state.last_playtest.fun, 4)
    assert.equal(state.playtest_delta, 1)
    assert.equal(state.confidence.find(item => item.key === 'compile').ok, true)
    assert.equal(state.confidence.find(item => item.key === 'tests').label, '测试 8/8')
    assert.equal(state.confidence.find(item => item.key === 'tests').ok, true)
    assert.equal(state.confidence.find(item => item.key === 'shot').ok, true)
    assert.equal(state.error, null) // 编辑器桥的失败不算「最近一次运行失败」
    assert.ok(state.shots.latest && state.shots.previous)
    assert.equal(state.restore.label, '第 1 版')

    const list = (await fetchJson(studio.url + 'api/snapshots')).data
    assert.equal(list.ok, true)
    assert.equal(list.versions.length, 2)
    assert.ok(list.snapshots.length >= 2)

    const latestPng = await fetch(studio.url.slice(0, -1) + state.shots.latest)
    assert.equal(latestPng.headers.get('content-type'), 'image/png')
    const latestBytes = Buffer.from(await latestPng.arrayBuffer())
    assert.deepEqual([...latestBytes], [0x89, 0x50, 0x4e, 0x47, 2, 2, 2])
    const prevPng = await fetch(studio.url.slice(0, -1) + state.shots.previous)
    const prevBytes = Buffer.from(await prevPng.arrayBuffer())
    assert.deepEqual([...prevBytes], [0x89, 0x50, 0x4e, 0x47, 1, 1, 1])

    // 最新一次正式运行失败 → 出错卡片（一句人话 + 给懂技术的人看的细节）
    writeFakeJob(ws, { id: 'job-t2', preset: 'unity_editmode_tests', label: 'EditMode 测试', status: 'failed', started_at: '2026-12-23 11:00:00', finished_at: '2026-12-23 11:00:20', exit_code: 1 })
    state = (await fetchJson(studio.url + 'api/state')).data
    assert.ok(state.error)
    assert.match(state.error.human, /让 AI 修/)
    assert.match(state.error.detail, /job-t2/)
    assert.equal(state.confidence.find(item => item.key === 'compile').ok, false)
  } finally {
    await studio.close()
  }
})

test('studio: restore API puts every file back to the snapshot state', async () => {
  const ws = tempDir()
  initDemo(ws)
  fs.writeFileSync(path.join(ws, 'game.txt'), 'v1\n')
  const snap = createSnapshot(ws, { reason: 'test: v1', summary: '第一版' })
  fs.writeFileSync(path.join(ws, 'game.txt'), 'v2\n')
  fs.writeFileSync(path.join(ws, 'extra.txt'), '回退后应该被删掉\n')
  const studio = await startStudio(ws, { open: false })
  try {
    const res = await fetchJson(studio.url + 'api/snapshots/restore', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ seq: snap.seq }) })
    assert.equal(res.status, 200)
    assert.equal(res.data.ok, true)
    assert.equal(res.data.restored_seq, snap.seq)
    assert.match(res.data.message, /已经回到第 1 版/)
    assert.match(res.data.message, /回退前的内容自动存成了第 2 份存档/)
    assert.match(res.data.message, /刚才的试玩记录也随这一版收进了那份存档里/)
    assert.equal(fs.readFileSync(path.join(ws, 'game.txt'), 'utf8'), 'v1\n')
    assert.equal(fs.existsSync(path.join(ws, 'extra.txt')), false)

    const list = (await fetchJson(studio.url + 'api/snapshots')).data
    assert.equal(list.snapshots.length, 2) // 原始 + 回退前自动保存的那份
    const state = (await fetchJson(studio.url + 'api/state')).data
    assert.equal(state.restore, null) // 没有第二个版本摘要时不再拿随便一份快照兜底
    assert.ok(state.last_restore_at > 0)
    assert.equal(state.stale.build, false) // 没有 exe 不算「过期包」

    const bad = await fetchJson(studio.url + 'api/snapshots/restore', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ seq: 0 }) })
    assert.equal(bad.status, 400)
    assert.equal(bad.data.ok, false)
  } finally {
    await studio.close()
  }
})

test('studio: playtest API writes playtests.json and reports comparison with the previous one', async () => {
  const ws = tempDir()
  initDemo(ws)
  const studio = await startStudio(ws, { open: false })
  const postJson = (url, body) => fetchJson(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  try {
    const first = await postJson(studio.url + 'api/playtests', { fun: 4, minutes: 7.5, stuck: '不知道往哪走', bored: '有点简单', wish: '加一种远程怪' })
    assert.equal(first.status, 200)
    assert.equal(first.data.ok, true)
    assert.equal(first.data.playtest.id, 'pt-1')
    assert.equal(first.data.playtest.fun, 4)
    assert.equal(first.data.playtest.minutes, 7.5)
    assert.equal(first.data.compare.fun_before, null)
    assert.equal(first.data.compare.delta, null)

    const second = await postJson(studio.url + 'api/playtests', { fun: 2, minutes: 4, stuck: '', bored: '太难了', wish: '简单点' })
    assert.equal(second.data.ok, true)
    assert.deepEqual(second.data.compare, { fun_before: 4, fun_after: 2, delta: -2 })
    assert.match(second.data.playtest.build_label || '', /^$/)
    assert.equal(readPlaytests(ws).playtests.length, 2)

    const bad = await postJson(studio.url + 'api/playtests', { fun: 9 })
    assert.equal(bad.status, 400)
    assert.equal(bad.data.ok, false)
    assert.match(bad.data.message, /fun/)
  } finally {
    await studio.close()
  }
})

test('studio: launch times the game run and missing build gets a plain-language hint', async () => {
  const ws = tempDir()
  initDemo(ws)
  scaffoldUnityProject(ws, { template: 'grid' })

  const bare = await startStudio(ws, { open: false })
  try {
    const res = await fetchJson(bare.url + 'api/launch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
    assert.equal(res.status, 409)
    assert.equal(res.data.ok, false)
    assert.match(res.data.message, /还没有打包好的游戏/)

    const doctor = (await fetchJson(bare.url + 'api/doctor')).data
    assert.equal(doctor.ok, false)
    assert.equal(doctor.items.length, 4)
    assert.equal(doctor.items.find(item => item.key === 'build').ok, false)

    const said = await fetchJson(bare.url + 'api/inbox', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: '太难了' }) })
    assert.equal(said.data.ok, true)
    assert.equal(said.data.count, 1)
    const said2 = await fetchJson(bare.url + 'api/inbox', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: '请修一下上次出错的地方', kind: 'fix' }) })
    assert.equal(said2.data.count, 2)
    const inboxLines = fs.readFileSync(path.join(ws, '.game-harness', 'studio', 'inbox.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line))
    assert.equal(inboxLines[0].text, '太难了')
    assert.equal(inboxLines[1].kind, 'fix')
  } finally {
    await bare.close()
  }

  // 用一个 300ms 就退出的程序模拟「打包好的游戏」，验证计时与结束状态
  const studio = await startStudio(ws, { open: false, launchCommand: { command: process.execPath, args: ['-e', 'setTimeout(function () {}, 300)'] } })
  try {
    const started = await fetchJson(studio.url + 'api/launch', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
    assert.equal(started.status, 200)
    assert.equal(started.data.ok, true)
    assert.equal(typeof started.data.launch.started_ms, 'number')
    let state = null
    const deadline = Date.now() + 6000
    while (Date.now() < deadline) {
      state = (await fetchJson(studio.url + 'api/state')).data
      if (state.launch && state.launch.finished_ms) break
      await new Promise(resolve => setTimeout(resolve, 120))
    }
    assert.ok(state.launch.finished_ms, '游戏退出后应给出结束时间')
    assert.equal(state.launch.active, false)
    assert.equal(state.launch.exit_code, 0)
    assert.ok(state.launch.elapsed_ms >= 250, '用时 ' + state.launch.elapsed_ms)
    assert.equal(typeof state.launch.minutes, 'number')
  } finally {
    await studio.close()
  }
})

test('studio: CLI studio command serves the page on 127.0.0.1 and stops when killed', async () => {
  const ws = tempDir()
  initDemo(ws)
  const child = spawn(process.execPath, [CLI_PATH, 'studio', '--workspace', ws, '--no-open', '--port', '0'], { stdio: ['ignore', 'pipe', 'pipe'] })
  try {
    const url = await new Promise((resolve, reject) => {
      let out = ''
      const timer = setTimeout(() => reject(new Error('studio 没有按时启动：' + out)), 15000)
      child.stdout.on('data', chunk => {
        out += chunk.toString()
        const matched = out.match(/http:\/\/127\.0\.0\.1:\d+\//)
        if (matched) { clearTimeout(timer); resolve(matched[0]) }
      })
      child.on('exit', code => { clearTimeout(timer); reject(new Error('studio 提前退出：' + code + ' ' + out)) })
    })
    const state = await (await fetch(url + 'api/state')).json()
    assert.equal(state.ok, true)
    assert.equal(state.game.name, '占位肉鸽')
    const html = await (await fetch(url)).text()
    assert.ok(html.includes('这一轮改了什么'))
    assert.doesNotMatch(html, STUDIO_BANNED)
  } finally {
    if (child.exitCode === null) {
      child.kill()
      await Promise.race([new Promise(resolve => child.once('exit', resolve)), new Promise(resolve => setTimeout(resolve, 2000))])
    }
  }
})

// ---------- 一键启动器 v1 + runtime/manifest.json ----------

const LAUNCHER_PATH = path.resolve(path.dirname(CLI_PATH), '..', 'launcher', 'launcher-core.mjs')

test('launcher: runtime manifest pins Node sha256, Unity 6000.7.1f1, default flagship and no rea preinstall', () => {
  const manifest = loadManifest(REPO_ROOT)
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'))
  assert.equal(manifest.schema, 1)
  assert.equal(manifest.harness.version, pkg.version)
  assert.equal(manifest.unity.recommended, '6000.7.1f1')
  assert.equal(manifest.unity.needs_login, true)
  assert.equal(manifest.unity.auto_download, false)
  assert.match(manifest.node.sha256, /^[0-9a-f]{64}$/)
  assert.match(manifest.node.download_url, /^https:\/\/nodejs\.org\/dist\/v22\.\d+\.\d+\/node-v[\d.]+-x64\.msi$/)
  assert.ok(manifest.node.size_bytes > 1000000)
  assert.equal(manifest.templates.default, 'survivor')
  for (const item of manifest.templates.items) {
    assert.ok(fs.existsSync(path.join(REPO_ROOT, ...item.dir.split('/'))), '缺少模板目录：' + item.dir)
  }
  assert.equal(manifest.rea_agents.preinstall, false)
  assert.ok(Array.isArray(manifest.modules.builtin))

  // .cmd 里的 Node 下载常量必须和清单一致，并真的做了指纹核对 + msiexec
  const cmd = fs.readFileSync(path.join(REPO_ROOT, 'launcher', 'GameHarnessLauncher.cmd'), 'utf8')
  assert.ok(cmd.includes(manifest.node.download_url))
  assert.ok(cmd.includes(manifest.node.sha256))
  assert.ok(cmd.includes('Get-FileHash'))
  assert.ok(cmd.includes('msiexec'))
  assert.ok(cmd.includes('launcher-core.mjs'))

  // 小白文档：没有内部术语，入口写的是双击启动器
  const quickstart = fs.readFileSync(path.join(REPO_ROOT, 'QUICKSTART.md'), 'utf8')
  assert.ok(quickstart.includes('GameHarnessLauncher.cmd'))
  assert.doesNotMatch(quickstart, STUDIO_BANNED)
  const setup = fs.readFileSync(path.join(REPO_ROOT, 'docs', 'ENGINE_SETUP.md'), 'utf8')
  assert.ok(setup.includes('6000.7.1f1'))
  assert.doesNotMatch(setup, /6000\.3\.x|6\.3 LTS/)

  // sha256 校验函数
  const blobDir = tempDir()
  const blob = path.join(blobDir, 'blob.bin')
  fs.writeFileSync(blob, 'hello')
  assert.equal(verifySha256(blob, '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824'), true)
  assert.equal(verifySha256(blob, '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824'.toUpperCase()), true)
  assert.equal(verifySha256(blob, 'deadbeef'), false)
  assert.equal(verifySha256(path.join(blobDir, 'missing.bin'), 'deadbeef'), false)
})

test('launcher: mcp config writer backs up, merges and never clobbers other entries', () => {
  const home = tempDir()
  const manifest = loadManifest(REPO_ROOT)
  fs.mkdirSync(path.join(home, '.claude'), { recursive: true })
  fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ theme: 'dark', mcpServers: { other: { command: 'x' } } }, null, 2))
  let results = applyMcpConfigs({ repoRoot: REPO_ROOT, workspace: '/tmp/game', home, env: {}, manifest, now: '2026-12-23T00:00:00.000Z' })
  const claude = results.find(r => r.id === 'claude_code')
  assert.equal(claude.status, 'updated')
  assert.ok(claude.backup && fs.existsSync(claude.backup))
  assert.match(path.basename(claude.backup), /^\.claude\.json\.bak-/)
  const merged = JSON.parse(fs.readFileSync(path.join(home, '.claude.json'), 'utf8'))
  assert.equal(merged.theme, 'dark')
  assert.equal(merged.mcpServers.other.command, 'x')
  assert.equal(merged.mcpServers['game-harness'].command, 'node')
  assert.deepEqual(merged.mcpServers['game-harness'].args, [path.join(REPO_ROOT, 'bin', 'game-harness.mjs'), 'mcp', '--workspace', '/tmp/game'])
  for (const id of ['claude_desktop', 'cursor', 'dsh']) assert.equal(results.find(r => r.id === id).status, 'skipped')

  // 再写一次：已是最新，不重写、不再多出备份
  results = applyMcpConfigs({ repoRoot: REPO_ROOT, workspace: '/tmp/game', home, env: {}, manifest, now: '2026-12-23T00:00:01.000Z' })
  assert.equal(results.find(r => r.id === 'claude_code').status, 'unchanged')
  assert.equal(fs.readdirSync(home).filter(n => n.startsWith('.claude.json.bak-')).length, 1)

  // Cursor / Claude Desktop / DSH 存在时：新建 JSON、坏 JSON 跳过不改、DSH 给官方插件命令
  fs.mkdirSync(path.join(home, '.cursor'), { recursive: true })
  fs.mkdirSync(path.join(home, '.dsh'), { recursive: true })
  fs.mkdirSync(path.join(home, 'AppData', 'Roaming', 'Claude'), { recursive: true })
  const badDesktop = path.join(home, 'AppData', 'Roaming', 'Claude', 'claude_desktop_config.json')
  fs.writeFileSync(badDesktop, '{ broken json')
  results = applyMcpConfigs({ repoRoot: REPO_ROOT, workspace: '/tmp/game', home, env: {}, manifest })
  assert.equal(results.find(r => r.id === 'cursor').status, 'created')
  assert.ok(fs.existsSync(path.join(home, '.cursor', 'mcp.json')))
  assert.equal(results.find(r => r.id === 'claude_desktop').status, 'error')
  assert.match(results.find(r => r.id === 'claude_desktop').message, /不是合法 JSON/)
  assert.equal(fs.readFileSync(badDesktop, 'utf8'), '{ broken json')
  const dsh = results.find(r => r.id === 'dsh')
  assert.equal(dsh.status, 'plugin')
  assert.ok(dsh.command.includes('@deepseek-ai/dsh'))
  assert.ok(dsh.command.includes(REPO_ROOT))
})

test('launcher: new board uses the flagship survivor template, and doctor --fix fills what is missing', () => {
  const home = tempDir()
  const ws = path.join(tempDir(), 'my-game')
  const board = ensureBoard({ workspace: ws, template: 'survivor', repoRoot: REPO_ROOT })
  assert.equal(board.created, true)
  assert.equal(board.name, '我的割草幸存者')
  assert.ok(fs.existsSync(path.join(ws, '.game-harness', 'project.json')))
  assert.ok(fs.existsSync(path.join(ws, 'UnityProject', 'Assets', 'Game', 'Runtime', 'Survivor.Runtime.asmdef')))
  assert.ok(fs.existsSync(path.join(ws, 'UnityProject', 'Assets', 'Game', 'Resources', 'survivor-content.json')))
  const again = ensureBoard({ workspace: ws, template: 'grid', repoRoot: REPO_ROOT })
  assert.equal(again.created, false)

  // doctor --fix：补删掉的桥文件
  const bridge = path.join(ws, 'UnityProject', 'Assets', 'GameHarness', 'Editor', 'HarnessBridge.cs')
  fs.rmSync(bridge)
  const fix1 = doctorFix(ws, { home })
  assert.ok(fix1.fixed.includes('bridge'))
  assert.ok(fs.existsSync(bridge))
  assert.match(fix1.text, /\[已修复\] 补齐了编辑器桥文件/)
  assert.ok(fs.existsSync(path.join(home, '.game-harness')))

  // doctor --fix：整个 Unity 工程缺失时套默认底板
  const bare = path.join(tempDir(), 'bare')
  fs.mkdirSync(bare, { recursive: true })
  initDemo(bare)
  const fix2 = doctorFix(bare, { home })
  assert.ok(fix2.fixed.some(item => item.startsWith('scaffold:')))
  assert.ok(fs.existsSync(path.join(bare, 'UnityProject', 'ProjectSettings', 'ProjectVersion.txt')))
  assert.match(fix2.text, /已套用默认底板模板/)

  // CLI 入口：doctor --fix 退出 0 并输出人话
  const cli = spawnSync(process.execPath, [CLI_PATH, 'doctor', '--fix', '--workspace', ws], { encoding: 'utf8' })
  assert.equal(cli.status, 0, cli.stderr)
  assert.match(cli.stdout, /\[正常\] 编辑器桥文件在/)
  assert.match(cli.stdout, /\[正常\] 打包脚本在/)
})

test('launcher: wizard --yes prepares a new board, wires detected clients and starts studio', async () => {
  const home = tempDir()
  fs.mkdirSync(path.join(home, '.claude'), { recursive: true })
  fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ mcpServers: {} }))
  const ws = path.join(tempDir(), 'first-game')
  const child = spawn(process.execPath, [LAUNCHER_PATH, 'wizard', '--yes', '--no-open', '--home', home, '--workspace', ws], { stdio: ['ignore', 'pipe', 'pipe'] })
  let out = ''
  try {
    const url = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('启动器没有按时打开 studio：' + out)), 30000)
      child.stdout.on('data', chunk => {
        out += chunk.toString()
        const matched = out.match(/http:\/\/127\.0\.0\.1:\d+\//)
        if (matched) { clearTimeout(timer); resolve(matched[0]) }
      })
      child.on('exit', code => { clearTimeout(timer); reject(new Error('启动器提前退出：' + code + ' ' + out)) })
    })
    const state = await (await fetch(url + 'api/state')).json()
    assert.equal(state.ok, true)
    assert.equal(state.game.name, '我的割草幸存者')
    assert.equal(state.version_number, 0)
    for (let i = 1; i <= 6; i += 1) assert.ok(out.includes(`[${i}/6]`), '缺少步骤 ' + i)
    assert.match(out, /Claude Code：写好了/)
    assert.doesNotMatch(out, STUDIO_BANNED)
    const claude = JSON.parse(fs.readFileSync(path.join(home, '.claude.json'), 'utf8'))
    const args = claude.mcpServers['game-harness'].args
    assert.deepEqual(args.slice(-2), ['--workspace', ws])
    assert.equal(fs.readdirSync(home).filter(n => n.startsWith('.claude.json.bak-')).length, 1)
    assert.equal(readLauncherState(home).last_workspace, ws)
  } finally {
    if (child.exitCode === null) {
      child.kill()
      await Promise.race([new Promise(resolve => child.once('exit', resolve)), new Promise(resolve => setTimeout(resolve, 2000))])
    }
  }
})

test('launcher: status/update/help entry points behave and update refuses non-git installs', () => {
  const home = tempDir()
  const status = spawnSync(process.execPath, [LAUNCHER_PATH, 'status', '--json', '--home', home], { encoding: 'utf8' })
  assert.ok(status.status === 0 || status.status === 1)
  const info = JSON.parse(status.stdout)
  assert.equal(info.node.ok, true)
  assert.equal(typeof info.unity.ok, 'boolean')
  assert.equal(info.last_workspace, null)
  const text = spawnSync(process.execPath, [LAUNCHER_PATH, 'status', '--home', home], { encoding: 'utf8' })
  assert.match(text.stdout, /rea-agents 预下载：否/)
  assert.doesNotMatch(text.stdout, STUDIO_BANNED)
  const fakeRepo = tempDir()
  const upd = spawnSync(process.execPath, [LAUNCHER_PATH, 'update', '--repo', fakeRepo], { encoding: 'utf8' })
  assert.equal(upd.status, 1)
  assert.match(upd.stdout, /不是 git 仓库安装/)
  const help = spawnSync(process.execPath, [LAUNCHER_PATH, 'help'], { encoding: 'utf8' })
  assert.match(help.stdout, /GameHarnessLauncher\.cmd/)
})

// ---------- 第 6 步：内容校验（割草幸存者）+ 人话旋钮表 + 意图动词 ----------

test('survivor-content: node validator matches template content, catches bad fields and duplicate keys', () => {
  const root = path.resolve(path.dirname(CLI_PATH), '..')
  const file = path.join(root, 'templates', 'survivor-slice', 'Assets', 'Game', 'Resources', 'survivor-content.json')
  const result = validateSurvivorContentFile(file)
  assert.equal(result.valid, true, JSON.stringify(result.errors))
  assert.equal(result.summary.weaponCount, 4)
  assert.equal(result.summary.enemyCount, 4)
  assert.equal(result.summary.waveCount, 9)
  assert.equal(result.summary.upgradeCount, 10)
  assert.deepEqual(result.summary.enemyIds, ['slime', 'bat', 'brute', 'king'])
  assert.match(formatSurvivorContentValidation(result, { file }), /^内容校验：通过\n文件：.*\n摘要：.*4 种武器 · 4 种敌人 · 9 波 · 10 个升级/)

  // 回写格式：保持一行一条；解析回来语义完全一致
  const text = fs.readFileSync(file, 'utf8')
  const data = JSON.parse(text)
  const formatted = stringifySurvivorContent(data)
  assert.equal(formatted.replace(/\n$/, '').split('\n').length, text.replace(/\n$/, '').split('\n').length)
  assert.equal(validateSurvivorContent(JSON.parse(formatted)).valid, true)

  const clone = () => JSON.parse(JSON.stringify(data))
  const firstError = (mutate) => {
    const bad = clone()
    mutate(bad)
    const r = validateSurvivorContent(bad)
    assert.equal(r.valid, false)
    return r.errors
  }
  let errors = firstError(c => { c.weapons[0].damage = 0 })
  assert.ok(errors.some(e => e.path === '$.weapons[0].damage' && /1\.\.999/.test(e.message)))
  errors = firstError(c => { c.enemies[1].id = 'slime' })
  assert.ok(errors.some(e => e.path === '$.enemies[1].id' && /重复的敌人 id/.test(e.message)))
  errors = firstError(c => { c.waves[0].enemyId = 'nope' })
  assert.ok(errors.some(e => e.path === '$.waves[0].enemyId' && /未定义的敌人/.test(e.message)))
  errors = firstError(c => { c.upgrades.push({ id: 'x1', name: '坏武器升级', description: 'x', kind: 'weapon_count', value: 1.5, weaponId: 'bolt' }) })
  assert.ok(errors.some(e => /weapon_count/.test(e.message) && /1\.\.5 的整数/.test(e.message)))
  errors = firstError(c => { c.upgrades.push({ id: 'x2', name: '坏武器', description: 'x', kind: 'weapon', value: 0, weaponId: 'nope' }) })
  assert.ok(errors.some(e => e.path.includes('weaponId') && /未定义的武器/.test(e.message)))
  errors = firstError(c => { for (const w of c.waves) w.startSecond = Math.max(1, w.startSecond) })
  assert.ok(errors.some(e => e.path === '$.waves' && /第 0 秒/.test(e.message)))
  errors = firstError(c => { c.weapons[0].color = 'red' })
  assert.ok(errors.some(e => /#rrggbb/.test(e.message)))
  errors = firstError(c => { c.extra = 1 })
  assert.ok(errors.some(e => e.path === '$.extra' && /未知字段/.test(e.message)))

  const dup = parseSurvivorContent('{"schemaVersion":1,"schemaVersion":1}')
  assert.equal(dup.valid, false)
  assert.ok(dup.errors.some(e => /重复/.test(e.message)))
  const broken = parseSurvivorContent('{ not json')
  assert.equal(broken.valid, false)
  assert.match(broken.errors[0].message, /JSON 语法错误/)
})

test('survivor-content: knobs table covers every survivor knobs family with label, field, range and default', () => {
  assert.equal(SURVIVOR_KNOBS.length, 39)
  for (const knob of SURVIVOR_KNOBS) {
    assert.ok(knob.label && knob.path && knob.range && knob.defaultValue !== undefined, JSON.stringify(knob))
  }
  const paths = SURVIVOR_KNOBS.map(k => k.path).join('\n')
  for (const needle of ['arena.width', 'player.maxHp', 'run.durationSeconds', 'weapons[].damage', 'weapons[].cooldown', 'enemies[].hp', 'waves[].count', 'waves[].hpScale', 'kind=damage_pct', 'kind=weapon_count']) {
    assert.ok(paths.includes(needle), '旋钮表缺少 ' + needle)
  }
  const text = formatSurvivorKnobs()
  assert.match(text, /\| 玩家说法 \| 数据字段 \| 范围 \| 默认值 \|/)
  assert.match(text, /\| 武器伤害 \| weapons\[\]\.damage \| 1\.\.999 \|/)
  assert.equal(JSON.parse(formatSurvivorKnobs({ json: true })).length, 39)
})

test('intent verbs: metadata is written for weak models and covers the three flagship verbs', () => {
  assert.deepEqual(INTENT_VERB_NAMES, ['tune_wave', 'add_enemy', 'add_upgrade'])
  for (const name of INTENT_VERB_NAMES) {
    const verb = INTENT_VERBS[name]
    assert.equal(verb.name, name)
    assert.ok(verb.description.length > 120, name + ' 的描述太短')
    assert.ok(verb.description.includes('{'), name + ' 的描述里要有调用示例')
    assert.equal(verb.inputSchema.additionalProperties, false)
    assert.ok(verb.inputSchema.properties && Object.keys(verb.inputSchema.properties).length >= 3)
  }
  assert.deepEqual(INTENT_VERBS.tune_wave.inputSchema.required, [])
  assert.deepEqual(INTENT_VERBS.add_enemy.inputSchema.required, ['name'])
  assert.deepEqual(INTENT_VERBS.add_upgrade.inputSchema.required, ['name', 'kind'])
  assert.deepEqual(INTENT_VERBS.add_upgrade.inputSchema.properties.kind.enum, SURVIVOR_UPGRADE_KINDS)
  assert.match(listIntentVerbsText(), /tune_wave — 改一波怪/)
  assert.match(listIntentVerbsText(), /失败自动回滚/)
})

test('intent verbs: tune_wave handles wave selection, adjustments and rejects ambiguous or invalid input', () => {
  const base = JSON.parse(fs.readFileSync(path.join(path.resolve(path.dirname(CLI_PATH), '..'), 'templates', 'survivor-slice', 'Assets', 'Game', 'Resources', 'survivor-content.json'), 'utf8'))
  const clone = () => JSON.parse(JSON.stringify(base))
  const apply = (args) => { const data = clone(); const res = INTENT_VERBS.tune_wave.apply(data, args); assert.equal(validateSurvivorContent(data).valid, true, JSON.stringify(validateSurvivorContent(data).errors)); return { data, res } }

  // 正例：enemy + at_second 选第 3 波（60–180 秒是史莱姆），count / hp_scale / speed 一起改
  const wave3Before = base.waves[2]
  const wave1Before = base.waves[0]
  const slimeBefore = base.enemies.find(item => item.id === 'slime')
  const esc = (v) => String(v).replace(/\./g, '\\.')
  let out = apply({ enemy: 'slime', at_second: 70, count: 2, hp_scale: 1.5, speed: 2.0 })
  assert.equal(out.data.waves[2].count, 2)
  assert.equal(out.data.waves[2].hpScale, 1.5)
  assert.equal(out.data.waves[0].count, wave1Before.count, '只改选中的那一波')
  assert.equal(out.data.enemies[0].speed, 2)
  assert.match(out.res.changes[0], /史莱姆·第 3 波（60–180 秒）/)
  assert.match(out.res.changes[0], new RegExp('每批数量 ' + esc(wave3Before.count) + ' → 2'))
  assert.match(out.res.changes[0], new RegExp('血量倍率 ' + esc(wave3Before.hpScale) + ' → 1\\.5'))
  assert.match(out.res.changes[0], new RegExp('史莱姆跑速 ' + esc(slimeBefore.speed) + ' → 2'))

  // 正例：中文名 + at_second=10 选第 1 波；wave_index 直接指定第 2 波（蝙蝠）
  out = apply({ enemy: '史莱姆', at_second: 10, count: 3 })
  assert.equal(out.data.waves[0].count, 3)
  out = apply({ wave_index: 2, hp_scale: 2 })
  assert.equal(out.data.waves[1].hpScale, 2)
  assert.equal(out.data.waves[1].enemyId, 'bat')
  assert.match(out.res.changes[0], /蝙蝠·第 2 波/)

  const throws = (args, pattern) => assert.throws(() => INTENT_VERBS.tune_wave.apply(clone(), args), err => err.code === 'INVALID_INPUT' && pattern.test(err.message))
  throws({ enemy: 'slime', count: 2 }, /共有 3 波，请加 at_second/)
  throws({ enemy: 'bat', at_second: 10, count: 2 }, /第 10 秒时没有「蝙蝠」的波次/)
  throws({ enemy: 'slime', at_second: 10 }, /至少要改一样东西/)
  throws({ enemy: 'dragon', at_second: 10, count: 2 }, /没有找到敌人「dragon」/)
  throws({ enemy: 'slime', at_second: 10, count: 99 }, /count 必须在 1\.\.20 之间/)
  throws({ enemy: 'slime', at_second: 10, hp_scale: 0 }, /hp_scale 必须在 0\.1\.\.20 之间/)
  throws({ wave_index: 99, count: 2 }, /wave_index 必须在 1\.\.32 之间/)
  throws({ wave_index: 10, count: 2 }, /wave_index 超出范围：现在只有 9 波/)
  throws({ enemy: 'slime', at_second: 10, count: 1 }, /没有需要改的/)
  throws({ enemy: 'slime', at_second: 10, count: 2, colour: 'red' }, /不认识的参数：colour/)
  throws({ enemy: 'slime', at_second: 10, count: 1.5 }, /count 必须是整数/)
})

test('intent verbs: add_enemy appends a valid enemy plus its wave and rejects duplicates/overflow/out-of-range', () => {
  const base = JSON.parse(fs.readFileSync(path.join(path.resolve(path.dirname(CLI_PATH), '..'), 'templates', 'survivor-slice', 'Assets', 'Game', 'Resources', 'survivor-content.json'), 'utf8'))
  const clone = () => JSON.parse(JSON.stringify(base))
  const apply = (args) => { const data = clone(); const res = INTENT_VERBS.add_enemy.apply(data, args); assert.equal(validateSurvivorContent(data).valid, true, JSON.stringify(validateSurvivorContent(data).errors)); return { data, res } }

  // 正例：只给名字，其余用默认值
  let out = apply({ name: '毒蘑菇' })
  let enemy = out.data.enemies[out.data.enemies.length - 1]
  let wave = out.data.waves[out.data.waves.length - 1]
  assert.deepEqual(enemy, { id: 'enemy-5', name: '毒蘑菇', hp: 16, speed: 1.7, damage: 6, radius: 0.42, xp: 3, color: '#f472b6' })
  assert.deepEqual(wave, { startSecond: 0, endSecond: 300, spawnInterval: 6, enemyId: 'enemy-5', count: 1, hpScale: 1 })
  assert.match(out.res.changes[0], /新敌人「毒蘑菇」（enemy-5）/)
  assert.match(out.res.changes[1], /第 0–300 秒，每 6 秒来 1 只/)

  // 正例：全参数 + 自定义 id
  out = apply({ name: '蝙蝠王', id: 'bat-king', hp: 120, speed: 3.2, damage: 9, radius: 0.7, xp: 25, color: '#a855f7', start_second: 90, end_second: 240, spawn_interval: 4, count: 2, hp_scale: 1.5 })
  enemy = out.data.enemies[out.data.enemies.length - 1]
  wave = out.data.waves[out.data.waves.length - 1]
  assert.equal(enemy.id, 'bat-king')
  assert.equal(enemy.hp, 120)
  assert.deepEqual(wave, { startSecond: 90, endSecond: 240, spawnInterval: 4, enemyId: 'bat-king', count: 2, hpScale: 1.5 })

  const throws = (args, pattern, mutate) => {
    const data = clone()
    if (mutate) mutate(data)
    assert.throws(() => INTENT_VERBS.add_enemy.apply(data, args), err => err.code === 'INVALID_INPUT' && pattern.test(err.message))
  }
  throws({}, /缺少参数 name/)
  throws({ name: '史莱姆' }, /已经有叫「史莱姆」的敌人了/)
  throws({ name: '怪A', id: 'Bad_ID' }, /id 只能用小写字母、数字和短横线/)
  throws({ name: '怪A', id: 'slime' }, /敌人 id 已被占用/)
  throws({ name: '怪A', end_second: 500 }, /end_second 不能超过每局时长 300 秒/)
  throws({ name: '怪A', start_second: 100, end_second: 100 }, /必须大于 start_second/)
  throws({ name: '怪A', color: 'red' }, /color 必须是 #rrggbb/)
  throws({ name: '怪A', hp: 0 }, /hp 必须在 1\.\.9999 之间/)
  throws({ name: '怪A' }, /敌人种类已经到上限 12 种/, (data) => {
    for (let i = 5; i <= 12; i += 1) data.enemies.push({ id: `e-${i}`, name: `占位${i}`, hp: 10, speed: 1, damage: 1, radius: 0.4, xp: 1, color: '#ffffff' })
  })
})

test('intent verbs: add_upgrade auto-writes descriptions, resolves weapons and rejects bad kinds/values', () => {
  const base = JSON.parse(fs.readFileSync(path.join(path.resolve(path.dirname(CLI_PATH), '..'), 'templates', 'survivor-slice', 'Assets', 'Game', 'Resources', 'survivor-content.json'), 'utf8'))
  const clone = () => JSON.parse(JSON.stringify(base))
  const apply = (args) => { const data = clone(); const res = INTENT_VERBS.add_upgrade.apply(data, args); assert.equal(validateSurvivorContent(data).valid, true, JSON.stringify(validateSurvivorContent(data).errors)); return { data, res } }

  let out = apply({ name: '狂怒', kind: 'damage_pct', value: 0.3 })
  let up = out.data.upgrades[out.data.upgrades.length - 1]
  assert.deepEqual(up, { id: 'upgrade-11', name: '狂怒', description: '所有武器伤害 +30%', kind: 'damage_pct', value: 0.3, weaponId: '' })
  assert.match(out.res.changes[0], /新升级「狂怒」（upgrade-11）：所有武器伤害 \+30%/)

  const expected = [
    [{ name: '冷却缩减', kind: 'cooldown_pct', value: 0.2 }, '所有武器冷却 -20%'],
    [{ name: '铁布衫', kind: 'max_hp', value: 40 }, '最大生命 +40，并回复 40'],
    [{ name: '急救包', kind: 'heal', value: 35 }, '立刻回复 35 点生命'],
    [{ name: '风火轮', kind: 'speed_pct', value: 0.15 }, '移动速度 +15%'],
    [{ name: '大磁铁', kind: 'pickup_pct', value: 0.5 }, '拾取范围 +50%'],
    [{ name: '送长矛', kind: 'weapon', weapon_id: 'lance' }, '新武器：穿透长矛'],
    [{ name: '长矛连发', kind: 'weapon_count', weapon_id: 'lance', value: 2 }, '穿透长矛每次多射 2 枚'],
    [{ name: '双发镖', kind: 'weapon_count', value: 1, weapon_id: '追踪飞镖' }, '追踪飞镖每次多射 1 枚'],
    [{ name: '自定义说明', kind: 'heal', value: 10, description: '喝口药，回 10 点血' }, '喝口药，回 10 点血'],
  ]
  for (const [args, description] of expected) {
    out = apply(args)
    up = out.data.upgrades[out.data.upgrades.length - 1]
    assert.equal(up.description, description, args.name)
  }

  const throws = (args, pattern) => assert.throws(() => INTENT_VERBS.add_upgrade.apply(clone(), args), err => err.code === 'INVALID_INPUT' && pattern.test(err.message))
  throws({ kind: 'heal', value: 10 }, /缺少参数 name/)
  throws({ name: '无名', kind: 'nuke', value: 1 }, /kind 不认识/)
  throws({ name: '锋利武器', kind: 'damage_pct', value: 0.1 }, /已经有叫「锋利武器」的升级/)
  throws({ name: '新升级', kind: 'damage_pct' }, /缺少参数 value/)
  throws({ name: '新升级', kind: 'damage_pct', value: 9 }, /value 必须在 0\.05\.\.5 之间/)
  throws({ name: '新升级', kind: 'weapon' }, /必须给 weapon_id/)
  throws({ name: '新升级', kind: 'weapon', value: 1, weapon_id: 'bolt' }, /value 必须固定为 0/)
  throws({ name: '新升级', kind: 'weapon', weapon_id: 'nope' }, /没有找到武器「nope」/)
  throws({ name: '新升级', kind: 'weapon_count', value: 1.5, weapon_id: 'bolt' }, /必须是 1\.\.5 的整数/)
  throws({ name: '新升级', kind: 'heal', value: 10, description: '太长的说明'.repeat(20) }, /description 太长/)
})

function makeSurvivorWorkspace() {
  const ws = tempDir('gh-intents-ws-')
  initDemo(ws)
  scaffoldUnityProject(ws, { template: 'survivor' })
  const file = path.join(ws, 'UnityProject', 'Assets', 'Game', 'Resources', 'survivor-content.json')
  return { ws, file }
}

test('intent pipeline: snapshot → apply → validate → editmode tests → build → screenshot with injected runners', async () => {
  const { ws, file } = makeSurvivorWorkspace()
  const before = fs.readFileSync(file, 'utf8')
  const calls = []
  const shots = []
  const report = await runIntent(ws, 'tune_wave', { enemy: 'slime', at_second: 10, count: 2 }, {
    deps: {
      runPreset: async (preset) => { calls.push(preset); return { ok: true, detail: `${preset} 假跑通过` } },
      captureShot: async (rel) => { shots.push(rel); return { ok: true, detail: `截图已存到 ${rel}` } },
    },
  })
  assert.equal(report.ok, true, report.text)
  assert.equal(report.before_seq, 1)
  assert.deepEqual(report.steps.map(s => s.step), ['read', 'snapshot', 'apply', 'validate', 'tests', 'build', 'screenshot'])
  assert.ok(report.steps.every(s => s.ok === true))
  assert.deepEqual(calls, ['unity_editmode_tests', 'unity_build_windows'])
  assert.equal(shots.length, 1)
  assert.match(shots[0], /^\.game-harness\/previews\/survivor-tune_wave-.+\.png$/)
  assert.match(report.text, /^完成 · tune_wave（改一波怪）\n  · 史莱姆·第 1 波（0–60 秒）：每批数量 1 → 2/)
  assert.match(report.text, /\[OK\] 改前快照：已存为第 1 版快照/)
  assert.match(report.text, /\[OK\] 内容校验：内容校验通过/)
  assert.match(report.text, /\[OK\] EditMode 测试：unity_editmode_tests 假跑通过/)
  assert.match(report.text, /\[OK\] Windows 打包：unity_build_windows 假跑通过/)
  assert.match(report.text, /\[OK\] 截图：截图已存到 \.game-harness\/previews\//)
  assert.match(report.text, /这一版已经写进内容文件/)
  const after = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.equal(after.waves[0].count, 2)
  assert.notEqual(fs.readFileSync(file, 'utf8'), before)
  assert.equal(listSnapshots(ws).length, 1)
  const saved = listSnapshots(ws)[0]
  assert.match(saved.reason, /改前：tune_wave/)

  // 截图失败不算这一版失败，只记「（跳过）没截到图」
  const report2 = await runIntent(ws, 'add_upgrade', { name: '狂怒', kind: 'damage_pct', value: 0.3 }, {
    deps: {
      runPreset: async () => ({ ok: true, detail: '假跑通过' }),
      captureShot: async () => ({ ok: false, detail: '编辑器没开图形' }),
    },
  })
  assert.equal(report2.ok, true, report2.text)
  const shotStep = report2.steps.find(s => s.step === 'screenshot')
  assert.equal(shotStep.skipped, true)
  assert.match(shotStep.detail, /没截到图（不影响这一版）：编辑器没开图形/)
  const data2 = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.equal(data2.upgrades[data2.upgrades.length - 1].name, '狂怒')
  assert.equal(data2.waves[0].count, 2, '上一版改动还在')
})

test('intent pipeline: editmode-test or build failure rolls the content back to the pre-change snapshot', async () => {
  const { ws, file } = makeSurvivorWorkspace()
  const before = fs.readFileSync(file, 'utf8')

  let report = await runIntent(ws, 'add_enemy', { name: '毒蘑菇' }, {
    deps: {
      runPreset: async () => ({ ok: false, detail: '1 个 EditMode 测试失败' }),
      captureShot: async () => ({ ok: true, detail: '不该走到截图' }),
    },
  })
  assert.equal(report.ok, false)
  assert.equal(report.rolled_back, true)
  assert.equal(report.steps.find(s => s.step === 'tests').ok, false)
  assert.equal(report.steps.find(s => s.step === 'rollback').ok, true)
  assert.equal(fs.readFileSync(file, 'utf8'), before, '失败后内容要回到改之前')
  assert.match(report.text, /^没改成 · add_enemy/)
  assert.match(report.text, /\[失败\] EditMode 测试：1 个 EditMode 测试失败/)
  assert.match(report.text, /\[OK\] 自动回退：已回到改之前（第 1 版快照）/)
  assert.match(report.text, /已经自动回到改之前（第 1 版快照），当前内容没有变化/)
  const snaps = listSnapshots(ws)
  assert.equal(snaps.length, 2, '改前快照 + 回退前自动留的一份')
  assert.equal(snaps[1].seq, report.rollback_kept_seq)
  const kept = JSON.parse(fs.readFileSync(path.join(ws, '.game-harness', 'snapshots', '0002', 'UnityProject', 'Assets', 'Game', 'Resources', 'survivor-content.json'), 'utf8'))
  assert.equal(kept.enemies.length, 5, '改坏的那一版留在回退前快照里，没丢')

  // 打包失败同样回滚
  const seen = []
  report = await runIntent(ws, 'tune_wave', { wave_index: 1, count: 2 }, {
    deps: {
      runPreset: async (preset) => { seen.push(preset); return preset === 'unity_editmode_tests' ? { ok: true, detail: '13/13 通过' } : { ok: false, detail: 'Windows 打包没成功' } },
      captureShot: async () => ({ ok: true, detail: '不该走到截图' }),
    },
  })
  assert.deepEqual(seen, ['unity_editmode_tests', 'unity_build_windows'])
  assert.equal(report.ok, false)
  assert.equal(report.rolled_back, true)
  assert.equal(report.steps.find(s => s.step === 'build').ok, false)
  assert.equal(fs.readFileSync(file, 'utf8'), before)
  assert.match(report.text, /\[OK\] EditMode 测试：13\/13 通过/)
  assert.match(report.text, /\[失败\] Windows 打包：Windows 打包没成功/)
})

test('intent pipeline: bad arguments never touch the file; grid workspaces are told they are unsupported', async () => {
  const { ws, file } = makeSurvivorWorkspace()
  const before = fs.readFileSync(file, 'utf8')
  let called = 0
  const report = await runIntent(ws, 'tune_wave', { enemy: 'slime', count: 2 }, {
    deps: { runPreset: async () => { called += 1; return { ok: true, detail: 'x' } }, captureShot: async () => ({ ok: true, detail: 'x' }) },
  })
  assert.equal(report.ok, false)
  assert.equal(report.rolled_back, false)
  assert.equal(called, 0)
  assert.equal(fs.readFileSync(file, 'utf8'), before, '参数不对时内容文件不能被改')
  assert.equal(report.steps.find(s => s.step === 'apply').ok, false)
  assert.match(report.text, /\[失败\] 改内容：.*共有 3 波/)
  assert.match(report.text, /当前内容没有变化/)

  const gridWs = tempDir('gh-intents-grid-')
  initDemo(gridWs)
  scaffoldUnityProject(gridWs, { template: 'grid' })
  const gridReport = await runIntent(gridWs, 'add_enemy', { name: '毒蘑菇' })
  assert.equal(gridReport.ok, false)
  assert.match(gridReport.text, /只支持割草幸存者底板/)
  assert.equal(gridReport.steps[0].step, 'read')

  await assert.rejects(() => runIntent(ws, 'delete_everything', {}), err => err.code === 'INVALID_INPUT' && /未知意图动词/.test(err.message))
})

test('intent CLI and tools: list/knobs/content-validate/intent work end-to-end', async () => {
  const root = path.resolve(path.dirname(CLI_PATH), '..')
  const listed = spawnSync(process.execPath, [CLI_PATH, 'intent', 'list'], { encoding: 'utf8' })
  assert.equal(listed.status, 0)
  assert.match(listed.stdout, /tune_wave — 改一波怪/)
  assert.match(listed.stdout, /add_enemy — 加一种新敌人/)
  assert.match(listed.stdout, /add_upgrade — 加一个升级/)
  const knobs = spawnSync(process.execPath, [CLI_PATH, 'knobs'], { encoding: 'utf8' })
  assert.equal(knobs.status, 0)
  assert.match(knobs.stdout, /\| 玩家说法 \| 数据字段 \| 范围 \| 默认值 \|/)
  const knobsJson = spawnSync(process.execPath, [CLI_PATH, 'knobs', '--json'], { encoding: 'utf8' })
  assert.equal(JSON.parse(knobsJson.stdout).length, 39)

  const { ws, file } = makeSurvivorWorkspace()
  const okRun = spawnSync(process.execPath, [CLI_PATH, 'intent', 'tune_wave', '--json', '{"enemy":"slime","at_second":10,"count":2}', '--no-unity', '--workspace', ws], { encoding: 'utf8' })
  assert.equal(okRun.status, 0, okRun.stderr)
  assert.match(okRun.stdout, /^完成 · tune_wave/)
  assert.match(okRun.stdout, /（跳过）按参数跳过了 Unity 测试与打包/)
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).waves[0].count, 2)

  const badRun = spawnSync(process.execPath, [CLI_PATH, 'intent', 'tune_wave', '--json', '{"enemy":"slime"}', '--no-unity', '--workspace', ws], { encoding: 'utf8' })
  assert.equal(badRun.status, 1)
  assert.match(badRun.stdout, /^没改成 · tune_wave/)
  assert.match(badRun.stdout, /至少要改一样东西/)
  const badJson = spawnSync(process.execPath, [CLI_PATH, 'intent', 'tune_wave', '--json', '{oops', '--workspace', ws], { encoding: 'utf8' })
  assert.notEqual(badJson.status, 0)
  const unknownVerb = spawnSync(process.execPath, [CLI_PATH, 'intent', 'nuke', '--json', '{}'], { encoding: 'utf8' })
  assert.notEqual(unknownVerb.status, 0)

  const validated = await callTool('game_content_validate', { workspace: ws }, { defaultWorkspace: ws })
  assert.match(validated, /^内容校验：通过/)
  assert.match(validated, /survivor-content\.json/)
  assert.match(validated, /4 种武器 · 4 种敌人 · 9 波 · 10 个升级/)
  const knobsTool = await callTool('game_content_knobs', {}, { defaultWorkspace: ws })
  assert.match(knobsTool, /\| 武器伤害 \| weapons\[\]\.damage \| 1\.\.999 \|/)
  const knobsToolJson = JSON.parse(await callTool('game_content_knobs', { format: 'json' }, { defaultWorkspace: ws }))
  assert.equal(knobsToolJson.length, 39)
  const toolBad = await callTool('game_tune_wave', { workspace: ws, enemy: 'slime' }, { defaultWorkspace: ws })
  assert.match(toolBad, /^没改成 · tune_wave/)
  assert.match(toolBad, /至少要改一样东西/)
  const toolAmbiguous = await callTool('game_tune_wave', { workspace: ws, enemy: 'slime', count: 2 }, { defaultWorkspace: ws })
  assert.match(toolAmbiguous, /共有 3 波，请加 at_second/)
  const toolKind = await callTool('game_add_upgrade', { workspace: ws, name: '狂怒', kind: 'nuke', value: 1 }, { defaultWorkspace: ws })
  assert.match(toolKind, /kind 不认识/)
  const toolNames = tools.map(t => t.name)
  for (const name of ['game_tune_wave', 'game_add_enemy', 'game_add_upgrade', 'game_content_knobs']) assert.ok(toolNames.includes(name), '工具列表缺少 ' + name)
  assert.ok(tools.length >= 37)
  assert.ok(!fs.existsSync(path.join(root, 'package.json.lock')))
})
// ---------- 第 7 步：模块化（契约 + 流水线 + 6 个模组 + CLI） ----------

test('module contract: 7 builtin modules are valid, params/effects/undo round-trip, template ui/fx validation', () => {
  assert.equal(compareSemver('0.7.23', '0.7.23'), 0)
  assert.equal(compareSemver('0.8.0', '0.7.23'), 1)
  assert.equal(compareSemver('0.7.10', '0.7.23'), -1)

  const catalog = loadModuleCatalog()
  assert.deepEqual([...catalog.keys()].sort(), ['battle-upgrades', 'elite-waves', 'frost-nova', 'hit-feedback', 'menu-pack', 'poison-shroom', 'survivor-kill-heal'])
  const manifest = loadManifest(REPO_ROOT)
  assert.deepEqual([...manifest.modules.builtin].sort(), [...catalog.keys()].sort(), 'runtime/manifest.json 的 modules.builtin 要和仓库 modules/ 一致')
  for (const mod of catalog.values()) {
    assert.deepEqual(validateModuleManifest(mod.manifest, mod.id), [], mod.id + ' 的 module.json 不合法')
    for (const rel of mod.manifest.tests || []) assert.ok(fs.existsSync(path.join(mod.dir, rel)), `${mod.id} 缺少自带检查 ${rel}`)
    assert.ok(Array.isArray(mod.manifest.versionSummary) && mod.manifest.versionSummary.length >= 1)
    assert.ok(mod.manifest.effects.length >= 1)
  }
  const bad = validateModuleManifest({ id: 'Bad_Id', kind: 'nope' })
  assert.ok(bad.some(line => line.includes('缺少必填字段：name')))
  assert.ok(bad.some(line => line.includes('id 必须匹配')))
  assert.ok(bad.some(line => line.includes('kind 只能是')))

  const frost = catalog.get('frost-nova').manifest
  assert.deepEqual(validateModuleParams(frost, {}), { damage: 9, count: 5, pierce: 5 })
  assert.throws(() => validateModuleParams(frost, { nope: 1 }), /不认识的参数：nope/)
  assert.throws(() => validateModuleParams(frost, { count: 2.5 }), /必须是整数/)
  assert.throws(() => validateModuleParams(frost, { damage: 999 }), /不能大于 60/)
  assert.deepEqual(validateModuleParams(frost, { damage: 12, count: 3 }), { damage: 12, count: 3, pierce: 5 })

  const templateFile = path.join(REPO_ROOT, 'templates', 'survivor-slice', 'Assets', 'Game', 'Resources', 'survivor-content.json')
  const original = JSON.parse(fs.readFileSync(templateFile, 'utf8'))
  const applied = applyModuleEffects(original, frost, { damage: 12, count: 3, pierce: 2 })
  const weapon = applied.content.weapons.find(w => w.id === 'frost-nova')
  assert.equal(weapon.damage, 12)
  assert.equal(weapon.count, 3)
  assert.equal(weapon.pierce, 2)
  const unlock = applied.content.upgrades.find(u => u.id === 'unlock-frost-nova')
  assert.equal(unlock.description, '3 发扇形冰弹，能穿透 2 只怪')
  assert.equal(validateSurvivorContent(applied.content).valid, true)
  assert.equal(applied.undo.length, 2)
  assert.match(applied.changes.join('\n'), /weapons \+1（frost-nova）/)
  // 重复装同一个模组会撞 id
  assert.throws(() => applyModuleEffects(applied.content, frost, { damage: 12, count: 3, pierce: 2 }), /模组冲突：weapons 里已经有 id frost-nova/)
  // 还原回去必须和原内容完全一致
  const undone = undoModuleEffects(applied.content, applied.undo)
  assert.deepEqual(undone.content, original)
  assert.deepEqual(undone.notes, [])

  // ui / fx 这类可选段：merge 后能整段撤回（原来没有就删掉这个键）
  const uiManifest = catalog.get('menu-pack').manifest
  const uiParams = validateModuleParams(uiManifest, {})
  const uiApplied = applyModuleEffects(original, uiManifest, uiParams)
  assert.equal(uiApplied.content.ui.title, '割草幸存者：暮色试炼')
  assert.equal(validateSurvivorContent(uiApplied.content).valid, true)
  const uiUndone = undoModuleEffects(uiApplied.content, uiApplied.undo)
  assert.equal('ui' in uiUndone.content, false)
  assert.deepEqual(uiUndone.content, original)

  const fxManifest = catalog.get('hit-feedback').manifest
  const fxApplied = applyModuleEffects(uiApplied.content, fxManifest, validateModuleParams(fxManifest, {}))
  assert.equal(fxApplied.content.ui.title, '割草幸存者：暮色试炼')
  assert.equal(fxApplied.content.fx.hitFlash, 0.45)
  assert.equal(fxApplied.content.fx.sound, true)
  assert.equal(validateSurvivorContent(fxApplied.content).valid, true)
  // ui / fx 的非法值在 Node 侧校验也要拦住
  const badUi = JSON.parse(JSON.stringify(original)); badUi.ui = { title: '', bogus: 1, tips: 'x' }
  const badUiResult = validateSurvivorContent(badUi)
  assert.equal(badUiResult.valid, false)
  assert.ok(badUiResult.errors.some(e => e.path === '$.ui.title'))
  assert.ok(badUiResult.errors.some(e => e.path === '$.ui.bogus' && /未知字段/.test(e.message)))
  assert.ok(badUiResult.errors.some(e => e.path === '$.ui.tips'))
  const badFx = JSON.parse(JSON.stringify(original)); badFx.fx = { hitFlash: 2, sound: 'yes' }
  const badFxResult = validateSurvivorContent(badFx)
  assert.equal(badFxResult.valid, false)
  assert.ok(badFxResult.errors.some(e => e.path === '$.fx.hitFlash'))
  assert.ok(badFxResult.errors.some(e => e.path === '$.fx.sound' && /true 或 false/.test(e.message)))
  // 模板 C# 的 Parse 也放宽了可选 ui/fx，并做了同样的约束
  const csContent = fs.readFileSync(path.join(REPO_ROOT, 'templates', 'survivor-slice', 'Assets', 'Game', 'Runtime', 'SurvivorContent.cs'), 'utf8')
  for (const fragment of ['SurvivorUiConfig', 'SurvivorFxConfig', '"ui", "fx"', '$.ui.tips', '$.fx.sound', 'readonly']) {
    if (fragment === 'readonly') continue
    assert.ok(csContent.includes(fragment), 'SurvivorContent.cs 缺少 ' + fragment)
  }
  const csApp = fs.readFileSync(path.join(REPO_ROOT, 'templates', 'survivor-slice', 'Assets', 'Game', 'Presentation', 'SurvivorGameApp.cs'), 'utf8')
  for (const fragment of ['SurvivorUiConfig ui = _content.Ui', 'ui.Title', 'ui.StartHint', 'ui.WinTitle', 'ui.RestartLabel', '_content.Fx.HitFlash', 'AudioClip.Create', 'UpdateFeedback']) {
    assert.ok(csApp.includes(fragment), 'SurvivorGameApp.cs 缺少 ' + fragment)
  }
})

test('module pipeline: add/configure/enable/disable/remove on one flagship workspace keeps content valid and rolls back on failures', async () => {
  const { ws, file } = makeSurvivorWorkspace()
  assert.equal(detectWorkspaceTemplate(ws), 'survivor')
  const original = JSON.parse(fs.readFileSync(file, 'utf8'))
  const presetCalls = []
  const runPreset = async (workspace, project, preset) => { presetCalls.push(preset); return { ok: true, detail: preset + ' 假跑通过' } }
  const options = { deps: { runPreset } }

  // 1) 装第一个模组：新武器
  const add1 = await runModule(ws, 'add', { id: 'frost-nova' }, options)
  assert.equal(add1.ok, true, add1.text)
  assert.deepEqual(add1.steps.map(s => s.step), ['snapshot', 'compat', 'install', 'validate', 'module_tests', 'regression', 'ledger', 'version'])
  assert.ok(add1.steps.every(s => s.ok === true))
  assert.deepEqual(presetCalls, ['unity_editmode_tests', 'unity_build_windows'])
  assert.match(add1.text, /装模组：成功 · 新武器：霜冻新星（frost-nova）/)
  assert.match(add1.text, /✓ 跑这个模组自带的检查：1 个检查文件全部通过/)
  let content = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.equal(content.weapons.length, 5)
  assert.equal(content.weapons[4].id, 'frost-nova')
  assert.equal(content.weapons[4].count, 5)
  assert.equal(content.upgrades.length, 11)
  assert.equal(validateSurvivorContent(content).valid, true)
  let ledger = readModuleLedger(ws)
  assert.equal(ledger.modules.length, 1)
  assert.equal(ledger.modules[0].enabled, true)
  assert.deepEqual(ledger.modules[0].params, { damage: 9, count: 5, pierce: 5 })
  let versions = listVersions(ws)
  assert.equal(versions.length, 1)
  assert.equal(versions[0].title, '装上模组：新武器：霜冻新星')
  assert.deepEqual(versions[0].summary, ['新武器「霜冻新星」：一次扇形打 5 发冰弹，能穿透 5 只怪', '升级三选一里多了一张「武器：霜冻新星」'])
  assert.equal(add1.version_seq, 1)

  // 2) 重复装 → 检查阶段失败并自动回到操作前
  const addAgain = await runModule(ws, 'add', { id: 'frost-nova' }, options)
  assert.equal(addAgain.ok, false)
  assert.equal(addAgain.rolled_back, true)
  assert.match(addAgain.text, /已经装过了/)
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), content)
  assert.equal(readModuleLedger(ws).modules.length, 1)

  // 3) 调参数：伤害 14、一次 3 发；解锁卡文案跟着变，原来的 5 发不会叠加
  const cfg = await runModule(ws, 'configure', { id: 'frost-nova', params: { damage: 14, count: 3 } }, options)
  assert.equal(cfg.ok, true, cfg.text)
  content = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.equal(content.weapons.filter(w => w.id === 'frost-nova').length, 1)
  assert.equal(content.weapons.find(w => w.id === 'frost-nova').damage, 14)
  assert.equal(content.weapons.find(w => w.id === 'frost-nova').count, 3)
  assert.equal(content.upgrades.find(u => u.id === 'unlock-frost-nova').description, '3 发扇形冰弹，能穿透 5 只怪')
  ledger = readModuleLedger(ws)
  assert.deepEqual(ledger.modules[0].params, { damage: 14, count: 3, pierce: 5 })
  versions = listVersions(ws)
  assert.equal(versions[versions.length - 1].title, '调整模组：新武器：霜冻新星')
  assert.match(versions[versions.length - 1].summary[0], /damage=14/)
  // 参数错：直接被检查拦住，不改内容不写版本
  const badCfg = await runModule(ws, 'configure', { id: 'frost-nova', params: { count: 99 } }, options)
  assert.equal(badCfg.ok, false)
  assert.equal(badCfg.rolled_back, true)
  assert.match(badCfg.text, /不能大于 9/)
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), content)

  // 4) 连续把剩下 5 个模组都装上
  for (const id of ['poison-shroom', 'battle-upgrades', 'elite-waves', 'menu-pack', 'hit-feedback']) {
    const report = await runModule(ws, 'add', { id }, options)
    assert.equal(report.ok, true, report.text)
  }
  content = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.equal(validateSurvivorContent(content).valid, true)
  assert.equal(content.weapons.length, 5)
  assert.equal(content.enemies.length, 5)
  assert.equal(content.enemies[4].id, 'poison-shroom')
  assert.equal(content.waves.length, 13, '9 个原始波次 + 毒蘑菇 1 波 + 精英三连波 3 波')
  assert.equal(content.upgrades.length, 13, '10 个原始升级 + 解锁霜冻新星 + 越战越勇 + 疾风步')
  assert.equal(content.upgrades.find(u => u.id === 'rage').value, 0.35)
  assert.equal(content.upgrades.find(u => u.id === 'rage').description, '所有武器伤害 +35%')
  assert.equal(content.upgrades.find(u => u.id === 'wind-step').value, 0.12)
  assert.equal(content.upgrades.find(u => u.id === 'wind-step').description, '移动速度 +12%')
  assert.equal(content.ui.title, '割草幸存者：暮色试炼')
  assert.equal(content.fx.hitFlash, 0.45)
  assert.equal(content.fx.sound, true)
  ledger = readModuleLedger(ws)
  assert.equal(ledger.modules.length, 6)
  // 步数汇总：装 1 + 调 1 + 再装 5 = 7 次成功的操作，各写 1 条版本摘要
  assert.equal(listVersions(ws).length, 7)

  // 5) 单独关掉 / 打开毒蘑菇
  const disabled = await runModule(ws, 'disable', { id: 'poison-shroom' }, options)
  assert.equal(disabled.ok, true, disabled.text)
  content = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.equal(content.enemies.some(e => e.id === 'poison-shroom'), false)
  assert.equal(content.waves.some(w => w.enemyId === 'poison-shroom'), false)
  assert.equal(content.waves.length, 12)
  assert.equal(validateSurvivorContent(content).valid, true)
  assert.equal(readModuleLedger(ws).modules.find(m => m.id === 'poison-shroom').enabled, false)
  const disableAgain = await runModule(ws, 'disable', { id: 'poison-shroom' }, options)
  assert.equal(disableAgain.ok, false)
  const enabled = await runModule(ws, 'enable', { id: 'poison-shroom' }, options)
  assert.equal(enabled.ok, true, enabled.text)
  content = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.equal(content.enemies.filter(e => e.id === 'poison-shroom').length, 1)
  assert.equal(content.waves.filter(w => w.enemyId === 'poison-shroom').length, 1)
  assert.equal(content.waves.length, 13)

  // 6) 卸下菜单和反馈包：可选段整段删掉，其余模组不受影响
  const removedMenu = await runModule(ws, 'remove', { id: 'menu-pack' }, options)
  assert.equal(removedMenu.ok, true, removedMenu.text)
  assert.equal(removedMenu.steps.some(s => s.step === 'module_tests'), false, '卸模组不用跑它自己的检查')
  content = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.equal('ui' in content, false)
  assert.equal(content.fx.hitFlash, 0.45)
  assert.equal(validateSurvivorContent(content).valid, true)
  const removedFx = await runModule(ws, 'remove', { id: 'hit-feedback' }, options)
  assert.equal(removedFx.ok, true, removedFx.text)
  content = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.equal('fx' in content, false)
  assert.equal(content.weapons.length, 5)
  assert.equal(content.enemies.length, 5)
  ledger = readModuleLedger(ws)
  assert.equal(ledger.modules.length, 4)
  assert.equal(ledger.modules.some(m => m.id === 'menu-pack'), false)
  assert.equal(validateSurvivorContent(content).valid, true)

  // 7) 回归失败（打包挂掉）→ 自动回滚，内容和清单都不变
  const beforeFail = fs.readFileSync(file, 'utf8')
  const ledgerBeforeFail = fs.readFileSync(path.join(ws, '.game-harness', 'modules.json'), 'utf8')
  const versionsBeforeFail = listVersions(ws).length
  let call = 0
  const failingPreset = async (workspace, project, preset) => {
    call += 1
    return call === 1 ? { ok: true, detail: 'EditMode 假跑通过' } : { ok: false, detail: '模拟打包失败' }
  }
  const regFail = await runModule(ws, 'remove', { id: 'elite-waves' }, { deps: { runPreset: failingPreset } })
  assert.equal(regFail.ok, false)
  assert.equal(regFail.rolled_back, true)
  assert.match(regFail.text, /打包没通过：模拟打包失败/)
  assert.match(regFail.text, /已经自动回到操作前/)
  assert.equal(fs.readFileSync(file, 'utf8'), beforeFail)
  assert.equal(fs.readFileSync(path.join(ws, '.game-harness', 'modules.json'), 'utf8'), ledgerBeforeFail)
  assert.equal(listVersions(ws).length, versionsBeforeFail)
  assert.equal(readModuleLedger(ws).modules.some(m => m.id === 'elite-waves'), true)

  // 8) 模组自带检查失败 → 自动回滚（装/调参数会跑模组自带检查；卸模组不跑）
  const testFail = await runModule(ws, 'configure', { id: 'battle-upgrades', params: { damage_pct: 0.5 } }, {
    deps: { runPreset, runModuleTests: () => ({ ok: false, detail: '假检查失败：差了一条升级' }) },
  })
  assert.equal(testFail.ok, false)
  assert.equal(testFail.rolled_back, true)
  assert.match(testFail.text, /✗ 跑这个模组自带的检查：假检查失败：差了一条升级/)
  assert.equal(fs.readFileSync(file, 'utf8'), beforeFail)
  assert.deepEqual(readModuleLedger(ws).modules.find(m => m.id === 'battle-upgrades').params, { damage_pct: 0.35, speed_pct: 0.12 })

  // 9) list / info
  const list = await runModule(ws, 'list', {}, {})
  assert.equal(list.modules.length, 7)
  assert.equal(list.modules.find(m => m.id === 'elite-waves').installed, true)
  assert.equal(list.modules.find(m => m.id === 'menu-pack').installed, false)
  assert.match(list.text, /\[已装\] frost-nova · 新武器：霜冻新星/)
  assert.match(list.text, /\[未装\] menu-pack/)
  const info = await runModule(ws, 'info', { id: 'frost-nova' }, {})
  assert.match(info.text, /模组：新武器：霜冻新星（frost-nova）/)
  assert.match(info.text, /可调参数：/)
  assert.match(info.text, /damage（number，≥2 ≤60，默认 9）/)
  assert.match(info.text, /当前状态：已装 · 参数 \{"damage":14,"count":3,"pierce":5\}/)
  await assert.rejects(() => runModule(ws, 'info', { id: 'nope' }, {}), /找不到模组：nope/)
  await assert.rejects(() => runModule(ws, 'add', { id: 'nope' }, options), /找不到模组：nope/)
  assert.equal(formatModuleList(list.modules).includes('共 7 个模组'), true)
  assert.equal(MODULES_DIR.endsWith('modules'), true)
})

test('module pipeline: compatibility failures (wrong template / conflicts / missing) and --no-unity skip', async () => {
  const { ws, file } = makeSurvivorWorkspace()
  const runPreset = async () => ({ ok: true, detail: '假跑通过' })

  // 没装的模组不能卸/调
  const notInstalled = await runModule(ws, 'remove', { id: 'frost-nova' }, { deps: { runPreset } })
  assert.equal(notInstalled.ok, false)
  assert.equal(notInstalled.rolled_back, true)
  assert.match(notInstalled.text, /还没装/)

  // 冲突：账本里已有别的模组占用了 weapon:frost-nova
  fs.mkdirSync(path.join(ws, '.game-harness'), { recursive: true })
  fs.writeFileSync(path.join(ws, '.game-harness', 'modules.json'), JSON.stringify({
    schema: 1, updated_at: null, modules: [{ id: 'other-mod', version: '1.0.0', name: '占位模组', kind: 'content', enabled: true, params: {}, provides: ['weapon:frost-nova'], undo: [], changed: [] }],
  }, null, 2))
  const conflict = await runModule(ws, 'add', { id: 'frost-nova' }, { deps: { runPreset } })
  assert.equal(conflict.ok, false)
  assert.equal(conflict.rolled_back, true)
  assert.match(conflict.text, /模组冲突：weapon:frost-nova 已经由已装的「other-mod」提供/)
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).weapons.length, 4)

  // --no-unity：只做内容校验 + 模组自带检查，跳过的回归不算失败
  const skipped = await runModule(ws, 'add', { id: 'hit-feedback' }, { skipUnity: true })
  assert.equal(skipped.ok, true, skipped.text)
  assert.equal(skipped.skipped_unity, true)
  const regStep = skipped.steps.find(s => s.step === 'regression')
  assert.equal(regStep.skipped, true)
  assert.match(regStep.detail, /按参数跳过了 Unity 检查和打包/)
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).fx.sound, true)

  // 底板不匹配：格子肉鸽底板装不了幸存者的模组
  const gridWs = tempDir('gh-module-grid-')
  initDemo(gridWs)
  scaffoldUnityProject(gridWs, { template: 'grid' })
  assert.equal(detectWorkspaceTemplate(gridWs), 'grid')
  const wrongTpl = await runModule(gridWs, 'add', { id: 'frost-nova' }, { deps: { runPreset } })
  assert.equal(wrongTpl.ok, false)
  assert.equal(wrongTpl.rolled_back, true)
  assert.match(wrongTpl.text, /只适用于割草幸存者底板，当前底板是格子肉鸽（grid）/)

  // 参数校验失败也走回滚，不改文件
  const badParams = await runModule(ws, 'add', { id: 'poison-shroom', params: { hp: 1 } }, { deps: { runPreset } })
  assert.equal(badParams.ok, false)
  assert.equal(badParams.rolled_back, true)
  assert.match(badParams.text, /参数 hp 不能小于 4/)
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).enemies.length, 4)
})

test('module CLI: list/info/add/configure/disable/enable/remove work end-to-end with --no-unity', () => {
  const { ws, file } = makeSurvivorWorkspace()
  const original = JSON.parse(fs.readFileSync(file, 'utf8'))
  const run = (...args) => spawnSync(process.execPath, [CLI_PATH, 'module', ...args, '--workspace', ws], { encoding: 'utf8' })
  const help = spawnSync(process.execPath, [CLI_PATH, 'help'], { encoding: 'utf8' })
  assert.match(help.stdout, /game-harness module list/)
  assert.match(help.stdout, /game-harness module add <id>/)

  const listJson = run('list', '--json')
  assert.equal(listJson.status, 0, listJson.stderr)
  const listed = JSON.parse(listJson.stdout)
  assert.equal(listed.length, 7)
  assert.equal(listed.every(row => row.installed === false), true)
  const listText = run('list')
  assert.equal(listText.status, 0)
  assert.match(listText.stdout, /可用模组/)
  assert.match(listText.stdout, /共 7 个模组/)

  const info = run('info', 'frost-nova')
  assert.equal(info.status, 0, info.stderr)
  assert.match(info.stdout, /新武器：霜冻新星/)
  const infoJson = JSON.parse(run('info', 'frost-nova', '--json').stdout)
  assert.equal(infoJson.id, 'frost-nova')
  assert.equal(infoJson.kind, 'content')
  assert.equal(infoJson.installed, false)

  const add = run('add', 'frost-nova', '--json', '{"damage":11,"count":4}', '--no-unity')
  assert.equal(add.status, 0, add.stdout + add.stderr)
  assert.match(add.stdout, /装模组：成功 · 新武器：霜冻新星（frost-nova）/)
  assert.match(add.stdout, /– 跑全套检查和打包：按参数跳过了 Unity 检查和打包/)
  let content = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.equal(content.weapons.find(w => w.id === 'frost-nova').damage, 11)
  assert.equal(content.weapons.find(w => w.id === 'frost-nova').count, 4)
  assert.equal(content.upgrades.find(u => u.id === 'unlock-frost-nova').description, '4 发扇形冰弹，能穿透 5 只怪')

  const dup = run('add', 'frost-nova', '--no-unity')
  assert.notEqual(dup.status, 0)
  assert.match(dup.stdout + dup.stderr, /已经装过了/)
  assert.equal(run('add', 'nope', '--no-unity').status, 1)
  assert.notEqual(run('add', 'frost-nova', '--json', '{oops', '--no-unity').status, 0)
  assert.notEqual(run('add', 'frost-nova', '--json', '[1,2]', '--no-unity').status, 0)

  const cfg = run('configure', 'frost-nova', '--json', '{"count":6}', '--no-unity')
  assert.equal(cfg.status, 0, cfg.stdout + cfg.stderr)
  assert.match(cfg.stdout, /调模组参数：成功/)
  content = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.equal(content.weapons.find(w => w.id === 'frost-nova').count, 6)
  assert.equal(content.weapons.find(w => w.id === 'frost-nova').damage, 11, '没传的参数保持上次的值')

  const disabled = run('disable', 'frost-nova', '--no-unity')
  assert.equal(disabled.status, 0, disabled.stdout + disabled.stderr)
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).weapons.length, 4)
  const enabled = run('enable', 'frost-nova', '--no-unity')
  assert.equal(enabled.status, 0, enabled.stdout + enabled.stderr)
  content = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.equal(content.weapons.find(w => w.id === 'frost-nova').count, 6)

  const removed = run('remove', 'frost-nova', '--no-unity')
  assert.equal(removed.status, 0, removed.stdout + removed.stderr)
  assert.match(removed.stdout, /卸模组：成功 · 新武器：霜冻新星（frost-nova）/)
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), original, '装上再卸下之后内容必须和最初完全一样')
  assert.equal(readModuleLedger(ws).modules.length, 0)
  const versions = listVersions(ws)
  assert.equal(versions[versions.length - 1].title, '卸下模组：新武器：霜冻新星')
  const afterList = JSON.parse(run('list', '--json').stdout)
  assert.equal(afterList.every(row => row.installed === false), true)
})

test('module code contract: manifest validates kind code ops, write_file creates or rejects target safely', () => {
  const base = {
    id: 'demo-code', name: '演示代码', description: '演示代码型模组', kind: 'code', applies_to: { template: 'survivor' }, version: '1.0.0',
    requires: { harness: '>=0.7.23', template: '>=1.0.0' }, paramsSchema: { type: 'object', properties: { n: { type: 'integer', default: 3 } } },
    conflicts: [], provides: [], uninstall: { strategy: 'reverse-effects' },
    effects: [{ op: 'write_file', from: 'files/hello.cs', to: 'UnityProject/Assets/Game/Runtime/Hello.cs' }],
  }
  assert.deepEqual(validateModuleManifest(base, 'demo-code'), [])
  assert.ok(validateModuleManifest({ ...base, kind: 'content' }).some(line => line.includes('kind 为 "code"')))
  assert.ok(validateModuleManifest({ ...base, effects: [{ op: 'write_file', from: 'files/a.exe', to: 'UnityProject/Assets/Game/Runtime/hello.exe' }] }).some(line => line.includes('扩展名只能是')))
  assert.ok(validateModuleManifest({ ...base, effects: [{ op: 'write_file', from: 'files/a.cs', to: 'UnityProject/Assets/Other/hello.cs' }] }).some(line => line.includes('只能指向 UnityProject/Assets/Game/')))
  assert.ok(validateModuleManifest({ ...base, effects: [{ op: 'patch_text', file: 'UnityProject/Assets/Game/Runtime/Hello.cs', find: 'x', replace: 'x' }] }).some(line => line.includes('replace 和 find 相同')))
  assert.ok(validateModuleManifest({ ...base, effects: [{ op: 'patch_text', file: 'C:/temp/x.cs', find: 'x', replace: 'y' }] }).some(line => line.includes('相对路径')))

  const ws = tempDir('gh-code-write-')
  initDemo(ws)
  const modDir = tempDir('gh-code-mod-')
  fs.mkdirSync(path.join(modDir, 'files'), { recursive: true })
  fs.writeFileSync(path.join(modDir, 'files', 'hello.cs'), '// hello {{n}}\n', 'utf8')
  const mod = { id: 'demo-code', dir: modDir, manifest: base }
  const target = path.join(ws, 'UnityProject', 'Assets', 'Game', 'Runtime', 'Hello.cs')
  const applied = applyCodeEffects(ws, mod, { n: 7 })
  assert.equal(fs.readFileSync(target, 'utf8'), '// hello 7\n')
  assert.deepEqual(applied.files, ['UnityProject/Assets/Game/Runtime/Hello.cs'])
  assert.equal(applied.undo[0].op, 'delete-file')
  assert.throws(() => applyCodeEffects(ws, mod, { n: 7 }), /目标文件已存在，write_file 不能覆盖/)
  assert.equal(fs.readFileSync(target, 'utf8'), '// hello 7\n')
  undoCodeEffects(ws, applied.undo)
  assert.equal(fs.existsSync(target), false, '卸载要删掉 write_file 写的文件')
})

test('module code contract: patch_text requires exactly one anchor, renders params, and undo restores bytes or fails humanely', () => {
  const ws = tempDir('gh-code-patch-')
  initDemo(ws)
  const runtimeDir = path.join(ws, 'UnityProject', 'Assets', 'Game', 'Runtime')
  fs.mkdirSync(runtimeDir, { recursive: true })
  const file = path.join(runtimeDir, 'Demo.cs')
  const original = 'line1\r\n  KILL();\r\nline3\r\n'
  fs.writeFileSync(file, original, 'utf8')
  const makeManifest = (find) => ({
    id: 'demo-patch', name: '演示补丁', description: '演示 patch_text', kind: 'code', applies_to: { template: 'survivor' }, version: '1.0.0',
    requires: { harness: '>=0.7.23', template: '>=1.0.0' }, paramsSchema: { type: 'object', properties: { n: { type: 'integer', default: 10 } } },
    conflicts: [], provides: [], uninstall: { strategy: 'reverse-effects' },
    effects: [{ op: 'patch_text', file: 'UnityProject/Assets/Game/Runtime/Demo.cs', find, replace: '  KILL();\n  Heal({{n}});' }],
  })
  const modDir = tempDir('gh-code-patchmod-')
  let mod = { id: 'demo-patch', dir: modDir, manifest: makeManifest('  KILL();') }

  assert.throws(() => applyCodeEffects(ws, { ...mod, manifest: makeManifest('NOPE();') }, { n: 10 }), /锚点必须恰好出现 1 次（实际 0 次）/)
  assert.equal(fs.readFileSync(file, 'utf8'), original, '0 次锚点失败不能改文件')

  fs.writeFileSync(file, '  KILL();\n  KILL();\n', 'utf8')
  assert.throws(() => applyCodeEffects(ws, mod, { n: 10 }), /锚点必须恰好出现 1 次（实际 2 次）/)
  assert.equal(fs.readFileSync(file, 'utf8'), '  KILL();\n  KILL();\n', '2 次锚点失败不能改文件')

  fs.writeFileSync(file, original, 'utf8')
  const applied = applyCodeEffects(ws, mod, { n: 10 })
  assert.equal(fs.readFileSync(file, 'utf8'), 'line1\r\n  KILL();\n  Heal(10);\r\nline3\r\n')
  assert.equal(applied.undo[0].op, 'reverse-patch')
  undoCodeEffects(ws, applied.undo)
  assert.equal(fs.readFileSync(file, 'utf8'), original, '卸载后必须逐字节还原（含原换行）')

  const appliedAgain = applyCodeEffects(ws, mod, { n: 10 })
  const damaged = fs.readFileSync(file, 'utf8').replace('  Heal(10);', '  Heal(999);')
  fs.writeFileSync(file, damaged, 'utf8')
  assert.throws(() => undoCodeEffects(ws, appliedAgain.undo), error => error.code === 'MODULE_REVERSE_PATCH_MISSING' && /卸载失败/.test(error.message) && /可能被外部改动过/.test(error.message))
  assert.equal(fs.readFileSync(file, 'utf8'), damaged, '反向串找不到时不能静默破坏文件')
})

test('module code pipeline: add/configure/disable/enable/remove leave content untouched and restore source byte-for-byte', async () => {
  const { ws, file } = makeSurvivorWorkspace()
  const contentBefore = fs.readFileSync(file)
  const sourceFile = path.join(ws, 'UnityProject', 'Assets', 'Game', 'Runtime', 'SurvivorRun.cs')
  const sourceBefore = fs.readFileSync(sourceFile)
  const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')
  const sourceHash = sha256(sourceBefore)

  const added = await runModule(ws, 'add', { id: 'survivor-kill-heal', params: { n: 10 } }, { skipUnity: true })
  assert.equal(added.ok, true, added.text)
  assert.equal(added.version_seq, 1)
  assert.match(added.text, /修改 UnityProject\/Assets\/Game\/Runtime\/SurvivorRun\.cs/)
  assert.equal(fs.readFileSync(file).equals(contentBefore), true, '代码型模组不该重写内容文件')
  const patched = fs.readFileSync(sourceFile, 'utf8')
  assert.ok(patched.includes('if (Kills % 10 == 0)'))
  assert.equal(patched.includes('{{n}}'), false)
  let ledger = readModuleLedger(ws)
  assert.equal(ledger.modules.length, 1)
  assert.deepEqual(ledger.modules[0].code_files, ['UnityProject/Assets/Game/Runtime/SurvivorRun.cs'])
  assert.equal(ledger.modules[0].undo[0].op, 'reverse-patch')
  assert.deepEqual(listVersions(ws)[0].summary, ['每击杀 10 只敌人回 1 点血（改的是 SurvivorRun.cs 的击杀结算）'])

  const configured = await runModule(ws, 'configure', { id: 'survivor-kill-heal', params: { n: 50 } }, { skipUnity: true })
  assert.equal(configured.ok, true, configured.text)
  const reconfigured = fs.readFileSync(sourceFile, 'utf8')
  assert.ok(reconfigured.includes('if (Kills % 50 == 0)'))
  assert.equal(reconfigured.includes('Kills % 10 == 0'), false, '调参数不能叠加第二次补丁')
  assert.equal(fs.readFileSync(file).equals(contentBefore), true)

  const disabled = await runModule(ws, 'disable', { id: 'survivor-kill-heal' }, { skipUnity: true })
  assert.equal(disabled.ok, true, disabled.text)
  assert.equal(sha256(fs.readFileSync(sourceFile)), sourceHash, '停用后源码逐字节还原')
  assert.equal(readModuleLedger(ws).modules[0].enabled, false)

  const enabled = await runModule(ws, 'enable', { id: 'survivor-kill-heal' }, { skipUnity: true })
  assert.equal(enabled.ok, true, enabled.text)
  assert.ok(fs.readFileSync(sourceFile, 'utf8').includes('if (Kills % 50 == 0)'))

  const removed = await runModule(ws, 'remove', { id: 'survivor-kill-heal' }, { skipUnity: true })
  assert.equal(removed.ok, true, removed.text)
  assert.equal(sha256(fs.readFileSync(sourceFile)), sourceHash, '卸载后源码与安装前逐字节一致')
  assert.equal(fs.readFileSync(sourceFile).equals(sourceBefore), true)
  assert.equal(fs.readFileSync(file).equals(contentBefore), true)
  assert.equal(readModuleLedger(ws).modules.length, 0)
  assert.equal(listVersions(ws).length, 5)
  assert.equal(listVersions(ws)[4].title, '卸下模组：击杀回血')
})

test('module code pipeline: anchor failure rolls back workspace and never writes a version or ledger entry', async () => {
  const { ws, file } = makeSurvivorWorkspace()
  const sourceFile = path.join(ws, 'UnityProject', 'Assets', 'Game', 'Runtime', 'SurvivorRun.cs')
  const original = fs.readFileSync(sourceFile, 'utf8')
  const doubled = original.replace('                Kills++;', '                Kills++;\n                Kills++;')
  fs.writeFileSync(sourceFile, doubled, 'utf8')
  const broken = fs.readFileSync(sourceFile)
  const report = await runModule(ws, 'add', { id: 'survivor-kill-heal' }, { skipUnity: true })
  assert.equal(report.ok, false)
  assert.equal(report.rolled_back, true)
  assert.match(report.text, /锚点必须恰好出现 1 次（实际 2 次）/)
  assert.equal(fs.readFileSync(sourceFile).equals(broken), true, '失败回滚到操作前状态，不留下半截补丁')
  assert.equal(readModuleLedger(ws).modules.length, 0)
  assert.equal(listVersions(ws).length, 0)
  assert.equal(fs.existsSync(file), true)
})

test('module code conflicts and template gate: overlap rejected; tower install writes no game files', async () => {
  const { ws } = makeSurvivorWorkspace()
  const sourceFile = path.join(ws, 'UnityProject', 'Assets', 'Game', 'Runtime', 'SurvivorRun.cs')
  const sourceBefore = fs.readFileSync(sourceFile)
  const ledgerFile = path.join(ws, '.game-harness', 'modules.json')
  fs.mkdirSync(path.dirname(ledgerFile), { recursive: true })
  fs.writeFileSync(ledgerFile, JSON.stringify({
    schema: 1,
    updated_at: null,
    modules: [{ id: 'other-code-mod', name: '别的代码模组', kind: 'code', enabled: true, params: {}, provides: [], undo: [], code_files: ['UnityProject/Assets/Game/Runtime/SurvivorRun.cs'] }],
  }, null, 2), 'utf8')
  const conflict = await runModule(ws, 'add', { id: 'survivor-kill-heal' }, { skipUnity: true })
  assert.equal(conflict.ok, false)
  assert.equal(conflict.rolled_back, true)
  assert.match(conflict.text, /模组冲突：文件 UnityProject\/Assets\/Game\/Runtime\/SurvivorRun\.cs 已经被已装的「other-code-mod」占用/)
  assert.equal(fs.readFileSync(sourceFile).equals(sourceBefore), true)
  assert.equal(readModuleLedger(ws).modules.length, 1)

  const towerWs = tempDir('gh-module-tower-')
  initDemo(towerWs)
  scaffoldUnityProject(towerWs, { template: 'tower' })
  const hashTree = (root) => {
    const rows = []
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) walk(full)
        else rows.push(`${path.relative(root, full).replace(/\\/g, '/')}:${createHash('sha256').update(fs.readFileSync(full)).digest('hex')}`)
      }
    }
    walk(root)
    return rows.sort().join('\n')
  }
  const gameRoot = path.join(towerWs, 'UnityProject', 'Assets', 'Game')
  const before = hashTree(gameRoot)
  const towerReport = await runModule(towerWs, 'add', { id: 'survivor-kill-heal' }, { skipUnity: true })
  assert.equal(towerReport.ok, false)
  assert.equal(towerReport.rolled_back, true)
  assert.match(towerReport.text, /只适用于割草幸存者底板/)
  assert.equal(hashTree(gameRoot), before, '塔防底板安装幸存者代码模组不能写任何 Unity 游戏文件')
  assert.equal(fs.existsSync(path.join(gameRoot, 'Runtime', 'SurvivorRun.cs')), false)
  assert.equal(fs.existsSync(path.join(towerWs, '.game-harness', 'modules.json')), false)
})

test('wish rules: AGENTS rules + scope card + studio wish pool copy are in place, REA stays optional and out of newcomer paths', async () => {
  const ws = tempDir('gh-wish-ws-')
  initDemo(ws)
  const agents = fs.readFileSync(path.join(ws, 'AGENTS.md'), 'utf8')
  for (const fragment of ['今天就能做', '能做但要等或有代价', '第一版不做', '本地双人', '开场镜头', '一张图一个场景', '许愿池', '今天做 / 以后做 / 换个做法', 'WIP = 1', '开局先问 3 个问题', '最像哪款游戏', '10 分钟里想玩到什么', '哪件事最不能少', '第一版做什么', '不做什么', '怎么算完成', '大概几分钟能玩']) {
    assert.ok(agents.includes(fragment), 'AGENTS.md 缺少：' + fragment)
  }
  assert.ok(agents.includes('既不说“都能做”，也不说“做不了”'))
  const scope = fs.readFileSync(path.join(ws, 'docs', 'design', 'SCOPE.md'), 'utf8')
  for (const fragment of ['人话范围卡', '第一版做什么', '不做什么', '怎么算完成', '大概几分钟能玩', '许愿池', '今天做', '以后做', '换个做法', 'WIP = 1']) {
    assert.ok(scope.includes(fragment), 'SCOPE.md 缺少：' + fragment)
  }
  const studio = await startStudio(ws, { open: false })
  try {
    const html = await (await fetch(studio.url)).text()
    for (const text of ['许愿池', '今天做', '以后做', '换个做法', '本地双人', '一张图一个场景', '最像哪款游戏', '第一版做什么']) {
      assert.ok(html.includes(text), 'studio 页面缺少：' + text)
    }
    assert.doesNotMatch(html, STUDIO_BANNED)
    assert.doesNotMatch(html, /\bG[0-5]\b/)
  } finally {
    await studio.close()
  }
  // 铁律 10：REA 是可选高级功能，提示写清；文档挪去 docs/advanced/；新人入口不出现 REA
  const rea = fs.readFileSync(path.join(REPO_ROOT, 'lib', 'rea.mjs'), 'utf8')
  assert.ok(rea.includes('REA 是可选高级功能，未装或没网不影响其它功能'))
  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'docs', 'REFERENCE_STUDY.md')), false)
  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'docs', 'advanced', 'REFERENCE_STUDY.md')), true)
  for (const file of ['QUICKSTART.md', path.join('launcher', 'launcher-core.mjs'), path.join('lib', 'studio-page.mjs'), 'runtime/manifest.json']) {
    const text = fs.readFileSync(path.join(REPO_ROOT, file), 'utf8')
    assert.doesNotMatch(text, /reference-study|rea-analyze|REA 参考拆解/, file + ' 不应出现 REA 入口')
  }
  assert.equal(JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'runtime', 'manifest.json'), 'utf8')).rea_agents.preinstall, false)
})

// ===== 第 8 步：A 回退后 stale / 自动重建 / 试玩拦截 =====

function writePreviewPng(ws, rel, mtimeMs) {
  const abs = path.resolve(ws, ...rel.split('/'))
  fs.mkdirSync(path.dirname(abs), { recursive: true })
  fs.writeFileSync(abs, Buffer.from('fake-png-bytes'))
  if (mtimeMs) { const d = new Date(mtimeMs); fs.utimesSync(abs, d, d) }
  return abs
}

function writeStudioExe(ws) {
  const exe = path.join(ws, 'UnityProject', 'Builds', 'Windows', 'GameHarness.exe')
  fs.mkdirSync(path.dirname(exe), { recursive: true })
  fs.writeFileSync(exe, 'fake-exe')
  return exe
}

test('studio: restore marks build/tests/shots stale, records restores entry, blocks launch and reports rebuild reason', async () => {
  const ws = tempDir()
  initDemo(ws)
  writeStudioExe(ws)
  const oldPng = writePreviewPng(ws, '.game-harness/previews/old.png', Date.now() - 120000)
  const snap = createSnapshot(ws, { reason: '测试回退', summary: '第一份' })
  const passedAt = new Date(Date.now() - 60000).toISOString()
  writeFakeJob(ws, { id: 'job-old-tests', preset: 'unity_editmode_tests', label: 'EditMode 测试', status: 'passed', started_at: passedAt, finished_at: passedAt, tests: { total: 14, passed: 14, failed: 0, result: 'Passed' } })
  writeFakeJob(ws, { id: 'job-old-build', preset: 'unity_build_windows', label: 'Windows 打包', status: 'passed', started_at: passedAt, finished_at: passedAt })
  const studio = await startStudio(ws, { open: false })
  try {
    let st = (await fetchJson(studio.url + 'api/state')).data
    assert.equal(st.stale.build, false)
    assert.equal(st.stale.tests, false)
    assert.equal(st.stale.shots, false)
    assert.ok(st.confidence.every(item => item.ok === true))
    await new Promise(resolve => setTimeout(resolve, 25))
    const res = await fetchJson(studio.url + 'api/snapshots/restore', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ seq: snap.seq }) })
    assert.equal(res.status, 200)
    assert.equal(res.data.ok, true)
    assert.equal(res.data.rebuild_job_id, null)
    assert.match(res.data.rebuild_reason, /工程目录不完整|没找到 Unity/)
    assert.match(res.data.message, /已经回到第 1 版/)
    assert.match(res.data.message, /不会丢/)
    const saved = JSON.parse(fs.readFileSync(path.join(ws, '.game-harness', 'snapshots.json'), 'utf8'))
    const entry = saved.restores[saved.restores.length - 1]
    assert.equal(entry.seq, snap.seq)
    assert.equal(entry.before_seq, 2)
    assert.equal(typeof entry.at, 'string')
    assert.ok(entry.at_ms > 0)
    assert.equal(lastRestoreAt(ws), Math.max(...saved.restores.map(item => item.at_ms)))
    st = (await fetchJson(studio.url + 'api/state')).data
    assert.equal(st.last_restore_at, entry.at_ms)
    assert.equal(st.stale.build, true)
    assert.equal(st.stale.tests, true)
    assert.equal(st.stale.shots, true)
    assert.ok(st.confidence.every(item => item.ok === false))
    const launch = await fetchJson(studio.url + 'api/launch', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
    assert.equal(launch.status, 409)
    assert.equal(launch.data.ok, false)
    assert.match(launch.data.message, /请先重新打包/)
    assert.equal(launch.data.stale.build, true)
    // 截图接口也不把回退前的旧图当这一版的图
    const shot = await fetch(studio.url + 'api/shot?which=latest')
    assert.equal(shot.status, 404)
    assert.equal(fs.existsSync(oldPng), true, '旧截图文件不删，只是不再冒充这一版')
  } finally {
    await studio.close()
  }
})

test('studio: fresh build, tests and screenshot after restore clear all stale flags', async () => {
  const ws = tempDir()
  initDemo(ws)
  writeStudioExe(ws)
  const snap = createSnapshot(ws, { reason: '测试', summary: '第一份' })
  restoreSnapshot(ws, snap.seq)
  assert.ok(lastRestoreAt(ws) > 0)
  await new Promise(resolve => setTimeout(resolve, 25))
  const now = new Date(Date.now() + 1000).toISOString()
  writeFakeJob(ws, { id: 'job-new-tests', preset: 'unity_editmode_tests', label: 'EditMode 测试', status: 'passed', started_at: now, finished_at: now, tests: { total: 14, passed: 14, failed: 0, result: 'Passed' } })
  writeFakeJob(ws, { id: 'job-new-build', preset: 'unity_build_windows', label: 'Windows 打包', status: 'passed', started_at: now, finished_at: now })
  writePreviewPng(ws, '.game-harness/previews/new.png', Date.now() + 1000)
  const st = buildStudioState(ws, null)
  assert.equal(st.stale.build, false)
  assert.equal(st.stale.tests, false)
  assert.equal(st.stale.shots, false)
  assert.ok(st.confidence.every(item => item.ok === true))
  assert.equal(st.stage.index, 1)
})

test('studio: restore target never falls back to an arbitrary snapshot', () => {
  assert.equal(computeRestoreTarget([], []), null)
  assert.equal(computeRestoreTarget([{ seq: 1, snapshot_id: 1 }], [{ seq: 1 }, { seq: 2 }]), null)
  assert.equal(computeRestoreTarget([{ seq: 1, snapshot_id: 9 }, { seq: 2, snapshot_id: 2 }], [{ seq: 1 }, { seq: 2 }]), null)
  assert.equal(computeRestoreTarget([{ seq: 1, snapshot_id: 1 }, { seq: 2, snapshot_id: 2 }], [{ seq: 2 }]), null, '上一版对应快照不存在时返回 null，不拿第二份快照兜底')
  const two = computeRestoreTarget([{ seq: 1, snapshot_id: 1 }, { seq: 2, snapshot_id: 2 }], [{ seq: 1 }, { seq: 2 }])
  assert.deepEqual(two, { seq: 1, label: '第 1 版' })
  const three = computeRestoreTarget([{ seq: 1, snapshot_id: 1 }, { seq: 2, snapshot_id: 2 }, { seq: 3, snapshot_id: 3 }], [{ seq: 1 }, { seq: 2 }, { seq: 3 }])
  assert.deepEqual(three, { seq: 2, label: '第 2 版' })
})

test('studio: rebuild service turns passed build job into screenshot bound to current version, failed job into plain error', async () => {
  const ws = tempDir()
  initDemo(ws)
  await addVersion(ws, { title: '第一版：能玩', summary: ['能玩'] })
  writeStudioExe(ws)
  const now = new Date().toISOString()
  writeFakeJob(ws, { id: 'job-rebuildok-0001', preset: 'unity_build_windows', label: '重新打包', status: 'passed', started_at: now, finished_at: now })
  const dir = path.join(ws, '.game-harness', 'studio')
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'rebuild.json'), JSON.stringify({ job_id: 'job-rebuildok-0001', status: 'running', done: false, error: null, shot: null }))
  let shots = 0
  const rec = await serviceRebuild(ws, { deps: { captureShot: async (rel) => { shots += 1; writePreviewPng(ws, rel, Date.now()); return { ok: true, file: rel, detail: '截图已存到 ' + rel } } } })
  assert.equal(shots, 1)
  assert.equal(rec.status, 'passed')
  assert.equal(rec.done, true)
  assert.match(rec.shot, /\.game-harness\/previews\/survivor-rebuild-.+\.png/)
  const idx = readPreviewIndex(ws)
  assert.equal(idx.length, 1)
  assert.equal(idx[0].file, rec.shot)
  assert.equal(idx[0].version_seq, 1)
  // 再次调用不会重复截图
  await serviceRebuild(ws, { deps: { captureShot: async () => { shots += 1; return { ok: false } } } })
  assert.equal(shots, 1)
  // 失败任务给人话
  writeFakeJob(ws, { id: 'job-rebuildbad-0002', preset: 'unity_build_windows', label: '重新打包', status: 'failed', started_at: now, finished_at: now })
  fs.writeFileSync(path.join(dir, 'rebuild.json'), JSON.stringify({ job_id: 'job-rebuildbad-0002', status: 'running', done: false, error: null, shot: null }))
  const bad = await serviceRebuild(ws)
  assert.equal(bad.status, 'failed')
  assert.equal(bad.done, true)
  assert.equal(bad.error, '打包任务没成功')
  const st = buildStudioState(ws, null)
  assert.equal(st.stale.build, false)
  assert.match(st.error.human, /重新打包没成功/)
  assert.match(st.error.detail, /job-rebuildbad-0002/)
  assert.match(st.rebuild.error, /打包任务没成功/)
})

test('studio: /api/shot hides screenshots older than restore and serves fresh ones', async () => {
  const ws = tempDir()
  initDemo(ws)
  writeStudioExe(ws)
  await addVersion(ws, { title: '第一版', summary: ['能玩'] })
  const snap = createSnapshot(ws, { reason: '回退用', summary: '完整状态' })
  writePreviewPng(ws, '.game-harness/previews/v1.png', Date.now() - 60000)
  recordPreview(ws, { file: '.game-harness/previews/v1.png', version_seq: 1, snapshot_seq: snap.seq, created_at: '2026-12-20T00:00:00.000Z' })
  const studio = await startStudio(ws, { open: false })
  try {
    let res = await fetch(studio.url + 'api/shot?which=latest')
    assert.equal(res.status, 200)
    let state = (await fetchJson(studio.url + 'api/state')).data
    assert.equal(state.version_number, 1)
    await new Promise(resolve => setTimeout(resolve, 25))
    const restore = await fetchJson(studio.url + 'api/snapshots/restore', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ seq: snap.seq }) })
    assert.equal(restore.status, 200)
    res = await fetch(studio.url + 'api/shot?which=latest')
    assert.equal(res.status, 404)
    writePreviewPng(ws, '.game-harness/previews/v1.png', Date.now() + 1000)
    recordPreview(ws, { file: '.game-harness/previews/v1.png', version_seq: 1, snapshot_seq: snap.seq, created_at: new Date().toISOString() })
    res = await fetch(studio.url + 'api/shot?which=latest')
    assert.equal(res.status, 200)
    state = (await fetchJson(studio.url + 'api/state')).data
    assert.equal(state.stale.shots, false)
  } finally {
    await studio.close()
  }
})

// ===== 第 8 步：D 固定阶段规则 + 截图归属 =====

test('studio: stage rules use fixed thresholds and never skip the playable baseline', () => {
  const p = { gates: [] }
  const all = { compileOk: true, testsOk: true, buildOk: true, contentCount: 27, enabledModules: 0, goodPlaytests: 0 }
  assert.equal(computeStage(p, {}).index, 0)
  assert.equal(computeStage(p, { ...all, testsOk: false, contentCount: 40 }).index, 0, '没跑通测试不能跳过第 1 阶段')
  assert.equal(computeStage(p, { ...all, buildOk: false, goodPlaytests: 5 }).index, 0, '没打包不能跳过第 1 阶段')
  assert.equal(computeStage(p, all).index, 1)
  assert.equal(computeStage(p, { ...all, contentCount: 30 }).index, 2)
  assert.equal(computeStage(p, { ...all, enabledModules: 1 }).index, 2)
  assert.equal(computeStage(p, { ...all, goodPlaytests: 2, contentCount: 30 }).index, 2)
  assert.equal(computeStage(p, { ...all, contentCount: 30, goodPlaytests: 3 }).index, 3)
  const g4 = { gates: [{ id: 'G4', status: 'passed' }] }
  assert.equal(computeStage(g4, all).index, 2)
  const g2g3 = { gates: [{ id: 'G2', status: 'passed' }, { id: 'G3', status: 'passed' }] }
  assert.equal(computeStage(g2g3, all).index, 1, 'G2/G3 快照不能顶替真实达标')
  const g3 = { gates: [{ id: 'G3', status: 'passed' }] }
  assert.equal(computeStage(g3, { ...all, contentCount: 30 }).index, 3)
  const g5 = { gates: [{ id: 'G5', status: 'passed' }] }
  assert.equal(computeStage(g5, all).index, 4)
  const s2 = computeStage(p, all)
  assert.deepEqual(s2.stages.length, 5)
  assert.equal(s2.label, s2.stages[1])
})

test('studio: content 30 or one module reaches stage 2; 27 without modules stays at stage 1', async () => {
  const ws = tempDir()
  initDemo(ws)
  scaffoldUnityProject(ws, { template: 'survivor' })
  writeStudioExe(ws)
  const now = new Date().toISOString()
  writeFakeJob(ws, { id: 'job-stage-tests', preset: 'unity_editmode_tests', label: 'EditMode 测试', status: 'passed', started_at: now, finished_at: now, tests: { total: 14, passed: 14, failed: 0, result: 'Passed' } })
  writeFakeJob(ws, { id: 'job-stage-build', preset: 'unity_build_windows', label: 'Windows 打包', status: 'passed', started_at: now, finished_at: now })
  const contentFile = path.join(ws, 'UnityProject', 'Assets', 'Game', 'Resources', 'survivor-content.json')
  const original = fs.readFileSync(contentFile, 'utf8')
  let st = buildStudioState(ws, null)
  assert.equal(st.stage.index, 1)
  assert.equal(st.facts.content_count, 27)

  const data = JSON.parse(original)
  for (const id of ['stage-a', 'stage-b', 'stage-c']) data.upgrades.push({ id, name: '测试强化-' + id, description: '所有武器伤害小幅提升', kind: 'damage_pct', value: 0.1, weaponId: '' })
  fs.writeFileSync(contentFile, JSON.stringify(data, null, 2) + '\n')
  st = buildStudioState(ws, null)
  assert.equal(st.facts.content_count, 30)
  assert.equal(st.stage.index, 2)

  fs.writeFileSync(contentFile, original)
  const added = await runModule(ws, 'add', { id: 'frost-nova' }, { skipUnity: true })
  assert.equal(added.ok, true, added.text)
  st = buildStudioState(ws, null)
  assert.equal(st.facts.content_count, 29)
  assert.equal(st.facts.enabled_modules, 1)
  assert.equal(st.stage.index, 2)

  fs.writeFileSync(contentFile, original)
  fs.rmSync(path.join(ws, '.game-harness', 'modules.json'), { force: true })
  st = buildStudioState(ws, null)
  assert.equal(st.facts.content_count, 27)
  assert.equal(st.facts.enabled_modules, 0)
  assert.equal(st.stage.index, 1)
})

test('studio: three good playtests for current version reach stage 3; stale version playtests do not count', async () => {
  const ws = tempDir()
  initDemo(ws)
  scaffoldUnityProject(ws, { template: 'survivor' })
  writeStudioExe(ws)
  await addVersion(ws, { title: '第一版', summary: ['能玩'] })
  const now = new Date().toISOString()
  writeFakeJob(ws, { id: 'job-p-tests', preset: 'unity_editmode_tests', label: 'EditMode 测试', status: 'passed', started_at: now, finished_at: now, tests: { total: 14, passed: 14, failed: 0, result: 'Passed' } })
  writeFakeJob(ws, { id: 'job-p-build', preset: 'unity_build_windows', label: 'Windows 打包', status: 'passed', started_at: now, finished_at: now })
  const contentFile = path.join(ws, 'UnityProject', 'Assets', 'Game', 'Resources', 'survivor-content.json')
  const data = JSON.parse(fs.readFileSync(contentFile, 'utf8'))
  for (const id of ['stage-a', 'stage-b', 'stage-c']) data.upgrades.push({ id, name: '测试强化-' + id, description: '所有武器伤害小幅提升', kind: 'damage_pct', value: 0.1, weaponId: '' })
  fs.writeFileSync(contentFile, JSON.stringify(data, null, 2) + '\n')
  recordPlaytest(ws, { seq: 1, fun: 4, minutes: 5 })
  recordPlaytest(ws, { seq: 1, fun: 5, minutes: 6 })
  let st = buildStudioState(ws, null)
  assert.equal(st.stage.index, 2)
  recordPlaytest(ws, { seq: 1, fun: 2, minutes: 5 })
  st = buildStudioState(ws, null)
  assert.equal(st.stage.index, 2, 'fun < 3 的试玩不算')
  recordPlaytest(ws, { seq: 1, fun: 3, minutes: 5 })
  st = buildStudioState(ws, null)
  assert.equal(st.stage.index, 3)
})

test('previews: index binds latest to current version and previous to the version before, regardless of file mtime', async () => {
  const ws = tempDir()
  initDemo(ws)
  await addVersion(ws, { title: '第一版', summary: ['一'] })
  await addVersion(ws, { title: '第二版', summary: ['二'] })
  // 故意把旧版文件 mtime 设得比新版新：仍然必须按 index 的版本归属来选
  writePreviewPng(ws, '.game-harness/previews/v2.png', Date.now() - 120000)
  writePreviewPng(ws, '.game-harness/previews/v1.png', Date.now() - 30000)
  writePreviewPng(ws, '.game-harness/previews/v1b.png', Date.now() - 20000)
  writePreviewPng(ws, '.game-harness/previews/unindexed.png', Date.now())
  recordPreview(ws, { file: '.game-harness/previews/v2.png', version_seq: 2, snapshot_seq: 2, created_at: '2026-12-20T03:00:00.000Z' })
  recordPreview(ws, { file: '.game-harness/previews/v1.png', version_seq: 1, snapshot_seq: 1, created_at: '2026-12-20T01:00:00.000Z' })
  recordPreview(ws, { file: '.game-harness/previews/v1b.png', version_seq: 1, snapshot_seq: 1, created_at: '2026-12-20T02:00:00.000Z' })
  const pick = selectStudioShots(ws, 2)
  assert.equal(pick.from_index, true)
  assert.equal(pick.latest.rel, '.game-harness/previews/v2.png')
  assert.equal(pick.latest.version_seq, 2)
  assert.equal(pick.previous.rel, '.game-harness/previews/v1b.png', '上一版取小于当前版本的最大版本号里最新一张')
  assert.equal(pick.previous.version_seq, 1)
  const none = selectStudioShots(ws, 3)
  assert.equal(none.latest, null, '当前版没有归属截图就返回 null，不拿别的版顶替')
  assert.equal(none.previous.rel, '.game-harness/previews/v2.png')
  assert.ok(pick.all.some(item => item.rel === '.game-harness/previews/unindexed.png'))
  // 没有 index 的老项目退回 mtime
  const plain = tempDir()
  initDemo(plain)
  writePreviewPng(plain, '.game-harness/previews/a.png', Date.now() - 10000)
  writePreviewPng(plain, '.game-harness/previews/b.png', Date.now())
  const fb = selectStudioShots(plain, 1)
  assert.equal(fb.from_index, false)
  assert.equal(fb.latest.rel, '.game-harness/previews/b.png')
  assert.equal(fb.previous.rel, '.game-harness/previews/a.png')
})

test('previews: version add rebinds previous-version screenshots taken after previous version; studio shot confidence matches latest', async () => {
  const ws = tempDir()
  initDemo(ws)
  await addVersion(ws, { title: '第一版', summary: ['一'] })
  await addVersion(ws, { title: '第二版', summary: ['二'] })
  await addVersion(ws, { title: '第三版', summary: ['三'] })
  const v3 = latestVersion(ws)
  writePreviewPng(ws, '.game-harness/previews/v3-new.png', Date.now() + 1000)
  recordPreview(ws, { file: '.game-harness/previews/v3-new.png', version_seq: 3, snapshot_seq: v3.snapshot_id, created_at: new Date(Date.parse(v3.created_at) + 5000).toISOString() })
  writePreviewPng(ws, '.game-harness/previews/v3-old.png', Date.now() + 1000)
  recordPreview(ws, { file: '.game-harness/previews/v3-old.png', version_seq: 3, snapshot_seq: 1, created_at: new Date(Date.parse(v3.created_at) - 5000).toISOString() })

  await addVersion(ws, { title: '第四版', summary: ['四'] })
  const idx = readPreviewIndex(ws)
  assert.equal(idx.find(item => item.file.endsWith('v3-new.png')).version_seq, 4, '上一版期间拍的截图改绑到新版本')
  assert.equal(idx.find(item => item.file.endsWith('v3-old.png')).version_seq, 3, '上一版之前拍的截图不改绑')
  const pick = selectStudioShots(ws, 4)
  assert.ok(pick.latest && pick.latest.rel.endsWith('v3-new.png'), '新版本 latest 非 null')
  let state = buildStudioState(ws, null)
  assert.ok(state.shots.latest, '画面区有图')
  assert.equal(state.confidence.find(item => item.key === 'shot').ok, true, '截图已看 ✓')

  const bare = tempDir()
  initDemo(bare)
  await addVersion(bare, { title: '第一版', summary: ['一'] })
  state = buildStudioState(bare, null)
  assert.equal(state.shots.latest, null)
  assert.equal(state.confidence.find(item => item.key === 'shot').ok, false, '无绑定截图时截图已看 ✗')
})

test('previews: successful intent and module screenshots are recorded in previews/index.json with version/snapshot ownership', async () => {
  const { ws } = makeSurvivorWorkspace()
  const shots = []
  const report = await runIntent(ws, 'tune_wave', { enemy: 'slime', at_second: 10, count: 2 }, {
    deps: {
      runPreset: async () => ({ ok: true, detail: '假跑通过' }),
      captureShot: async (rel) => { shots.push(rel); writePreviewPng(ws, rel, Date.now()); return { ok: true, detail: '截图已存到 ' + rel, file: rel } },
    },
  })
  assert.equal(report.ok, true, report.text)
  let idx = readPreviewIndex(ws)
  assert.equal(idx.length, 1)
  assert.equal(idx[0].file, shots[0])
  assert.equal(idx[0].version_seq, null)
  assert.equal(idx[0].snapshot_seq, 1)

  const moduleShots = []
  const add = await runModule(ws, 'add', { id: 'frost-nova' }, {
    deps: {
      runPreset: async () => ({ ok: true, detail: '假跑通过' }),
      captureShot: async (rel) => { moduleShots.push(rel); writePreviewPng(ws, rel, Date.now()); return { ok: true, detail: '截图已存到 ' + rel, file: rel } },
    },
  })
  assert.equal(add.ok, true, add.text)
  assert.equal(moduleShots.length, 1)
  assert.match(add.text, /截图：截图已存到/)
  idx = readPreviewIndex(ws)
  const hit = idx.find(item => item.file === moduleShots[0])
  assert.ok(hit, '模组截图要写进 index')
  assert.equal(hit.version_seq, 1)
  assert.equal(typeof hit.snapshot_seq, 'number')
})

// ===== 第 8 步：B 无头机器人矩阵模拟（schema 2）=====

function schema2Sim(overrides = {}) {
  const bots = overrides.bots || {
    idle: { runs: 10, wins: 0, win_rate: 0, death_second_median: 48.2, death_second_min: 13.4, death_second_max: 142.2 },
    normal: { runs: 10, wins: 5, win_rate: 0.5, death_second_median: 180, death_second_min: 50, death_second_max: 300 },
    skilled: { runs: 10, wins: 8, win_rate: 0.8, death_second_median: 300, death_second_min: 180, death_second_max: 300 },
  }
  const verdict = overrides.verdict || evaluateSimVerdict(bots)
  return {
    schema: 2,
    created_at: '2026-12-24T02:00:00Z',
    content_id: 'survivor-default',
    content_hash: overrides.content_hash || 'a'.repeat(64),
    source_hash: overrides.source_hash || 'c'.repeat(64),
    duration_seconds: 300,
    dt: 0.016667,
    seeds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    bots,
    wave_survival: [
      { index: 1, start_second: 0, end_second: 60, enemy_id: 'slime', idle: 0.5, normal: 0.9, skilled: 1 },
      { index: 2, start_second: 45, end_second: 130, enemy_id: 'bat', idle: 0, normal: 0.7, skilled: 0.9 },
    ],
    verdict,
    results_hash: overrides.results_hash || 'b'.repeat(64),
  }
}

function parseZipEntries(buffer) {
  let eocd = -1
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65557); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { eocd = i; break }
  }
  assert.ok(eocd >= 0, 'zip 里应有 EOCD')
  const count = buffer.readUInt16LE(eocd + 10)
  const cdOffset = buffer.readUInt32LE(eocd + 16)
  const entries = new Map()
  let cursor = cdOffset
  for (let i = 0; i < count; i++) {
    assert.equal(buffer.readUInt32LE(cursor), 0x02014b50)
    const flags = buffer.readUInt16LE(cursor + 8)
    const method = buffer.readUInt16LE(cursor + 10)
    const crc = buffer.readUInt32LE(cursor + 16)
    const compSize = buffer.readUInt32LE(cursor + 20)
    const size = buffer.readUInt32LE(cursor + 24)
    const nameLen = buffer.readUInt16LE(cursor + 28)
    const extraLen = buffer.readUInt16LE(cursor + 30)
    const commentLen = buffer.readUInt16LE(cursor + 32)
    const localOffset = buffer.readUInt32LE(cursor + 42)
    const name = buffer.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf8')
    assert.equal(buffer.readUInt32LE(localOffset), 0x04034b50)
    const localNameLen = buffer.readUInt16LE(localOffset + 26)
    const localExtraLen = buffer.readUInt16LE(localOffset + 28)
    const start = localOffset + 30 + localNameLen + localExtraLen
    const raw = buffer.subarray(start, start + compSize)
    const data = method === 8 ? zlib.inflateRawSync(raw) : Buffer.from(raw)
    assert.equal(data.length, size)
    assert.equal(crc32(data), crc)
    entries.set(name, { data, flags, method })
    cursor += 46 + nameLen + extraLen + commentLen
  }
  return entries
}

test('sim: schema 2 reader/formatter, thresholds, fresh check and headless runner contract', async () => {
  const { ws, file: contentFile } = makeSurvivorWorkspace()
  const contentHash = simContentHash(ws)
  assert.match(contentHash, /^[0-9a-f]{64}$/)
  assert.equal(readSimResult(ws), null)

  // 门槛纯函数：通过 + 边界值 + 每条不达标规则
  assert.deepEqual(evaluateSimVerdict(schema2Sim().bots), { pass: true, failed_rules: [] })
  const boundary = evaluateSimVerdict({
    idle: { runs: 10, wins: 0, win_rate: 0, death_second_median: 20, death_second_min: 20, death_second_max: 20 },
    normal: { runs: 10, wins: 2, win_rate: 0.2, death_second_median: 120, death_second_min: 120, death_second_max: 120 },
    skilled: { runs: 10, wins: 6, win_rate: 0.6, death_second_median: 300, death_second_min: 300, death_second_max: 300 },
  })
  assert.equal(boundary.pass, true)
  const upper = evaluateSimVerdict({
    idle: { runs: 10, wins: 0, win_rate: 0, death_second_median: 90, death_second_min: 90, death_second_max: 90 },
    normal: { runs: 10, wins: 8, win_rate: 0.8, death_second_median: 300, death_second_min: 300, death_second_max: 300 },
    skilled: { runs: 10, wins: 10, win_rate: 1, death_second_median: 300, death_second_min: 300, death_second_max: 300 },
  })
  assert.equal(upper.pass, true)
  const failed = evaluateSimVerdict({
    idle: { runs: 10, wins: 0, win_rate: 0, death_second_median: 10, death_second_min: 9, death_second_max: 11 },
    normal: { runs: 10, wins: 10, win_rate: 1, death_second_median: 90, death_second_min: 80, death_second_max: 300 },
    skilled: { runs: 10, wins: 2, win_rate: 0.2, death_second_median: 40, death_second_min: 30, death_second_max: 300 },
  })
  assert.equal(failed.pass, false)
  assert.equal(failed.failed_rules.length, 4)
  assert.match(failed.failed_rules[0], /idle 死亡中位 10\.0 秒不在 20–90 秒/)
  assert.match(failed.failed_rules[1], /normal 胜率 1\.00 不在 0\.2–0\.8/)
  assert.match(failed.failed_rules[2], /normal 死亡中位 90\.0 秒低于 120 秒/)
  assert.match(failed.failed_rules[3], /skilled 胜率 0\.20 低于 0\.6/)
  // 只失败一条时只写那一条
  const oneFail = evaluateSimVerdict({
    idle: { runs: 10, wins: 0, win_rate: 0, death_second_median: 50, death_second_min: 30, death_second_max: 60 },
    normal: { runs: 10, wins: 9, win_rate: 0.9, death_second_median: 300, death_second_min: 60, death_second_max: 300 },
    skilled: { runs: 10, wins: 10, win_rate: 1, death_second_median: 300, death_second_min: 300, death_second_max: 300 },
  })
  assert.deepEqual(oneFail.failed_rules, ['normal 胜率 0.90 不在 0.2–0.8'])

  // 读 / 格式 / fresh
  const sample = schema2Sim({ content_hash: contentHash, source_hash: simSourceHash(ws) })
  assert.deepEqual(validateSimResult(sample), sample)
  const simFile = path.join(ws, '.game-harness', 'sim', 'latest.json')
  fs.mkdirSync(path.dirname(simFile), { recursive: true })
  fs.writeFileSync(simFile, JSON.stringify(sample))
  const got = readSimResult(ws)
  assert.equal(got.schema, 2)
  assert.equal(got.bots.normal.win_rate, 0.5)
  assert.equal(simIsFresh(got, ws), true)
  assert.equal(simSourceHash(ws), sample.source_hash)
  // 规则层源码改 1 个字节 → fresh=false；改回 → true
  const runtimeCs = path.join(ws, 'UnityProject', 'Assets', 'Game', 'Runtime', 'SurvivorRun.cs')
  const runtimeBytes = fs.readFileSync(runtimeCs)
  fs.writeFileSync(runtimeCs, Buffer.concat([runtimeBytes, Buffer.from(' ')]))
  assert.equal(simIsFresh(got, ws), false)
  fs.writeFileSync(runtimeCs, runtimeBytes)
  assert.equal(simIsFresh(got, ws), true)
  // 缺 source_hash 的旧结果仍可读，但 fresh 必为 false
  const legacy = schema2Sim({ content_hash: contentHash })
  delete legacy.source_hash
  fs.writeFileSync(simFile, JSON.stringify(legacy))
  const legacyGot = readSimResult(ws)
  assert.equal(legacyGot.schema, 2)
  assert.equal(simIsFresh(legacyGot, ws), false)
  assert.match(formatSimResult(legacyGot, ws), /已过期（内容或代码改过了，需要重跑）/)
  fs.writeFileSync(simFile, JSON.stringify(sample))
  assert.equal(simIsFresh(readSimResult(ws), ws), true)
  const text = formatSimResult(got, ws)
  assert.match(text, /机器人试跑：达标 · 对应当前内容/)
  assert.match(text, /idle：胜 0\/10（0%） · 死亡中位 48\.2 秒/)
  assert.match(text, /normal：胜 5\/10（50%）/)
  assert.match(text, /skilled：胜 8\/10（80%）/)
  assert.match(text, /门槛：全部通过/)
  // 内容改一个字节后 fresh 变 false；结果文件里的 pass/fresh 仍在
  fs.appendFileSync(contentFile, ' ')
  assert.equal(simIsFresh(got, ws), false)
  assert.match(formatSimResult(got, ws), /机器人试跑：达标 · 已过期/)

  // 损坏 / 不认识 / verdict 与数据对不上都要报错
  fs.writeFileSync(simFile, '{bad')
  assert.throws(() => readSimResult(ws), err => err.code === 'SIM_RESULT_CORRUPT')
  fs.writeFileSync(simFile, JSON.stringify({ schema: 1, victory: true }))
  assert.throws(() => readSimResult(ws), err => err.code === 'SIM_RESULT_INVALID')
  const wrongVerdict = schema2Sim({ content_hash: contentHash, verdict: { pass: true, failed_rules: [] }, bots: {
    idle: { runs: 10, wins: 0, win_rate: 0, death_second_median: 5, death_second_min: 5, death_second_max: 5 },
    normal: { runs: 10, wins: 10, win_rate: 1, death_second_median: 300, death_second_min: 300, death_second_max: 300 },
    skilled: { runs: 10, wins: 10, win_rate: 1, death_second_median: 300, death_second_min: 300, death_second_max: 300 },
  } })
  fs.writeFileSync(simFile, JSON.stringify(wrongVerdict))
  assert.throws(() => readSimResult(ws), err => err.code === 'SIM_RESULT_INVALID' && /verdict/.test(err.message))
  const missingBot = schema2Sim({ content_hash: contentHash })
  delete missingBot.bots.skilled
  assert.throws(() => validateSimResult(missingBot), err => err.code === 'SIM_RESULT_INVALID')
  assert.throws(() => validateSimResult({ ...sample, results_hash: 'short' }), err => err.code === 'SIM_RESULT_INVALID')
  fs.rmSync(simFile)

  // C# 模板与示例保持同步，并带新矩阵结构
  const tpl = path.join(REPO_ROOT, 'templates', 'survivor-slice', 'Assets', 'Game', 'Tests', 'EditMode', 'SurvivorBotSimTests.cs')
  const ex = path.join(REPO_ROOT, 'examples', 'survivor-slice', 'UnityProject', 'Assets', 'Game', 'Tests', 'EditMode', 'SurvivorBotSimTests.cs')
  assert.equal(fs.existsSync(tpl), true)
  assert.equal(fs.readFileSync(tpl, 'utf8'), fs.readFileSync(ex, 'utf8'))
  const cs = fs.readFileSync(tpl, 'utf8')
  for (const needle of ['Category("SurvivorBotSim")', 'latest.json', 'Seeds = new int[] { 1, 2, 3, 4, 5, 6, 7, 8, 9, 10 }', 'schema', 'results_hash', 'wave_survival', 'DecideOrbit', 'DecideNormal', 'ChooseUpgrade']) {
    assert.ok(cs.includes(needle), '模拟测试缺少：' + needle)
  }
  // 模板内容保持默认基线；示例工作区在 v4 闭环演练后会按用户请求继续改内容（tune_wave / 模组），
  // 因此不再要求两个 survivor-content.json 逐字节相同，但模板内容仍由 survivor-content 测试校验。
  const tplContentPath = path.join(REPO_ROOT, 'templates', 'survivor-slice', 'Assets', 'Game', 'Resources', 'survivor-content.json')
  assert.equal(fs.existsSync(tplContentPath), true)
  const tplContent = JSON.parse(fs.readFileSync(tplContentPath, 'utf8'))
  assert.equal(tplContent.id, 'survivor-default')

  // 注入 runner：通过 / 不通过都要如实返回 pass 与 fresh
  const simWs = makeSurvivorWorkspace().ws
  const simHash = simContentHash(simWs)
  let ran = 0
  const passing = schema2Sim({ content_hash: simHash, source_hash: simSourceHash(simWs) })
  const res = await runSimulation(simWs, { deps: { run: async () => { ran += 1; return { ok: true, job_id: 'job-sim', sim: passing } } } })
  assert.equal(ran, 1)
  assert.equal(res.ok, true)
  assert.equal(res.job_id, 'job-sim')
  assert.equal(res.pass, true)
  assert.equal(res.fresh, true)
  assert.match(res.text, /机器人试跑：达标/)
  const failing = schema2Sim({ content_hash: simHash, source_hash: simSourceHash(simWs), bots: {
    idle: { runs: 10, wins: 0, win_rate: 0, death_second_median: 50, death_second_min: 30, death_second_max: 60 },
    normal: { runs: 10, wins: 9, win_rate: 0.9, death_second_median: 300, death_second_min: 60, death_second_max: 300 },
    skilled: { runs: 10, wins: 10, win_rate: 1, death_second_median: 300, death_second_min: 300, death_second_max: 300 },
  } })
  const resFail = await runSimulation(simWs, { deps: { run: async () => ({ ok: true, job_id: 'job-sim-fail', sim: failing }) } })
  assert.equal(resFail.ok, true)
  assert.equal(resFail.pass, false)
  assert.equal(resFail.fresh, true)
  assert.match(resFail.text, /机器人试跑：不达标/)
  assert.match(resFail.text, /normal 胜率 0\.90 不在 0\.2–0\.8/)

  const emptyWs = tempDir()
  initDemo(emptyWs)
  await assert.rejects(() => runSimulation(emptyWs), err => err.code === 'SIM_UNSUPPORTED_TEMPLATE')
  const cli = spawnSync(process.execPath, [CLI_PATH, 'survivor-sim', '--workspace', emptyWs], { encoding: 'utf8' })
  assert.equal(cli.status, 1)
  assert.match(cli.stdout + cli.stderr, /只支持割草幸存者底板|survivor-content/)

  assert.ok(tools.some(item => item.name === 'game_survivor_sim'), '工具列表要有 game_survivor_sim')
  assert.ok(tools.some(item => item.name === 'game_round_brief'), '工具列表要有 game_round_brief')
  assert.ok(tools.some(item => item.name === 'game_inbox_done'), '工具列表要有 game_inbox_done')
  assert.ok(tools.length >= 40)
  assert.match(skill.content, /每轮开工先读 round brief/)
  assert.match(skill.content, /game_version_add/)
  assert.match(skill.content, /标为 done/)
  assert.match(skill.content, /不删原始记录/)
})

test('v4: inbox append/done keeps raw records, round brief aggregates inputs and CLI/tools expose it', async () => {
  const { ws } = makeSurvivorWorkspace()
  await addVersion(ws, { title: '第一版', summary: ['能走能打', '会刷怪'] })
  recordPlaytest(ws, { fun: 3, minutes: 4, stuck: '不知道往哪走', bored: '有点简单', wish: '加远程怪', build_label: '第 1 版' })
  const simHash = simContentHash(ws)
  const simFile = path.join(ws, '.game-harness', 'sim', 'latest.json')
  fs.mkdirSync(path.dirname(simFile), { recursive: true })
  fs.writeFileSync(simFile, JSON.stringify(schema2Sim({ content_hash: simHash, source_hash: simSourceHash(ws) })))

  // 模拟老文件：先写两条没有 id 的旧记录，验证稳定 id 与不删除原记录
  const inboxPath = path.join(ws, '.game-harness', 'studio', 'inbox.jsonl')
  fs.mkdirSync(path.dirname(inboxPath), { recursive: true })
  fs.writeFileSync(inboxPath, [
    JSON.stringify({ at: '2026-12-23T10:00:00Z', kind: 'say', text: '怪太多了' }),
    JSON.stringify({ at: '2026-12-23T10:01:00Z', kind: 'fix', text: '请修一下上次出错的地方' }),
  ].join('\n') + '\n')
  assert.equal(listPendingInbox(ws).length, 2)
  assert.equal(listPendingInbox(ws)[0].id, 'ib-line-1')

  const added = appendInboxEntry(ws, '加一种会远程打的怪', 'say')
  assert.equal(added.entry.id, 'ib-1')
  assert.equal(added.count, 3)
  const beforeText = fs.readFileSync(inboxPath, 'utf8')
  const marked = markInboxDone(ws, ['ib-line-1', 'ib-1'])
  assert.deepEqual(marked.marked, ['ib-line-1', 'ib-1'])
  assert.equal(marked.pending_count, 1)
  const afterText = fs.readFileSync(inboxPath, 'utf8')
  assert.ok(afterText.startsWith(beforeText), '标 done 只能追加，不能删改原始记录')
  assert.equal(afterText.split('\n').filter(Boolean).length, 5, '3 条原始记录 + 2 条 done 标记')
  assert.equal(listInbox(ws).length, 3)
  assert.equal(listInbox(ws).filter(item => item.done).length, 2)
  const again = markInboxDone(ws, ['ib-1'])
  assert.deepEqual(again.marked, [])
  assert.deepEqual(again.already_done, ['ib-1'])
  assert.equal(fs.readFileSync(inboxPath, 'utf8'), afterText)
  assert.throws(() => markInboxDone(ws, ['ib-404']), err => err.code === 'INBOX_NOT_FOUND')

  const brief = buildRoundBrief(ws)
  assert.equal(brief.workspace, path.resolve(ws))
  assert.equal(brief.version.seq, 1)
  assert.equal(brief.version.title, '第一版')
  assert.deepEqual(brief.version.summary, ['能走能打', '会刷怪'])
  assert.equal(brief.inbox.pending_count, 1)
  assert.equal(brief.inbox.pending[0].text, '请修一下上次出错的地方')
  assert.equal(brief.inbox.pending[0].kind, 'fix')
  assert.equal(brief.latest_playtest.fun, 3)
  assert.equal(brief.latest_playtest.stuck, '不知道往哪走')
  assert.equal(brief.latest_playtest.bored, '有点简单')
  assert.equal(brief.latest_playtest.wish, '加远程怪')
  assert.equal(brief.sim.pass, true)
  assert.equal(brief.sim.fresh, true)
  assert.equal(brief.sim.verdict.pass, true)
  assert.equal(typeof brief.stale.build, 'boolean')
  assert.match(brief.instruction, /按 round brief 改一轮/)
  assert.ok(brief.instruction.includes(path.resolve(ws)))

  const briefText = formatRoundBrief(brief)
  assert.match(briefText, /未处理的收件箱（1 条）/)
  assert.match(briefText, /请修一下上次出错的地方/)
  assert.match(briefText, /最新试玩四问/)
  assert.match(briefText, /机器人试跑：\n  达标 · 对应当前内容|机器人试跑：[\s\S]*达标 · 对应当前内容/)
  assert.match(briefText, /game_version_add/)
  assert.match(briefText, /game_inbox_done/)

  const toolText = await callTool('game_round_brief', { workspace: ws, format: 'json' }, {})
  const toolBrief = JSON.parse(toolText)
  assert.equal(toolBrief.inbox.pending_count, 1)
  assert.equal(toolBrief.version.seq, 1)
  const doneText = await callTool('game_inbox_done', { workspace: ws, ids: ['ib-line-2'] }, {})
  assert.match(doneText, /还剩 0 条未处理/)
  assert.match(doneText, /原始记录没有删除/)
  assert.equal(buildRoundBrief(ws).inbox.pending_count, 0)

  // CLI round brief --json / round done
  appendInboxEntry(ws, '再来一句', 'say')
  const cliBrief = spawnSync(process.execPath, [CLI_PATH, 'round', 'brief', '--json', '--workspace', ws], { encoding: 'utf8' })
  assert.equal(cliBrief.status, 0, cliBrief.stderr)
  const parsed = JSON.parse(cliBrief.stdout)
  assert.equal(parsed.inbox.pending_count, 1)
  assert.equal(parsed.version.seq, 1)
  const newId = parsed.inbox.pending[0].id
  const cliDone = spawnSync(process.execPath, [CLI_PATH, 'round', 'done', newId, '--workspace', ws], { encoding: 'utf8' })
  assert.equal(cliDone.status, 0, cliDone.stderr)
  assert.match(cliDone.stdout, /还剩 0 条未处理/)
  assert.equal(buildRoundBrief(ws).inbox.pending_count, 0)
  assert.equal(JSON.parse(spawnSync(process.execPath, [CLI_PATH, 'round', 'brief', '--json', '--workspace', ws], { encoding: 'utf8' }).stdout).inbox.pending_count, 0)
})

test('v4: studio shows AI instruction + pending count, reflects version/fresh/pass, and exports runnable zip', async () => {
  const { ws, file: contentFile } = makeSurvivorWorkspace()
  await addVersion(ws, { title: '第一版', summary: ['能走能打'] })
  const studio = await startStudio(ws, { open: false })
  const postJson = (url, body) => fetchJson(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  try {
    const page = await (await fetch(studio.url)).text()
    assert.ok(page.includes('id="ai-command"'))
    assert.ok(page.includes('打开文件夹'))
    assert.ok(page.includes('未处理'))
    assert.doesNotMatch(page, /id="share-btn"[^>]*disabled/)
    assert.doesNotMatch(page, STUDIO_BANNED)

    // 没有打包好的 exe：导出给人话错误；分享按钮在 state 里是 ready=false
    let state = (await fetchJson(studio.url + 'api/state')).data
    assert.equal(state.export.ready, false)
    const noBuild = await postJson(studio.url + 'api/export', {})
    assert.equal(noBuild.status, 409)
    assert.equal(noBuild.data.ok, false)
    assert.match(noBuild.data.message, /还没有打包好的游戏/)
    assert.match(noBuild.data.message, /发给朋友/)

    // 说一句话 → count + instruction（含工作区路径与按 round brief 改一轮）
    const said = await postJson(studio.url + 'api/inbox', { text: '怪太多了，少刷一点', kind: 'say' })
    assert.equal(said.status, 200)
    assert.equal(said.data.ok, true)
    assert.equal(said.data.count, 1)
    assert.equal(said.data.entry.id, 'ib-1')
    assert.match(said.data.instruction, /按 round brief 改一轮/)
    assert.ok(said.data.instruction.includes(path.resolve(ws)))
    state = (await fetchJson(studio.url + 'api/state')).data
    assert.equal(state.inbox_count, 1)
    assert.match(state.ai_instruction, /按 round brief 改一轮/)
    assert.equal(buildRoundBrief(ws).inbox.pending_count, 1)

    // 模拟 AI 收尾：标 done + 写新版本 → 刷新 state 后未处理归零、版本号前进
    markInboxDone(ws, ['ib-1'])
    await addVersion(ws, { title: '第二版：少刷一点怪', summary: ['前期怪少了一点'] })
    state = (await fetchJson(studio.url + 'api/state')).data
    assert.equal(state.inbox_count, 0)
    assert.equal(state.version_number, 2)
    assert.equal(state.version.title, '第二版：少刷一点怪')
    const brief = buildRoundBrief(ws)
    assert.equal(brief.inbox.pending_count, 0)
    assert.equal(brief.version.seq, 2)

    // sim 状态：pass + fresh，对应内容一改 fresh 就变 false
    const simHash = simContentHash(ws)
    const simFile = path.join(ws, '.game-harness', 'sim', 'latest.json')
    fs.mkdirSync(path.dirname(simFile), { recursive: true })
    fs.writeFileSync(simFile, JSON.stringify(schema2Sim({ content_hash: simHash, source_hash: simSourceHash(ws) })))
    state = (await fetchJson(studio.url + 'api/state')).data
    assert.equal(state.sim.pass, true)
    assert.equal(state.sim.fresh, true)
    assert.match(state.sim.summary, /机器人试跑：达标 · 对应当前内容/)
    assert.equal(state.sim.result.verdict.pass, true)
    assert.equal(Object.keys(state.sim.result.bots).length, 3)
    fs.appendFileSync(contentFile, ' ')
    state = (await fetchJson(studio.url + 'api/state')).data
    assert.equal(state.sim.pass, true)
    assert.equal(state.sim.fresh, false)
    assert.match(state.sim.summary, /已过期/)

    // 有 Windows 包之后导出 zip：exe、数据目录、怎么运行.txt 全在，且能解压回来
    const buildDir = path.join(ws, 'UnityProject', 'Builds', 'Windows')
    fs.mkdirSync(path.join(buildDir, 'GameHarness_Data'), { recursive: true })
    fs.writeFileSync(path.join(buildDir, 'GameHarness.exe'), Buffer.from('MZ-fake-exe'))
    fs.writeFileSync(path.join(buildDir, 'UnityPlayer.dll'), Buffer.from('fake-unity-player-dll'))
    fs.writeFileSync(path.join(buildDir, 'GameHarness_Data', 'globalgamemanagers'), Buffer.from('data-bytes'))
    const exported = await postJson(studio.url + 'api/export', {})
    assert.equal(exported.status, 200, JSON.stringify(exported.data))
    assert.equal(exported.data.ok, true)
    assert.equal(exported.data.seq, 2)
    assert.match(exported.data.path, /exports[\\/]占位肉鸽-第2版\.zip$/)
    assert.equal(fs.existsSync(exported.data.path), true)
    const zipBuf = fs.readFileSync(exported.data.path)
    assert.equal(zipBuf.readUInt32LE(0), 0x04034b50)
    const entries = parseZipEntries(zipBuf)
    assert.ok(entries.has('GameHarness.exe'))
    assert.ok(entries.has('UnityPlayer.dll'))
    assert.ok(entries.has('GameHarness_Data/globalgamemanagers'))
    assert.ok(entries.has('怎么运行.txt'))
    assert.equal(entries.get('GameHarness.exe').data.toString(), 'MZ-fake-exe')
    assert.equal(entries.get('GameHarness_Data/globalgamemanagers').data.toString(), 'data-bytes')
    assert.ok((entries.get('怎么运行.txt').flags & 0x0800) !== 0, '中文文件名要带 UTF-8 标志')
    assert.match(entries.get('怎么运行.txt').data.toString('utf8'), /双击 GameHarness\.exe/)
    state = (await fetchJson(studio.url + 'api/state')).data
    assert.equal(state.export.ready, true)
    assert.equal(state.export.last.path, exported.data.path)
    assert.equal(state.export.last.relative, 'exports/占位肉鸽-第2版.zip')

    // zip 小工具边界
    assert.throws(() => buildZip([{ name: '../evil', data: Buffer.from('x') }]), /不合法/)
    assert.throws(() => buildZip([{ name: 'a.txt', data: Buffer.from('1') }, { name: 'a.txt', data: Buffer.from('2') }]), /重名/)
    assert.equal(safeGameName('a/b:c*?'), 'a_b_c__')
    const tiny = buildZip([{ name: 'a/中文.txt', data: Buffer.from('hello hello hello hello hello') }])
    assert.equal(parseZipEntries(tiny).get('a/中文.txt').data.toString(), 'hello hello hello hello hello')
  } finally {
    await studio.close()
  }
})

async function waitUntil(fn, timeoutMs = 15000, intervalMs = 80) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    const value = await fn()
    if (value) return value
    await new Promise(resolve => setTimeout(resolve, intervalMs))
  }
  throw new Error(`等待超时（${timeoutMs}ms）`)
}

function quoteCliToken(token) {
  return /\s/.test(token) ? `"${token}"` : token
}

function writeFakeAiCli(dir) {
  const script = path.join(dir, 'fake-ai-cli.mjs')
  const content = [
    "import fs from 'node:fs'",
    "import path from 'node:path'",
    "import { spawnSync } from 'node:child_process'",
    `const CLI = ${JSON.stringify(CLI_PATH)}`,
    "const mode = process.argv[2] || 'success'",
    "const ws = process.cwd()",
    "let input = ''",
    "process.stdin.setEncoding('utf8')",
    "process.stdin.on('data', chunk => { input += chunk })",
    "function run(args) {",
    "  const res = spawnSync(process.execPath, [CLI, ...args], { cwd: ws, encoding: 'utf8' })",
    "  if (res.status !== 0) { console.error(res.stderr || res.stdout || 'cli failed'); process.exit(1) }",
    "  process.stdout.write(res.stdout || '')",
    "}",
    "function pendingIds() {",
    "  const file = path.join(ws, '.game-harness', 'studio', 'inbox.jsonl')",
    "  if (!fs.existsSync(file)) return []",
    "  const done = new Set()",
    "  const entries = []",
    "  for (const line of fs.readFileSync(file, 'utf8').split(/\\r?\\n/)) {",
    "    if (!line.trim()) continue",
    "    let data; try { data = JSON.parse(line) } catch { continue }",
    "    if (data && data.type === 'done') done.add(data.id)",
    "    else if (data && typeof data.text === 'string') entries.push(data.id || 'ib-line-' + (entries.length + 1))",
    "  }",
    "  return entries.filter(id => !done.has(id))",
    "}",
    "process.stdin.on('end', () => {",
    "  fs.writeFileSync(path.join(ws, 'fake-cli-stdin.txt'), input)",
    "  console.error('fake-stderr-marker')",
    "  if (mode === 'timeout') { console.log('fake-timeout-started'); setInterval(() => {}, 1000); return }",
    "  const finishSuccess = () => {",
    "    const ids = pendingIds()",
    "    run(['version', 'add', '--workspace', ws, '--title', '第2版：假 CLI 改了一轮', '--summary', '按收件箱改了一轮'])",
    "    if (ids.length) run(['round', 'done', ...ids, '--workspace', ws])",
    "    console.log('fake-cli-success')",
    "  }",
    "  if (mode === 'half') {",
    "    run(['version', 'add', '--workspace', ws, '--title', '第2版：只改了一半', '--summary', '只写版本没标收件箱'])",
    "    console.log('fake-cli-half')",
    "    return",
    "  }",
    "  if (mode === 'slow') { setTimeout(finishSuccess, 700); return }",
    "  finishSuccess()",
    "})",
  ].join('\n')
  fs.writeFileSync(script, content, 'utf8')
  return script
}

function fakeAiEnv(script, mode, dir) {
  return { ...process.env, GH_AI_CMD: `${quoteCliToken(process.execPath)} ${quoteCliToken(script)} ${mode}`, FAKE_AI_DIR: dir }
}

test('v5: round run success — prompt.md, stdin, run.log, version +1, inbox cleared, state.round.last.ok=true', async () => {
  const { ws } = makeSurvivorWorkspace()
  await addVersion(ws, { title: '第一版', summary: ['能走能打'] })
  appendInboxEntry(ws, '怪太多了，少刷一点', 'say')
  const fakeDir = tempDir('game-harness-fake-ai-')
  const script = writeFakeAiCli(fakeDir)
  const studio = await startStudio(ws, { open: false, env: fakeAiEnv(script, 'success', fakeDir), timeoutMs: 20000 })
  const postJson = (url, body) => fetchJson(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  try {
    // 页面：按钮存在、无内部术语
    const page = await (await fetch(studio.url)).text()
    assert.ok(page.includes('id="round-btn"'))
    assert.ok(page.includes('按我说的改一轮'))
    assert.ok(page.includes('先装好并登录 Claude Code，或按 docs/studio.md 配置自己的 AI 命令'))
    assert.doesNotThrow(() => new Function(page.match(/<script>([\s\S]*)<\/script>/)[1]), '页面脚本必须能通过语法解析')
    assert.doesNotMatch(page, STUDIO_BANNED)

    let state = (await fetchJson(studio.url + 'api/state')).data
    assert.equal(state.round.running, false)
    assert.equal(state.round.id, null)
    assert.equal(state.round.started_ms, null)
    assert.equal(state.round.elapsed_ms, 0)
    assert.equal(state.round.last, null)
    assert.equal(state.round.error, null)
    assert.equal(state.round.available, true)

    const started = await postJson(studio.url + 'api/round/run', {})
    assert.equal(started.status, 200, JSON.stringify(started.data))
    assert.equal(started.data.ok, true)
    assert.ok(started.data.job_id)
    assert.match(started.data.prompt_path, /\.game-harness\/studio\/rounds\/.+prompt\.md/)
    const promptPath = path.join(ws, ...started.data.prompt_path.split('/'))
    assert.equal(fs.existsSync(promptPath), true)
    const prompt = fs.readFileSync(promptPath, 'utf8')
    assert.ok(prompt.includes(path.resolve(ws)))
    assert.ok(prompt.includes('node bin/game-harness.mjs round brief --workspace'))
    assert.match(prompt, /version add/)
    assert.match(prompt, /round done/)
    assert.match(prompt, /禁止修改验收门槛/)
    assert.match(prompt, /intent/)
    assert.match(prompt, /module/)
    assert.ok(prompt.includes('只允许修改本工作区内的文件；禁止修改工作区之外的任何文件（包括 Game Harness 工具仓库的 docs、lib、templates 等）。'))

    state = await waitUntil(async () => {
      const st = (await fetchJson(studio.url + 'api/state')).data
      return !st.round.running && st.round.last && st.round.last.id === started.data.job_id ? st : null
    }, 30000)
    assert.equal(state.round.running, false)
    assert.equal(state.round.last.ok, true)
    assert.ok(Array.isArray(state.round.last.ok_steps) && state.round.last.ok_steps.length >= 2)
    assert.deepEqual(state.round.last.missing_steps, [])
    assert.equal(typeof state.round.last.finished_at, 'string')
    assert.equal(state.round.last.log_path, `.game-harness/studio/rounds/${started.data.job_id}/run.log`)
    assert.equal(state.round.error, null)
    assert.equal(state.version_number, 2)
    assert.equal(state.version.title, '第2版：假 CLI 改了一轮')
    assert.equal(state.inbox_count, 0)
    assert.equal(listPendingInbox(ws).length, 0)
    assert.equal(listInbox(ws).length, 1, '原始 inbox 记录不能删除')
    assert.equal(listInbox(ws)[0].done, true)

    // prompt 经 stdin 传入，不是命令行参数
    const stdinText = fs.readFileSync(path.join(ws, 'fake-cli-stdin.txt'), 'utf8')
    assert.equal(stdinText, prompt)
    const log = fs.readFileSync(path.join(ws, ...state.round.last.log_path.split('/')), 'utf8')
    assert.match(log, /fake-cli-success/)
    assert.match(log, /\[stderr\] fake-stderr-marker/)
    assert.match(log, /\[stdout\]/)
    assert.match(log, /elapsed_ms: \d+/)
    assert.match(log, /exit_code: 0/)
    assert.match(log, /ok: true/)
  } finally {
    await studio.close()
  }
})

test('v5: round run partial — missing_steps lists unfinished work and last.ok=false', async () => {
  const { ws } = makeSurvivorWorkspace()
  await addVersion(ws, { title: '第一版', summary: ['能走能打'] })
  appendInboxEntry(ws, '加个新东西', 'say')
  const fakeDir = tempDir('game-harness-fake-ai-')
  const script = writeFakeAiCli(fakeDir)
  const studio = await startStudio(ws, { open: false, env: fakeAiEnv(script, 'half', fakeDir), timeoutMs: 20000 })
  const postJson = (url, body) => fetchJson(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  try {
    const started = await postJson(studio.url + 'api/round/run', {})
    assert.equal(started.status, 200, JSON.stringify(started.data))
    const state = await waitUntil(async () => {
      const st = (await fetchJson(studio.url + 'api/state')).data
      return !st.round.running && st.round.last && st.round.last.id === started.data.job_id ? st : null
    }, 30000)
    assert.equal(state.version_number, 2, '版本号改了一半也要如实记录')
    assert.equal(state.inbox_count, 1)
    assert.equal(state.round.last.ok, false)
    assert.ok(state.round.last.missing_steps.some(line => /收件箱/.test(line)), JSON.stringify(state.round.last.missing_steps))
    assert.ok(state.round.last.ok_steps.some(line => /版本号 \+1/.test(line)))
    assert.ok(state.round.error && typeof state.round.error === 'string')
    assert.match(state.round.error, /没改完/)
    const log = fs.readFileSync(path.join(ws, ...state.round.last.log_path.split('/')), 'utf8')
    assert.match(log, /missing_steps: .*收件箱/)
  } finally {
    await studio.close()
  }
})

test('v5: round run timeout — stops the AI command, logs timed_out, and marks missing_steps', async () => {
  const { ws } = makeSurvivorWorkspace()
  await addVersion(ws, { title: '第一版', summary: ['能走能打'] })
  appendInboxEntry(ws, '慢一点改', 'say')
  const fakeDir = tempDir('game-harness-fake-ai-')
  const script = writeFakeAiCli(fakeDir)
  const studio = await startStudio(ws, { open: false, env: fakeAiEnv(script, 'timeout', fakeDir), timeoutMs: 350 })
  const postJson = (url, body) => fetchJson(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  try {
    const started = await postJson(studio.url + 'api/round/run', {})
    assert.equal(started.status, 200, JSON.stringify(started.data))
    assert.equal(started.data.round.running, true)
    const state = await waitUntil(async () => {
      const st = (await fetchJson(studio.url + 'api/state')).data
      return !st.round.running && st.round.last && st.round.last.id === started.data.job_id ? st : null
    }, 12000)
    assert.equal(state.round.last.ok, false)
    assert.equal(state.round.last.timed_out, true)
    assert.ok(state.round.last.missing_steps.some(line => /超过 350 毫秒/.test(line)), JSON.stringify(state.round.last.missing_steps))
    assert.ok(state.round.last.missing_steps.some(line => /版本号没有 \+1/.test(line)))
    assert.ok(state.round.error)
    const log = fs.readFileSync(path.join(ws, ...state.round.last.log_path.split('/')), 'utf8')
    assert.match(log, /fake-timeout-started/)
    assert.match(log, /\[timeout\]/)
    assert.match(log, /timed_out: true/)
  } finally {
    await studio.close()
  }
})

test('v5: round run concurrency — second request while running returns 409 and does not start another round', async () => {
  const { ws } = makeSurvivorWorkspace()
  await addVersion(ws, { title: '第一版', summary: ['能走能打'] })
  appendInboxEntry(ws, '慢慢改一轮', 'say')
  const fakeDir = tempDir('game-harness-fake-ai-')
  const script = writeFakeAiCli(fakeDir)
  const studio = await startStudio(ws, { open: false, env: fakeAiEnv(script, 'slow', fakeDir), timeoutMs: 20000 })
  const postJson = (url, body) => fetchJson(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  try {
    const first = await postJson(studio.url + 'api/round/run', {})
    assert.equal(first.status, 200, JSON.stringify(first.data))
    let state = (await fetchJson(studio.url + 'api/state')).data
    assert.equal(state.round.running, true)
    assert.equal(state.round.id, first.data.job_id)
    assert.equal(typeof state.round.started_ms, 'number')
    assert.equal(typeof state.round.elapsed_ms, 'number')
    const second = await postJson(studio.url + 'api/round/run', {})
    assert.equal(second.status, 409)
    assert.equal(second.data.ok, false)
    assert.match(second.data.message, /还在改/)
    const roundsDir = path.join(ws, '.game-harness', 'studio', 'rounds')
    const created = fs.readdirSync(roundsDir).filter(name => name.startsWith('round-'))
    assert.equal(created.length, 1, '并发请求不能生成第二轮')
    state = await waitUntil(async () => {
      const st = (await fetchJson(studio.url + 'api/state')).data
      return !st.round.running && st.round.last && st.round.last.id === first.data.job_id ? st : null
    }, 30000)
    assert.equal(state.round.last.ok, true)
    assert.equal(state.version_number, 2)
    assert.equal(state.inbox_count, 0)
  } finally {
    await studio.close()
  }
})

test('v5: round run missing CLI — 409 plain-language message, button disabled via state.round.available=false', async () => {
  const { ws } = makeSurvivorWorkspace()
  await addVersion(ws, { title: '第一版', summary: ['能走能打'] })
  appendInboxEntry(ws, '想改但没装 AI', 'say')
  const env = { ...process.env, GH_AI_CMD: 'gh-no-such-ai-cli-xyz' }
  const studio = await startStudio(ws, { open: false, env, timeoutMs: 5000 })
  const postJson = (url, body) => fetchJson(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  try {
    const state = (await fetchJson(studio.url + 'api/state')).data
    assert.equal(state.round.running, false)
    assert.equal(state.round.available, false)
    assert.match(state.round.unavailable_message, /先装好并登录 Claude Code，或按 docs\/studio\.md 配置自己的 AI 命令/)
    const res = await postJson(studio.url + 'api/round/run', {})
    assert.equal(res.status, 409)
    assert.equal(res.data.ok, false)
    assert.match(res.data.message, /先装好并登录 Claude Code，或按 docs\/studio\.md 配置自己的 AI 命令/)
    assert.equal(fs.existsSync(path.join(ws, '.game-harness', 'studio', 'rounds')) && fs.readdirSync(path.join(ws, '.game-harness', 'studio', 'rounds')).filter(name => name.startsWith('round-')).length > 0, false)
    const page = await (await fetch(studio.url)).text()
    assert.match(page, /按我说的改一轮/)
    assert.match(page, /先装好并登录 Claude Code，或按 docs\/studio\.md 配置自己的 AI 命令/)
    assert.doesNotMatch(page, STUDIO_BANNED)
  } finally {
    await studio.close()
  }
})

// ===== 第 8 步：C 无 Node 下载校验安装（mock 单测） =====

test('launcher: bootstrapNode download failure stops before installer', async () => {
  const dir = tempDir()
  const bytes = Buffer.from('fake-msi-bytes')
  const manifest = { node: { version: 'v22.0.0', download_url: 'https://example.test/node-v22.0.0-x64.msi', sha256: createHash('sha256').update(bytes).digest('hex'), size_bytes: bytes.length } }
  let calls = 0
  const res = await bootstrapNode({ manifest, tempDir: dir, platform: 'win32', fetchImpl: async () => ({ ok: false, status: 503, arrayBuffer: async () => Buffer.alloc(0) }), spawnSyncImpl: () => { calls += 1; return { status: 0 } } })
  assert.equal(res.ok, false)
  assert.equal(res.stage, 'download_failed')
  assert.match(res.text, /下载 Node 安装包没成功/)
  assert.equal(calls, 0)
})

test('launcher: bootstrapNode hash mismatch deletes installer and never calls msiexec', async () => {
  const dir = tempDir()
  const bytes = Buffer.from('fake-msi-bytes')
  const manifest = { node: { version: 'v22.0.0', download_url: 'https://example.test/node-v22.0.0-x64.msi', sha256: createHash('sha256').update(bytes).digest('hex'), size_bytes: bytes.length } }
  const plan = nodeBootstrapPlan(manifest, { tempDir: dir })
  let calls = 0
  const res = await bootstrapNode({ manifest, tempDir: dir, platform: 'win32', fetchImpl: async () => ({ ok: true, status: 200, arrayBuffer: async () => Buffer.from('tampered-msi') }), spawnSyncImpl: () => { calls += 1; return { status: 0 } } })
  assert.equal(res.ok, false)
  assert.equal(res.stage, 'hash_failed')
  assert.match(res.text, /没有运行安装包/)
  assert.equal(calls, 0)
  assert.equal(fs.existsSync(plan.msiPath), false)
})
test('launcher: bootstrapNode downloads, verifies sha256, refuses tampered file, and only then calls msiexec', async () => {
  const dir = tempDir()
  const bytes = Buffer.from('fake-msi-bytes')
  const goodSha = createHash('sha256').update(bytes).digest('hex')
  const manifest = { node: { version: 'v22.0.0', download_url: 'https://example.test/node-v22.0.0-x64.msi', sha256: goodSha, size_bytes: bytes.length } }
  const plan = nodeBootstrapPlan(manifest, { tempDir: dir })
  assert.equal(plan.msiPath, path.join(dir, 'node-v22.0.0-x64.msi'))

  // 1) 下载失败：不调用安装器
  let spawnCalls = 0
  let r = await bootstrapNode({ manifest, tempDir: dir, platform: 'win32', fetchImpl: async () => ({ ok: false, status: 503, arrayBuffer: async () => Buffer.alloc(0) }), spawnSyncImpl: () => { spawnCalls += 1; return { status: 0 } } })
  assert.equal(r.ok, false)
  assert.equal(r.stage, 'download_failed')
  assert.equal(r.text.includes('下载失败'), true)
  assert.equal(spawnCalls, 0)

  // 2) 指纹不对：删掉文件，绝不运行安装包
  r = await bootstrapNode({ manifest, tempDir: dir, platform: 'win32', fetchImpl: async () => ({ ok: true, status: 200, arrayBuffer: async () => Buffer.from('tampered-msi') }), spawnSyncImpl: () => { spawnCalls += 1; return { status: 0 } } })
  assert.equal(r.ok, false)
  assert.equal(r.stage, 'hash_failed')
  assert.match(r.text, /文件指纹对不上，已停止安装（没有运行安装包）/)
  assert.equal(spawnCalls, 0)
  assert.equal(fs.existsSync(plan.msiPath), false)

  // 3) 校验通过：调用 msiexec /i <msi> /qb /norestart
  const calls = []
  r = await bootstrapNode({ manifest, tempDir: dir, platform: 'win32', fetchImpl: async () => ({ ok: true, status: 200, arrayBuffer: async () => bytes }), spawnSyncImpl: (cmd, args, opts) => { calls.push({ cmd, args, opts }); return { status: 0 } } })
  assert.equal(r.ok, true)
  assert.equal(r.stage, 'installed')
  assert.equal(r.ran_installer, true)
  assert.equal(r.bytes, bytes.length)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].cmd, 'msiexec')
  assert.deepEqual(calls[0].args, ['/i', plan.msiPath, '/qb', '/norestart'])
  assert.equal(fs.existsSync(plan.msiPath), true)

  // 4) 演练模式只校验不真装
  calls.length = 0
  r = await bootstrapNode({ manifest, tempDir: dir, platform: 'win32', dryRun: true, fetchImpl: async () => ({ ok: true, status: 200, arrayBuffer: async () => bytes }), spawnSyncImpl: (...a) => { calls.push(a); return { status: 0 } } })
  assert.equal(r.ok, true)
  assert.equal(r.stage, 'dry_run')
  assert.equal(calls.length, 0)
  assert.match(r.text, /演练模式没有真的运行：msiexec \/i/)

  // 5) CLI bootstrap-node --mock-download --manifest --dry-run-install
  const manifestFile = path.join(dir, 'manifest.json')
  const fakeMsi = path.join(dir, 'fake-download.bin')
  fs.writeFileSync(fakeMsi, bytes)
  fs.writeFileSync(manifestFile, JSON.stringify(manifest))
  const cli = spawnSync(process.execPath, [path.join(REPO_ROOT, 'launcher', 'launcher-core.mjs'), 'bootstrap-node', '--mock-download', fakeMsi, '--manifest', manifestFile, '--temp-dir', dir, '--dry-run-install'], { encoding: 'utf8' })
  assert.equal(cli.status, 0, cli.stderr)
  assert.match(cli.stdout, /下载与指纹校验通过/)
  const cmdText = fs.readFileSync(path.join(REPO_ROOT, 'launcher', 'GameHarnessLauncher.cmd'), 'utf8')
  assert.ok(cmdText.includes('--simulate-no-node'))
  assert.ok(cmdText.includes('bootstrap-node'))
  assert.ok(cmdText.includes('Get-FileHash'))
  assert.ok(cmdText.includes('msiexec'))
})

// ---------- 第 10 轮：塔防机器人试跑 + 塔防意图动词 ----------

function makeTowerWorkspace() {
  const ws = tempDir('gh-tower-ws-')
  initDemo(ws)
  scaffoldUnityProject(ws, { template: 'tower' })
  const file = path.join(ws, 'UnityProject', 'Assets', 'Game', 'Resources', 'tower-content.json')
  return { ws, file }
}

function towerSimFixture(overrides = {}) {
  const bots = overrides.bots || {
    idle: { runs: 10, wins: 0, win_rate: 0, avg_base_hp: 0, avg_seconds: 28.2 },
    normal: { runs: 10, wins: 0, win_rate: 0, avg_base_hp: 0, avg_seconds: 54.1 },
    smart: { runs: 10, wins: 10, win_rate: 1, avg_base_hp: 10, avg_seconds: 39.6 },
  }
  const verdict = overrides.verdict || evaluateTowerVerdict(bots)
  return {
    schema: 1,
    template: 'tower',
    created_at: '2026-12-24T10:00:00Z',
    content_hash: overrides.content_hash || 'a'.repeat(64),
    source_hash: overrides.source_hash || 'b'.repeat(64),
    results_hash: overrides.results_hash || 'c'.repeat(64),
    seeds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    max_seconds: 300,
    bots,
    verdict,
  }
}

async function intentErr(ws, verb, args, expected) {
  const report = await runIntent(ws, verb, args, { skipUnity: true })
  assert.equal(report.ok, false, `应当失败：${verb} ${JSON.stringify(args)}\n${report.text}`)
  const applyStep = report.steps.find(s => s.step === 'apply')
  assert.ok(applyStep && applyStep.ok === false, '应当在 apply 步骤失败')
  if (expected instanceof RegExp) assert.match(applyStep.detail, expected)
  else assert.equal(applyStep.detail, expected)
  return report
}

test('tower-sim: 门槛判定/格式/校验/fresh/注入/CLI/MCP 与 C# 模板同步', async () => {
  assert.equal(TOWER_SIM_CATEGORY, 'TowerBotSim')
  assert.deepEqual(TOWER_SIM_BOTS, ['idle', 'normal', 'smart'])
  assert.deepEqual(TOWER_SIM_SEEDS, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  assert.equal(TOWER_SIM_MAX_SECONDS, 300)
  assert.equal(TOWER_SIM_RULES.idleWins, 0)
  assert.equal(TOWER_SIM_RULES.smartWinRateMin, 0.8)

  const pass = evaluateTowerVerdict(towerSimFixture().bots)
  assert.deepEqual(pass, { pass: true, failed_rules: [] })
  const badBots = {
    idle: { runs: 10, wins: 1, win_rate: 0.1, avg_base_hp: 0, avg_seconds: 20 },
    normal: { runs: 10, wins: 7, win_rate: 0.7, avg_base_hp: 2, avg_seconds: 40 },
    smart: { runs: 10, wins: 7, win_rate: 0.7, avg_base_hp: 5, avg_seconds: 50 },
  }
  assert.deepEqual(evaluateTowerVerdict(badBots).failed_rules, [
    'idle 胜率 0.10 应为 0',
    'smart 胜率 0.70 低于 0.8',
    'normal 胜率 0.70 不低于 smart 的 0.70',
  ])

  const sample = towerSimFixture()
  assert.deepEqual(validateTowerSimResult(sample), sample)
  assert.throws(() => validateTowerSimResult({ ...sample, source_hash: undefined }), err => err.code === 'SIM_RESULT_INVALID')
  assert.throws(() => validateTowerSimResult({ ...sample, template: 'survivor' }), err => err.code === 'SIM_RESULT_INVALID')
  assert.throws(() => validateTowerSimResult({ ...sample, verdict: { pass: true, failed_rules: [] }, bots: badBots }), err => err.code === 'SIM_RESULT_INVALID')

  const { ws, file } = makeTowerWorkspace()
  const contentHash = simContentHash(ws)
  assert.match(contentHash, /^[0-9a-f]{64}$/)
  assert.equal(contentHash, createHash('sha256').update(fs.readFileSync(file)).digest('hex'))
  const sourceHash = simSourceHash(ws)
  assert.match(sourceHash, /^[0-9a-f]{64}$/)
  const current = towerSimFixture({ content_hash: contentHash, source_hash: sourceHash })
  assert.deepEqual(validateTowerSimResult(current), current)
  const text = formatTowerSimResult(current, ws)
  assert.match(text, /^机器人试跑：达标 · 对应当前内容 · 30 局（3 个机器人 × 10 个种子 × 最长 300 秒）/)
  assert.match(text, /idle：胜 0\/10（0%） · 平均剩血 0\.0 · 平均 28\.2 秒/)
  assert.match(text, /normal：胜 0\/10（0%） · 平均剩血 0\.0 · 平均 54\.1 秒/)
  assert.match(text, /smart：胜 10\/10（100%） · 平均剩血 10\.0 · 平均 39\.6 秒/)
  assert.match(text, /门槛：全部通过（idle 必须 0 胜；smart 胜率 ≥0\.8；normal 胜率 < smart 胜率）/)
  assert.match(text, /内容 [0-9a-f]{12}… · 结果哈希 cccccccccccc…（同一份内容重跑应一致） · 结果文件 \.game-harness\/sim\/latest\.json/)
  const failedText = formatTowerSimResult(towerSimFixture({ bots: badBots, content_hash: contentHash, source_hash: sourceHash }), ws)
  assert.match(failedText, /^机器人试跑：不达标 · 对应当前内容/)
  assert.match(failedText, /没过的门槛：idle 胜率 0\.10 应为 0；smart 胜率 0\.70 低于 0\.8；normal 胜率 0\.70 不低于 smart 的 0\.70/)

  // 内容/源码变化 → 过期文案统一
  fs.appendFileSync(file, ' ')
  assert.match(formatTowerSimResult(current, ws), /机器人试跑：达标 · 已过期（内容或代码改过了，需要重跑）/)
  fs.writeFileSync(file, stringifyTowerContent(JSON.parse(fs.readFileSync(file, 'utf8').trim())))
  const freshAgain = towerSimFixture({ content_hash: simContentHash(ws), source_hash: simSourceHash(ws) })
  assert.equal(simIsFresh(freshAgain, ws), true)

  // 注入 runner：pass/fresh 都要如实返回
  let calls = 0
  const res = await runTowerSimulation(ws, { deps: { run: async () => { calls += 1; return { ok: true, job_id: 'job-tower-sim', sim: freshAgain } } } })
  assert.equal(calls, 1)
  assert.equal(res.ok, true)
  assert.equal(res.pass, true)
  assert.equal(res.fresh, true)
  assert.equal(res.job_id, 'job-tower-sim')
  assert.match(res.text, /^机器人试跑：达标/)
  const resFail = await runTowerSimulation(ws, { deps: { run: async () => ({ ok: true, job_id: 'job-tower-sim-2', sim: towerSimFixture({ bots: badBots, content_hash: simContentHash(ws), source_hash: simSourceHash(ws) }) }) } })
  assert.equal(resFail.pass, false)
  assert.equal(resFail.fresh, true)

  // 非塔防工程：准确文案；割草 sim 在塔防工程提示改用 tower-sim
  const survivorWs = makeSurvivorWorkspace().ws
  await assert.rejects(() => runTowerSimulation(survivorWs), err => err.code === 'SIM_UNSUPPORTED_TEMPLATE' && err.message === '这个工程里没有 tower-content.json：塔防机器人试跑只支持塔防底板（tower）。')
  await assert.rejects(() => runSimulation(ws), err => err.code === 'SIM_UNSUPPORTED_TEMPLATE' && /tower-sim/.test(err.message))

  // 读文件分派：schema 1 塔防结果写进 latest.json 后 readSimResult/formatSimResult 自动走塔防格式
  const simFile = path.join(ws, '.game-harness', 'sim', 'latest.json')
  fs.mkdirSync(path.dirname(simFile), { recursive: true })
  fs.writeFileSync(simFile, JSON.stringify(freshAgain))
  const readBack = readSimResult(ws)
  assert.equal(readBack.template, 'tower')
  assert.match(formatSimResult(readBack, ws), /^机器人试跑：达标 · 对应当前内容 · 30 局/)

  // round brief 透传 template / max_seconds；过期提示按底板写 tower-sim
  const staleTower = towerSimFixture({ content_hash: simContentHash(ws), source_hash: 'd'.repeat(64) })
  fs.writeFileSync(simFile, JSON.stringify(staleTower))
  const brief = buildRoundBrief(ws)
  assert.equal(brief.template, 'tower')
  assert.equal(brief.sim.template, 'tower')
  assert.equal(brief.sim.max_seconds, 300)
  assert.equal(brief.sim.fresh, false)
  assert.match(formatRoundBrief(brief), /已过期（内容或代码改过了，需要重跑 tower-sim）/)

  // Studio state + 页面 renderBot 对塔防结果不崩、文案正确
  fs.writeFileSync(simFile, JSON.stringify(freshAgain))
  const state = buildStudioState(ws, null)
  assert.equal(state.template, 'tower')
  assert.equal(state.sim.pass, true)
  assert.equal(state.sim.fresh, true)
  assert.match(state.sim.summary, /^机器人试跑：达标/)
  assert.equal(state.version, null)
  assert.ok(state.stage && typeof state.stage.label === 'string')
  const page = renderStudioPage()
  assert.ok(page.includes('Object.keys(r.bots)'), 'renderBot 应遍历 Object.keys(bots)')
  assert.ok(page.includes('平均剩血'), '塔防 bot 卡片应显示平均剩血')
  assert.ok(page.includes('最长 '), '塔防 fresh 行应显示最长 300 秒')
  assert.ok(page.includes("r.template === 'tower'"))
  assert.ok(page.includes('这份结果是在旧内容上跑的，已经过期。'), '过期文案保持原样')

  // 塔防 round prompt 必须含动词与重跑命令，且不带割草工具名/内容文件
  const prompt = buildRoundPrompt(ws)
  assert.match(prompt, /底板：塔防切片（tower）/)
  assert.match(prompt, /game_add_tower/)
  assert.match(prompt, /game_tune_wave/)
  assert.match(prompt, /game_tower_sim/)
  assert.match(prompt, /tower-sim --workspace/)
  assert.match(prompt, /tower-content\.json/)
  assert.match(prompt, /禁止修改验收门槛（idle 必须 0 胜、smart 胜率 ≥0\.8、normal 胜率 < smart 胜率），禁止改测试断言或绕过检查/)
  assert.match(prompt, /只允许修改本工作区内的文件；禁止修改工作区之外的任何文件/)
  assert.match(prompt, /version_add/)
  assert.match(prompt, /inbox_done/)
  for (const forbidden of ['game_add_enemy', 'game_add_upgrade', 'game_survivor_sim', 'survivor-content.json']) {
    assert.equal(prompt.includes(forbidden), false, '塔防 prompt 不应出现 ' + forbidden)
  }

  // CLI：非塔防工程退出码 1；MCP 工具与说明存在
  const cli = spawnSync(process.execPath, [CLI_PATH, 'tower-sim', '--workspace', survivorWs], { encoding: 'utf8' })
  assert.notEqual(cli.status, 0)
  assert.match(cli.stdout + cli.stderr, /塔防机器人试跑只支持塔防底板/)
  assert.ok(tools.some(item => item.name === 'game_tower_sim'))
  assert.match(tools.find(item => item.name === 'game_tune_wave').description, /塔防底板的 tune_wave 只接受 wave_index \/ enemy \/ count \/ hp_scale/)
  assert.match(skill.content, /game_survivor_sim/)
  assert.match(skill.content, /game_tower_sim/)
  assert.match(skill.content, /tower-sim/)

  // C# 模板与 examples 副本同步，且包含新字段/门槛
  for (const [tplRel, exRel, needles] of [
    ['templates/tower-slice/Assets/Game/Tests/EditMode/TowerBotSimTests.cs', 'examples/tower-slice/UnityProject/Assets/Game/Tests/EditMode/TowerBotSimTests.cs', ['Category("TowerBotSim")', 'source_hash', 'results_hash', '"idle"', '"normal"', '"smart"', '0.8', 'MaxSeconds = 300', 'latest.json']],
    ['templates/survivor-slice/Assets/Game/Tests/EditMode/SurvivorBotSimTests.cs', 'examples/survivor-slice/UnityProject/Assets/Game/Tests/EditMode/SurvivorBotSimTests.cs', ['source_hash', 'ComputeSourceHash', 'latest.json']],
  ]) {
    const tpl = fs.readFileSync(path.join(REPO_ROOT, ...tplRel.split('/')), 'utf8')
    const ex = fs.readFileSync(path.join(REPO_ROOT, ...exRel.split('/')), 'utf8')
    assert.equal(tpl, ex, tplRel + ' 与 examples 副本要一致')
    for (const needle of needles) assert.ok(tpl.includes(needle), tplRel + ' 缺少：' + needle)
  }

  // captureTowerShot 没有 exe 时返回跳过原因，不抛错
  const shot = await captureTowerShot(ws, readProject(ws), '.game-harness/previews/tower-x.png')
  assert.equal(shot.ok, false)
  assert.match(shot.detail, /还没打包出 GameHarness\.exe/)
})

test('tower intents: add_tower 默认值/自定义/校验/上限/重名/id/减速/越界', async () => {
  assert.deepEqual(TOWER_INTENT_VERB_NAMES, ['tune_wave', 'add_tower'])
  assert.equal(typeof TOWER_INTENT_VERBS.add_tower.inputSchema.properties.name, 'object')
  assert.deepEqual(TOWER_INTENT_VERBS.add_tower.inputSchema.required, ['name'])

  const { ws, file } = makeTowerWorkspace()
  const before = fs.readFileSync(file, 'utf8')
  const r1 = await runIntent(ws, 'add_tower', { name: '激光塔' }, { skipUnity: true })
  assert.equal(r1.ok, true, r1.text)
  assert.equal(r1.template, 'tower')
  assert.equal(r1.before_seq, 1)
  assert.match(r1.changes[0], /^新塔「激光塔」（tower-4）：伤害 14 · 射程 3 · 冷却 0\.7 秒 · 造价 60 金币$/)
  const data1 = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.equal(data1.towers.length, 4)
  assert.deepEqual(data1.towers[3], { id: 'tower-4', name: '激光塔', cost: 60, damage: 14, range: 3, cooldown: 0.7, slowFactor: 1, slowSeconds: 0, color: '#f59e0b' })
  assert.notEqual(fs.readFileSync(file, 'utf8'), before)
  assert.ok(fs.readFileSync(file, 'utf8').endsWith('\n'))
  assert.equal(validateTowerContentFile(file).valid, true)
  assert.equal(r1.steps.filter(s => s.step === 'tests' && s.skipped).length, 1)

  const r2 = await runIntent(ws, 'add_tower', { name: '冰霜塔', id: 'frost-2', cost: 80, damage: 10, range: 3.5, cooldown: 1.2, slow_factor: 0.6, slow_seconds: 2, color: '#abcdef' }, { skipUnity: true })
  assert.equal(r2.ok, true, r2.text)
  const data2 = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.equal(data2.towers[4].id, 'frost-2')
  assert.equal(data2.towers[4].slowFactor, 0.6)
  assert.equal(data2.towers[4].slowSeconds, 2)
  assert.match(r2.changes[0], /新塔「冰霜塔」（frost-2）：伤害 10 · 射程 3\.5 · 冷却 1\.2 秒 · 造价 80 金币/)

  await intentErr(ws, 'add_tower', { name: '箭塔' }, /^已经有叫「箭塔」的塔了，换个名字（现有的：箭塔、炮台、冰塔/)
  await intentErr(ws, 'add_tower', { name: '新塔', id: 'arrow' }, '塔 id 已被占用：arrow')
  await intentErr(ws, 'add_tower', { name: '新塔', id: 'Bad ID' }, /^id 只能用小写字母、数字和短横线/)
  await intentErr(ws, 'add_tower', { name: '慢塔', slow_factor: 0.5 }, '减速塔要同时给 slow_seconds（0.5–5）')
  await intentErr(ws, 'add_tower', { name: '慢塔', slow_factor: 0.5, slow_seconds: 0 }, '减速塔要同时给 slow_seconds（0.5–5）')
  await intentErr(ws, 'add_tower', { name: '慢塔', slow_factor: 0.5, slow_seconds: 0.2 }, '减速塔要同时给 slow_seconds（0.5–5）')
  for (const badArgs of [{ name: '越界1', cost: 501 }, { name: '越界2', damage: 0 }, { name: '越界3', range: 13 }, { name: '越界4', cooldown: 0.05 }, { name: '越界5', slow_seconds: 6 }, { name: '越界6', color: 'orange' }, { name: '一二三四五六七八九' }]) {
    const report = await runIntent(ws, 'add_tower', badArgs, { skipUnity: true })
    assert.equal(report.ok, false, JSON.stringify(badArgs))
    assert.equal(report.steps.find(s => s.step === 'apply').ok, false, JSON.stringify(badArgs))
  }
  const dataAfterBad = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.equal(dataAfterBad.towers.length, 5, '坏参数不能写盘')

  // 8 座上限
  const { ws: ws8, file: file8 } = makeTowerWorkspace()
  const base = JSON.parse(fs.readFileSync(file8, 'utf8'))
  const baseTower = base.towers[0]
  for (let i = 0; i < 5; i += 1) base.towers.push({ ...baseTower, id: `extra-${i}`, name: `额外塔${i}` })
  assert.equal(base.towers.length, 8)
  fs.writeFileSync(file8, stringifyTowerContent(base))
  await intentErr(ws8, 'add_tower', { name: '第九塔' }, '塔已经到上限 8 座（tower-content.json 的 towers 最多 8 种）')
})

test('tower intents: tune_wave 正常/无变化/未知参数/敌人列表/越界', async () => {
  const { ws, file } = makeTowerWorkspace()
  const r1 = await runIntent(ws, 'tune_wave', { wave_index: 5, enemy: '石巨人', count: 1 }, { skipUnity: true })
  assert.equal(r1.ok, true, r1.text)
  assert.equal(r1.changes[0], '第 5 波（狼骑 ×5、石巨人 ×3）：石巨人数量 3 → 1')
  const d1 = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.equal(d1.waves[4].groups[1].count, 1)
  assert.equal(d1.waves[4].groups[0].count, 5)
  assert.equal(d1.waves[4].hpScale, 1.5)

  const r2 = await runIntent(ws, 'tune_wave', { wave_index: 5, hp_scale: 1.3 }, { skipUnity: true })
  assert.equal(r2.ok, true, r2.text)
  assert.equal(r2.changes[0], '第 5 波：血量倍率 1.5 → 1.3')
  const d2 = JSON.parse(fs.readFileSync(file, 'utf8'))
  assert.equal(d2.waves[4].hpScale, 1.3)

  const r3 = await runIntent(ws, 'tune_wave', { wave_index: 1, count: 3 }, { skipUnity: true })
  assert.equal(r3.ok, true, r3.text)
  assert.equal(r3.changes[0], '第 1 波（哥布林 ×5）：哥布林数量 5 → 3')

  const { ws: ws2 } = makeTowerWorkspace()
  await intentErr(ws2, 'tune_wave', { wave_index: 1 }, '至少要改一样东西：count 或 hp_scale')
  await intentErr(ws2, 'tune_wave', { wave_index: 1, count: 2, at_second: 3 }, '塔防底板的 tune_wave 只接受 wave_index / enemy / count / hp_scale')
  await intentErr(ws2, 'tune_wave', { wave_index: 1, count: 2, speed: 2 }, '塔防底板的 tune_wave 只接受 wave_index / enemy / count / hp_scale')
  await intentErr(ws2, 'tune_wave', { wave_index: 1, enemy: '石巨人', count: 1 }, /^第 1 波里没有敌人「石巨人」（brute）。这一波的组：哥布林 ×5$/)
  await intentErr(ws2, 'tune_wave', { wave_index: 1, enemy: '哥布林', count: 5 }, /^这些值现在就是这样，没有需要改的：第 1 波/)
  await intentErr(ws2, 'tune_wave', { wave_index: 1, hp_scale: 1 }, /^这些值现在就是这样，没有需要改的：第 1 波/)
  await intentErr(ws2, 'tune_wave', { count: 2 }, /缺少参数 wave_index/)
  await intentErr(ws2, 'tune_wave', { wave_index: 6, count: 2 }, /wave_index/)
  await intentErr(ws2, 'tune_wave', { wave_index: 1, count: 51 }, /count/)
  await intentErr(ws2, 'tune_wave', { wave_index: 1, hp_scale: 20.1 }, /hp_scale/)
  await intentErr(ws2, 'tune_wave', { wave_index: 1, count: 2, foo: 1 }, /不认识的参数/)
})

test('tower intents: 测试/打包失败自动回滚，内容逐字节还原；跨底板与动词列表；MCP 工具', async () => {
  for (const failPreset of ['unity_editmode_tests', 'unity_build_windows']) {
    const { ws, file } = makeTowerWorkspace()
    const before = fs.readFileSync(file)
    const seen = []
    const report = await runIntent(ws, 'tune_wave', { wave_index: 5, enemy: '石巨人', count: 1 }, {
      deps: {
        runPreset: async (preset) => { seen.push(preset); return preset === failPreset ? { ok: false, detail: `${preset} 假失败` } : { ok: true, detail: `${preset} 假通过` } },
        captureShot: async () => ({ ok: true, detail: '不该走到截图' }),
      },
    })
    assert.equal(report.ok, false)
    assert.equal(report.rolled_back, true)
    assert.equal(report.steps.find(s => s.step === 'rollback').ok, true)
    assert.deepEqual(fs.readFileSync(file), before, '回滚后内容要逐字节还原')
    assert.equal(listSnapshots(ws).length, 2)
    if (failPreset === 'unity_build_windows') assert.deepEqual(seen, ['unity_editmode_tests', 'unity_build_windows'])
  }

  // 注入成功路径 + 截图文件名前缀 tower- 与 mode battle
  const { ws, file } = makeTowerWorkspace()
  const shots = []
  const okReport = await runIntent(ws, 'add_tower', { name: '激光塔' }, {
    deps: {
      runPreset: async () => ({ ok: true, detail: '假跑通过' }),
      captureShot: async (rel) => { shots.push(rel); return { ok: false, detail: '模拟没打开窗口' } },
    },
  })
  assert.equal(okReport.ok, true, okReport.text)
  assert.match(shots[0], /^\.game-harness\/previews\/tower-add_tower-.+\.png$/)
  assert.equal(okReport.steps.find(s => s.step === 'screenshot').skipped, true)
  assert.deepEqual(okReport.steps.map(s => s.step), ['read', 'snapshot', 'apply', 'validate', 'tests', 'build', 'screenshot'])
  assert.equal(validateTowerContentFile(file).valid, true)

  // 跨底板
  const surv = makeSurvivorWorkspace()
  const survBefore = fs.readFileSync(surv.file)
  await assert.rejects(() => runIntent(surv.ws, 'add_tower', { name: '激光塔' }, { skipUnity: true }), err => err.code === 'INVALID_INPUT' && err.message === '割草幸存者底板不能跑 add_tower；可用：tune_wave / add_enemy / add_upgrade')
  assert.deepEqual(fs.readFileSync(surv.file), survBefore)
  assert.equal(listSnapshots(surv.ws).length, 0)

  const tower2 = makeTowerWorkspace()
  const tBefore = fs.readFileSync(tower2.file)
  await assert.rejects(() => runIntent(tower2.ws, 'add_enemy', { name: '新敌人' }, { skipUnity: true }), err => err.code === 'INVALID_INPUT' && err.message === '塔防底板不能跑 add_enemy；可用：tune_wave / add_tower')
  await assert.rejects(() => runIntent(tower2.ws, 'add_upgrade', { name: '新升级', kind: 'damage_pct', value: 0.2 }, { skipUnity: true }), err => err.code === 'INVALID_INPUT' && err.message === '塔防底板不能跑 add_upgrade；可用：tune_wave / add_tower')
  assert.deepEqual(fs.readFileSync(tower2.file), tBefore)
  assert.equal(listSnapshots(tower2.ws).length, 0)

  const listText = listIntentVerbsText()
  assert.match(listText, /割草幸存者（survivor）/)
  assert.match(listText, /塔防（tower）/)
  assert.match(listText, /tune_wave — 改一波怪/)
  assert.match(listText, /tune_wave — 改一波敌人/)
  assert.match(listText, /add_tower — 加一座新塔/)

  const addTowerTool = tools.find(item => item.name === 'game_add_tower')
  assert.ok(addTowerTool, '工具列表要有 game_add_tower')
  const addTowerSchema = addTowerTool.parameters || addTowerTool.inputSchema
  assert.ok(addTowerSchema.properties.name)
  assert.ok(addTowerSchema.properties.slow_factor)
  assert.deepEqual(addTowerSchema.required, ['name'])
  assert.ok(tools.some(item => item.name === 'game_tower_sim'))

  // CLI 入口必须放行塔防动词，再由 runIntent 按底板分派报错
  const cliTower = spawnSync(process.execPath, [CLI_PATH, 'intent', 'add_tower', '--json', '{"name":"激光塔"}', '--workspace', tower2.ws, '--no-unity', '--no-shot'], { encoding: 'utf8' })
  assert.equal(cliTower.status, 0, cliTower.stderr || cliTower.stdout)
  assert.match(cliTower.stdout, /完成 · add_tower/)
  assert.match(fs.readFileSync(tower2.file, 'utf8'), /"激光塔"/)
  const cliWrong = spawnSync(process.execPath, [CLI_PATH, 'intent', 'add_tower', '--json', '{"name":"激光塔"}', '--workspace', surv.ws, '--no-unity', '--no-shot'], { encoding: 'utf8' })
  assert.equal(cliWrong.status, 1)
  assert.match(cliWrong.stdout + cliWrong.stderr, /割草幸存者底板不能跑 add_tower；可用：tune_wave \/ add_enemy \/ add_upgrade/)
})

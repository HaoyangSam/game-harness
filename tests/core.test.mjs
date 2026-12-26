import {
  test,
  assert,
  fs,
  os,
  path,
  fileURLToPath,
  spawn,
  spawnSync,
  zlib,
  createHash,
  CLI_PATH,
  REPO_ROOT,
  GameHarnessError,
  initProject,
  readProject,
  updateProject,
  setGate,
  createTask,
  updateTask,
  listTasks,
  addPlaytest,
  detectEngines,
  buildPresetCommand,
  buildEditorBridgeCommand,
  formatEngineStatus,
  inspectUnityProject,
  formatInspection,
  ensureUnityBridge,
  ensureUnityBuildScript,
  buildRequestPayload,
  formatEditorResult,
  PROCEDURAL_MESH_SHAPES,
  MATERIAL_PROPERTY_TYPES,
  MESH_TOPOLOGIES,
  MESH_ATTRIBUTE_NAMES,
  PREFAB_STEP_OPS,
  ANIMATION_PROPERTY_TYPES,
  ANIMATION_INTERPOLATIONS,
  assertBridgeActionSupport,
  MIN_BRIDGE_VERSION,
  parseUnityLog,
  parseNUnitXml,
  diagnoseUnityJob,
  formatDiagnosis,
  detectReferenceKind,
  scanUnitySource,
  studyReference,
  parseAndroidManifest,
  inspectArtAssets,
  formatArtInspection,
  imageDimensions,
  detectSculta,
  getScultaStatus,
  generateWithSculta,
  formatScultaStatus,
  formatScultaResult,
  listScultaRecipes,
  getScultaRecipe,
  formatScultaRecipes,
  SCULTA_NPM_PACKAGE,
  startJob,
  cancelJob,
  waitForJob,
  readJob,
  readJobLog,
  listJobs,
  verifyEvidence,
  signJobRecord,
  handleMcpMessage,
  scaffoldUnityProject,
  analyzeJsReference,
  summarizeReaEvidence,
  REA_PACKAGE,
  parseGridContent,
  validateGridContent,
  validateGridContentFile,
  buildProjectContext,
  exportProjectContext,
  CONTEXT_JSON_FILE,
  CONTEXT_MD_FILE,
  createSnapshot,
  listSnapshots,
  restoreSnapshot,
  latestSnapshot,
  hashTree,
  lastRestoreAt,
  recordPlaytest,
  readPlaytests,
  addVersion,
  listVersions,
  diffVersions,
  latestVersion,
  startStudio,
  computeRestoreTarget,
  buildStudioState,
  serviceRebuild,
  selectStudioShots,
  readPreviewIndex,
  recordPreview,
  listInbox,
  listPendingInbox,
  appendInboxEntry,
  markInboxDone,
  buildRoundBrief,
  formatRoundBrief,
  buildRoundPrompt,
  renderStudioPage,
  captureTowerShot,
  buildZip,
  crc32,
  safeGameName,
  exportBuild,
  doctorFix,
  loadManifest,
  verifySha256,
  applyMcpConfigs,
  ensureBoard,
  readLauncherState,
  bootstrapNode,
  nodeBootstrapPlan,
  validateSurvivorContent,
  parseSurvivorContent,
  validateSurvivorContentFile,
  stringifySurvivorContent,
  formatSurvivorContentValidation,
  formatSurvivorKnobs,
  SURVIVOR_KNOBS,
  SURVIVOR_UPGRADE_KINDS,
  validateTowerContent,
  validateTowerContentFile,
  parseTowerContent,
  pathCellsFromMap,
  stringifyTowerContent,
  INTENT_VERBS,
  INTENT_VERB_NAMES,
  TOWER_INTENT_VERBS,
  TOWER_INTENT_VERB_NAMES,
  runIntent,
  listIntentVerbsText,
  detectWorkspaceTemplate,
  callTool,
  apply,
  tools,
  skill,
  tempDir,
  initDemo,
  sampleTestXml,
  quickJob,
  passedJob,
  reaSampleEvidence,
  buildStoredZip,
  buildDeflatedZip,
  buildTestManifest,
  writeFakeSculta,
  STUDIO_BANNED,
  fetchJson,
  writeFakeJob,
  LAUNCHER_PATH,
  makeSurvivorWorkspace,
  writePreviewPng,
  writeStudioExe,
  parseZipEntries,
  waitUntil,
  quoteCliToken,
  writeFakeAiCli,
  fakeAiEnv,
  makeTowerWorkspace,
  intentErr,
} from './helpers.mjs'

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
  const again = initDemo(ws)
  assert.equal(again.name, project.name)
  assert.match(fs.readFileSync(path.join(ws, 'AGENTS.md'), 'utf8'), /保留我/)
  assert.equal(fs.readFileSync(path.join(ws, 'CLAUDE.md'), 'utf8'), '@AGENTS.md\n')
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

test('playtest records append markdown without score fields and keep validation for empty reports', () => {
  const ws = tempDir()
  initDemo(ws)
  const out = addPlaytest(ws, { worked: '走格子很顺', confusion: '数值提示不清', next_action: '加伤害预览', minutes: 6, date: '2026-12-21' })
  assert.doesNotMatch(out.entry, /fun/)
  assert.match(fs.readFileSync(out.file, 'utf8'), /加伤害预览/)
  assert.equal(out.playtest.minutes, 6)
  assert.equal('fun' in out.playtest, false)
  assert.throws(() => addPlaytest(ws, { next_action: '只有下一步' }), GameHarnessError)
  const legacy = addPlaytest(ws, { worked: 'x', confusion: 'y', fun_score: 9 })
  assert.equal('fun' in legacy.playtest, false, 'legacy fun_score must be ignored')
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

test('tower studio + round brief: facts are complete, no stage or sim fields, inbox/version/playtest/export all work', async () => {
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
  await addVersion(ws, { title: '第一版', summary: ['塔防核心循环完成'] })
  const contentFile = path.join(ws, 'UnityProject', 'Assets', 'Game', 'Resources', 'tower-content.json')
  let state = buildStudioState(ws, null)
  assert.equal(state.template, 'tower')
  assert.equal('stage' in state, false)
  assert.equal('sim' in state, false)
  assert.equal('round' in state, false)
  assert.equal('ai_instruction' in state, false)
  for (const key of ['version', 'confidence', 'stale', 'shots', 'export', 'inbox_pending', 'next_steps', 'facts']) assert.ok(key in state, 'state 缺字段 ' + key)
  assert.equal(state.facts.latest_test.job_id, 'job-tower-tests')
  assert.equal(state.facts.latest_test.passed, 12)
  assert.equal(state.facts.latest_test.total, 12)
  assert.equal(state.facts.latest_build.job_id, 'job-tower-build')
  assert.equal(state.facts.version_number, 1)
  assert.equal(state.facts.exportable, true)
  assert.equal(state.facts.latest_preview, null)
  assert.equal(state.export.ready, true)

  const data = JSON.parse(fs.readFileSync(contentFile, 'utf8'))
  data.run.startGold = 140
  fs.writeFileSync(contentFile, JSON.stringify(data, null, 2) + '\n')
  state = buildStudioState(ws, null)
  assert.equal(state.facts.content_ready, true)
  assert.equal(state.facts.content_count, 11)

  appendInboxEntry(ws, '第二波太难了', 'say')
  recordPlaytest(ws, { minutes: 3, stuck: '金币不够', bored: '前期有点慢', wish: '加一种飞行怪', build_label: '第 1 版' })
  const brief = buildRoundBrief(ws)
  assert.equal(brief.template, 'tower')
  assert.equal(brief.inbox.pending_count, 1)
  assert.equal(brief.latest_playtest.fun, undefined)
  assert.equal(brief.latest_playtest.wish, '加一种飞行怪')
  const briefText = formatRoundBrief(brief)
  assert.match(briefText, /第二波太难了/)
  assert.doesNotMatch(briefText, /机器人试跑|试玩分数|这一轮|达不达标/)
  assert.equal(brief.stale.tests, false)

  const zip = exportBuild(ws)
  assert.equal(zip.ok, true, zip.error || '')
  assert.ok(fs.existsSync(zip.path))
  const v2 = await addVersion(ws, { title: '第二版', summary: ['改了金币'] })
  const snap = createSnapshot(ws, { reason: 'test', summary: 'tower rollback' })
  const restore = computeRestoreTarget([{ seq: 1, snapshot_id: snap.seq }, { seq: v2.seq, snapshot_id: snap.seq }, { seq: 3, snapshot_id: snap.seq }], listSnapshots(ws))
  assert.ok(restore && restore.seq === snap.seq)
})


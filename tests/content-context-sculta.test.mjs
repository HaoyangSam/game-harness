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
    .filter(entry => !entry.startsWith('node_modules/') && !entry.startsWith('.git/') && !entry.includes('/.game-harness/snapshots/'))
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


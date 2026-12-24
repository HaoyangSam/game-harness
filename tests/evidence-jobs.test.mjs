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


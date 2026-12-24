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


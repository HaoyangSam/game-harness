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
  assert.match(skill.content, /版本低于 1\.1\.0/)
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
  assert.match(skill.content, /版本低于 1\.1\.0/)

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
    assert.match(bridge, /BridgeVersion = "1\.1\.0"/)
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
  assert.match(skill.content, /版本低于 1\.1\.0/)

  for (const template of ['rollball-3d', 'unity-slice']) {
    const bridge = fs.readFileSync(path.join(root, 'templates', template, 'Assets', 'GameHarness', 'Editor', 'HarnessBridge.cs'), 'utf8')
    for (const action of ['set_mesh_topology', 'capture_preview']) {
      assert.match(bridge, new RegExp(`case "${action}"`))
    }
    for (const fragment of ['SetMeshTopology(', 'CapturePreview(', 'CaptureAssetPreview(', 'CaptureScenePreview(', 'RenderCameraToPng(', 'TryGetObjectRendererBounds(', 'ParsePreviewBackground(', 'ParsePreviewSettings(', 'ApplyExplicitPreviewCamera(', 'ApplySceneCameraOverrides(', 'ComputePreviewOrthoSize(', 'MaxMeshTopologySubmeshes', 'MaxMeshTopologyIndices', 'MinPreviewSize', 'MaxPreviewSize', 'preview_transparent', 'transparent_background', 'renderer.sharedMaterials = previewMaterials', 'mesh.SetIndices(']) {
      assert.ok(bridge.includes(fragment), `bridge is missing ${fragment}`)
    }
    assert.match(bridge, /public const string BridgeVersion = "1\.1\.0"/)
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


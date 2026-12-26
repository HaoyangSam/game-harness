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
  for (const fragment of ['copy_mesh_to_asset', 'sync_mesh_references', 'MESH_NOT_READABLE', 'ModelImporter.isReadable', 'refreshed_paths', '版本低于 1.0.0']) {
    assert.ok(skill.content.includes(fragment.replace(/\\/g, '')) || new RegExp(fragment).test(skill.content), `skill missing ${fragment}`)
  }

  for (const template of ['rollball-3d', 'unity-slice']) {
    const bridge = fs.readFileSync(path.join(root, 'templates', template, 'Assets', 'GameHarness', 'Editor', 'HarnessBridge.cs'), 'utf8')
    for (const action of ['copy_mesh_to_asset', 'sync_mesh_references']) {
      assert.match(bridge, new RegExp(`case "${action}"`))
    }
    for (const fragment of ['CopyMeshToAsset(', 'SyncMeshReferences(', 'MeshNotReadableError(', 'MESH_NOT_READABLE', 'source_was_readable', 'importer_restored', 'refreshed_paths', 'mesh_filter_count', 'mesh_collider_count', 'skinned_mesh_renderer_count', 'unresolved_count', 'request.overwrite', 'importer.SaveAndReimport()', 'mc.sharedMesh = null;', 'BridgeVersion = "1.0.0"']) {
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
  for (const fragment of ['get_prefab', 'edit_prefab', '版本低于 1.0.0']) {
    assert.ok(skill.content.includes(fragment), `skill missing ${fragment}`)
  }
  assert.match(skill.content, /不落盘|不保存/)

  for (const template of ['rollball-3d', 'unity-slice']) {
    const bridge = fs.readFileSync(path.join(root, 'templates', template, 'Assets', 'GameHarness', 'Editor', 'HarnessBridge.cs'), 'utf8')
    for (const action of ['get_prefab', 'edit_prefab']) assert.match(bridge, new RegExp(`case "${action}"`))
    for (const fragment of ['GetPrefab(', 'EditPrefab(', 'ApplyPrefabStep(', 'AddPrefabObject(', 'ApplyRendererMaterialAssignment(', 'ResolveComponentOnObject(', 'NormalizePrefabPath(', 'FindPrefabObject(', 'RequirePrefabObject(', 'AppendPrefabHierarchy(', 'FillPrefabResponse(', 'LoadPrefabContents(', 'UnloadPrefabContents(', 'SaveAsPrefabAsset(', 'request.steps', 'modified_paths', 'applied_count', 'prefab_object_count', 'prefab_hierarchy', 'prefab_material_slots', 'prefab_bounds_center', 'prefab_bounds_size', 'cannot delete the prefab root object', 'return AddPrefabObject(root, step, index);', 'objectRoot', 'BridgeVersion = "1.0.0"']) {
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
  for (const fragment of ['get_animation_clip', 'set_animation_clip', 'animation_object_path', '版本低于 1.0.0']) {
    assert.ok(skill.content.includes(fragment), `skill missing ${fragment}`)
  }

  const templatePath = path.join(root, 'templates', 'unity-slice', 'Assets', 'GameHarness', 'Editor', 'HarnessBridge.cs')
  const templateBridge = fs.readFileSync(templatePath, 'utf8')
  for (const fragment of [
    'GetAnimationClip(', 'SetAnimationClip(', 'FillAnimationClipResponse(', 'SampleTransformAnimation(', 'ApplyScenePreviewAnimation(',
    'AnimationPoseBackup', 'LoadPreviewAnimationClip(', 'ResolveAssetAnimationTarget(', 'FindRelativeTransform(', 'NormalizeAnimationBindingPath(',
    'MapAnimationPropertyName(', 'AnimationKeyInterpolation(', 'ClampForever', 'preview_animation_applied', 'has_animation_time',
    'animation_clip_created', 'request.curves', 'm_LocalRotation.', 'exceeds clip length', 'animation target object not found',
    'animation_object_path', 'animation_clip_path', 'BridgeVersion = "1.0.0"',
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
  assert.match(skill.content, /版本低于 1\.0\.0/)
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
    '[InitializeOnLoad]', 'BridgeVersion = "1.0.0"', 'RuntimePreviewState', 'TryLoadRuntimeState(', 'HookRuntimePreview(',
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
  assert.match(skill.content, /版本低于 1\.0\.0/)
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
    '#if GAME_HARNESS_UGUI', 'BridgeVersion = "1.0.0"', 'using UnityEngine.UI;', 'using UnityEngine.EventSystems;',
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

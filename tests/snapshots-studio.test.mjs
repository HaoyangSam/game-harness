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
test('playtests: playtest tools sync structured records without scores and validate bad minutes', async () => {
  const ws = tempDir()
  initDemo(ws)
  const out = addPlaytest(ws, { worked: '走格子很顺', confusion: '数值提示不清', next_action: '加伤害预览', date: '2026-12-21', minutes: 12, bored: '后半段重复' })
  const data = readPlaytests(ws)
  assert.equal(data.playtests.length, 1)
  const pt = data.playtests[0]
  assert.equal(pt.id, 'pt-1')
  assert.equal('fun' in pt, false)
  assert.equal(pt.seq, 0)
  assert.equal(pt.minutes, 12)
  assert.equal(pt.stuck, '数值提示不清')
  assert.equal(pt.bored, '后半段重复')
  assert.equal(pt.wish, '加伤害预览')
  assert.equal(pt.note, '走格子很顺')
  assert.match(out.file, /PLAYTESTS\.md$/)
  assert.equal(out.playtest.id, 'pt-1')

  const legacyTool = await callTool('game_playtest_add', { workspace: ws, worked: '还行', confusion: '卡在第二关' }, { defaultWorkspace: ws })
  assert.match(legacyTool, /已记录试玩（pt-2）/)
  assert.equal(readPlaytests(ws).playtests.length, 2)
  assert.match(fs.readFileSync(path.join(ws, 'docs', 'qa', 'PLAYTESTS.md'), 'utf8'), /卡在第二关/)

  assert.throws(() => recordPlaytest(ws, { minutes: -1 }), err => err.code === 'INVALID_INPUT')
  assert.throws(() => recordPlaytest(ws, { minutes: 9999 }), err => err.code === 'INVALID_INPUT')
  assert.equal(readPlaytests(ws).playtests.length, 2)
  // 旧 playtests.json 带 fun 仍可读取，但新记录与展示都不再使用分数。
  const raw = JSON.parse(fs.readFileSync(path.join(ws, '.game-harness', 'playtests.json'), 'utf8'))
  raw.playtests[0].fun = 5
  fs.writeFileSync(path.join(ws, '.game-harness', 'playtests.json'), JSON.stringify(raw, null, 2))
  assert.equal(readPlaytests(ws).playtests[0].fun, 5)
  assert.equal('fun' in recordPlaytest(ws, { wish: '没有分数' }), false)
})

test('versions: 1–3 summary creates snapshot, playtest links back, diff shows text changes without fun delta', async () => {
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

  const pt1 = recordPlaytest(ws, { minutes: 8, stuck: '不认识按钮', bored: '第二关就一个怪', wish: '加一种敌人' })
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
  assert.equal('fun_before' in d2, false)
  assert.equal('fun_after' in d2, false)
  assert.equal('fun_delta' in d2, false)
  assert.doesNotMatch(d2.text, /试玩分数|评分/)
  assert.match(d2.text, /第 1 版 → 第 2 版「有敌人了」/)

  recordPlaytest(ws, { minutes: 10, stuck: '蝙蝠太快', bored: '还是有点空', wish: '加个升级' })
  const d2b = diffVersions(ws)
  assert.equal(d2b.seq, 2)
  assert.match(d2b.text, /这一版玩家反馈：/)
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

test('versions & playtests: CLI and tool entry points work without scores and reject --fun', async () => {
  const ws = tempDir()
  initDemo(ws)
  const cliV = spawnSync(process.execPath, [CLI_PATH, 'version', 'add', '--workspace', ws, '--title', '第一版', '--summary', '能走能打', '--summary', '有两只怪'], { encoding: 'utf8' })
  assert.equal(cliV.status, 0, cliV.stderr)
  assert.match(cliV.stdout, /已记录第 1 版「第一版」/)
  assert.match(cliV.stdout, /自动存为第 1 版快照/)
  assert.match(cliV.stdout, /· 能走能打/)
  const cliP = spawnSync(process.execPath, [CLI_PATH, 'playtest', 'add', '--workspace', ws, '--minutes', '9', '--stuck', '找不到出口', '--bored', '太简单', '--wish', '加音效'], { encoding: 'utf8' })
  assert.equal(cliP.status, 0, cliP.stderr)
  assert.match(cliP.stdout, /已记录试玩 pt-1/)
  const cliFun = spawnSync(process.execPath, [CLI_PATH, 'playtest', 'add', '--workspace', ws, '--fun', '4', '--minutes', '9'], { encoding: 'utf8' })
  assert.equal(cliFun.status, 1)
  assert.match(cliFun.stderr, /未知参数：--fun/)
  const cliShow = spawnSync(process.execPath, [CLI_PATH, 'version', 'show', '--workspace', ws], { encoding: 'utf8' })
  assert.equal(cliShow.status, 0, cliShow.stderr)
  assert.doesNotMatch(cliShow.stdout, /试玩分数|评分/)
  assert.match(cliShow.stdout, /下一轮任务输入：加音效/)
  const cliList = spawnSync(process.execPath, [CLI_PATH, 'version', 'list', '--workspace', ws], { encoding: 'utf8' })
  assert.match(cliList.stdout, /第 1 版「第一版」/)
  const cliPlaytestList = spawnSync(process.execPath, [CLI_PATH, 'playtest', 'list', '--workspace', ws], { encoding: 'utf8' })
  assert.match(cliPlaytestList.stdout, /pt-1 · 第 1 版 · 9 分钟/)
  assert.doesNotMatch(cliPlaytestList.stdout, /好玩 \d|试玩分数/)
  const cliBad = spawnSync(process.execPath, [CLI_PATH, 'version', 'add', '--workspace', ws, '--title', '没摘要'], { encoding: 'utf8' })
  assert.equal(cliBad.status, 1)
  assert.match(cliBad.stderr, /summary/)

  const t1 = await callTool('game_playtest_record', { workspace: ws, minutes: 6, wish: '再来一局' }, { defaultWorkspace: ws })
  assert.match(t1, /已记录试玩 pt-2/)
  const t2 = await callTool('game_version_add', { workspace: ws, title: '更好玩', summary: ['修了出口', '加了提示'] }, { defaultWorkspace: ws })
  assert.match(t2, /已记录第 2 版「更好玩」/)
  assert.match(t2, /与上一版对比/)
  assert.match(t2, /新增：修了出口；加了提示/)
  await callTool('game_playtest_record', { workspace: ws, minutes: 7, wish: '加第二关' }, { defaultWorkspace: ws })
  const d = diffVersions(ws)
  assert.equal('fun_delta' in d, false)
  assert.doesNotMatch(d.text, /试玩分数|评分/)
  assert.equal(d.next_round_input, '加第二关')
  const t3 = await callTool('game_version_list', { workspace: ws }, { defaultWorkspace: ws })
  assert.match(t3, /第 2 版「更好玩」/)
  assert.match(t3, /· 修了出口/)
  assert.equal(readPlaytests(ws).playtests.length, 3)
})

// ---------- studio v1（本地网页控制台） ----------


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
    for (const text of ['我的游戏', '版本变更', '工程状态', '已确认', '▶ 试玩', '回到上一版', '导出构建', '太难了', '太简单了', '加个新东西', '挺好', '给懂技术的人看', '提交修复请求']) {
      assert.ok(html.includes(text), '页面缺少：' + text)
    }
    for (const removed of ['id="stages"', 'id="score-ring"', 'id="bot-card"', 'id="stars"', 'id="wish-pool"']) assert.equal(html.includes(removed), false, '不应再包含：' + removed)
    assert.doesNotMatch(html, STUDIO_BANNED)
    assert.doesNotMatch(html, /\bG[0-5]\b/)
    assert.match(studio.url, /^http:\/\/127\.0\.0\.1:\d+\/$/)
    const { status, data } = await fetchJson(studio.url + 'api/state')
    assert.equal(status, 200)
    assert.equal(data.ok, true)
    assert.equal(data.game.name, '占位肉鸽')
    assert.equal(data.version_number, 0)
    assert.equal('stage' in data, false)
    assert.equal('sim' in data, false)
    assert.equal(data.facts.version_number, 0)
    assert.equal(data.facts.latest_test, null)
    assert.equal(data.facts.latest_build, null)
    assert.equal(data.facts.latest_preview, null)
    assert.equal('exportable' in data.facts, true)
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
  await callTool('game_playtest_record', { workspace: ws, minutes: 5 }, { defaultWorkspace: ws })
  await callTool('game_playtest_record', { workspace: ws, minutes: 6, wish: '加个远程怪' }, { defaultWorkspace: ws })

  writeFakeJob(ws, { id: 'job-t1', preset: 'unity_editmode_tests', label: 'EditMode 测试', status: 'passed', started_at: '2026-12-23 10:00:00', finished_at: '2026-12-23 10:00:30', tests: { total: 8, passed: 8, failed: 0, result: 'Passed' } })
  writeFakeJob(ws, { id: 'job-b1', preset: 'unity_build_windows', label: 'Windows 打包', status: 'passed', started_at: '2026-12-23 10:01:00', finished_at: '2026-12-23 10:01:40' })
  writeFakeJob(ws, { id: 'job-bridge', preset: 'unity_bridge', label: '桥动作', status: 'failed', started_at: '2026-12-23 10:02:00', finished_at: '2026-12-23 10:02:05' })

  const studio = await startStudio(ws, { open: false })
  try {
    let state = (await fetchJson(studio.url + 'api/state')).data
    assert.equal(state.version_number, 2)
    assert.equal(state.version.title, '第二版')
    assert.deepEqual(state.changes, ['加了新武器', '怪更聪明', '多了一条命'])
    assert.equal(state.last_playtest.wish, '加个远程怪')
    assert.equal('fun' in state.last_playtest, false)
    assert.equal(state.facts.latest_test.job_id, 'job-t1')
    assert.equal(state.facts.latest_test.passed, 8)
    assert.equal(state.facts.latest_test.total, 8)
    assert.equal(state.facts.latest_build.job_id, 'job-b1')
    assert.equal(state.facts.version_number, 2)
    assert.equal('exportable' in state.facts, true)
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
    assert.match(state.error.human, /复制开工指令给外部 AI 修/)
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

test('studio: playtest API writes playtests.json without score fields and rejects invalid input', async () => {
  const ws = tempDir()
  initDemo(ws)
  const studio = await startStudio(ws, { open: false })
  const postJson = (url, body) => fetchJson(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  try {
    const first = await postJson(studio.url + 'api/playtests', { minutes: 7.5, stuck: '不知道往哪走', bored: '有点简单', wish: '加一种远程怪' })
    assert.equal(first.status, 200)
    assert.equal(first.data.ok, true)
    assert.equal(first.data.playtest.id, 'pt-1')
    assert.equal('fun' in first.data.playtest, false)
    assert.equal(first.data.playtest.minutes, 7.5)
    assert.equal('compare' in first.data, false)

    const second = await postJson(studio.url + 'api/playtests', { minutes: 4, stuck: '', bored: '太难了', wish: '简单点' })
    assert.equal(second.data.ok, true)
    assert.equal('fun' in second.data.playtest, false)
    assert.equal('compare' in second.data, false)
    assert.match(second.data.playtest.build_label || '', /^$/)
    assert.equal(readPlaytests(ws).playtests.length, 2)

    const bad = await postJson(studio.url + 'api/playtests', { minutes: 9999, wish: '太久' })
    assert.equal(bad.status, 400)
    assert.equal(bad.data.ok, false)
    assert.match(bad.data.message, /minutes/)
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
    assert.ok(html.includes('版本变更'))
    assert.ok(html.includes('工程状态'))
    assert.doesNotMatch(html, STUDIO_BANNED)
  } finally {
    if (child.exitCode === null) {
      child.kill()
      await Promise.race([new Promise(resolve => child.once('exit', resolve)), new Promise(resolve => setTimeout(resolve, 2000))])
    }
  }
})

// ---------- 一键启动器 v1 + runtime/manifest.json ----------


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
  assert.equal(st.facts.latest_test.job_id, 'job-new-tests')
  assert.equal(st.facts.latest_build.job_id, 'job-new-build')
  assert.equal('stage' in st, false)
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

test('previews: successful intent screenshots are recorded in previews/index.json with snapshot ownership', async () => {
  const { ws } = makeSurvivorWorkspace()
  const shots = []
  const report = await runIntent(ws, 'tune_wave', { enemy: 'slime', at_second: 10, count: 2 }, {
    deps: {
      runPreset: async () => ({ ok: true, detail: '假跑通过' }),
      captureShot: async (rel) => { shots.push(rel); writePreviewPng(ws, rel, Date.now()); return { ok: true, detail: '截图已存到 ' + rel, file: rel } },
    },
  })
  assert.equal(report.ok, true, report.text)
  const idx = readPreviewIndex(ws)
  assert.equal(idx.length, 1)
  assert.equal(idx[0].file, shots[0])
  assert.equal(idx[0].version_seq, null)
  assert.equal(idx[0].snapshot_seq, 1)
})

// ===== 第 8 步：B 无头机器人矩阵模拟（schema 2）=====


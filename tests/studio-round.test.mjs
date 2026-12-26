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

test('v4: inbox append/done keeps raw records, round brief aggregates inputs and CLI/tools expose it', async () => {
  const { ws } = makeSurvivorWorkspace()
  await addVersion(ws, { title: '第一版', summary: ['能走能打', '会刷怪'] })
  recordPlaytest(ws, { minutes: 4, stuck: '不知道往哪走', bored: '有点简单', wish: '加远程怪', build_label: '第 1 版' })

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
  assert.equal('fun' in brief.latest_playtest, false)
  assert.equal(brief.latest_playtest.stuck, '不知道往哪走')
  assert.equal(brief.latest_playtest.bored, '有点简单')
  assert.equal(brief.latest_playtest.wish, '加远程怪')
  assert.equal('sim' in brief, false)
  assert.equal(typeof brief.stale.build, 'boolean')
  assert.match(brief.instruction, /按 round brief 完成本轮修改/)
  assert.ok(brief.instruction.includes(path.resolve(ws)))

  const briefText = formatRoundBrief(brief)
  assert.match(briefText, /未处理的收件箱（1 条）/)
  assert.match(briefText, /请修一下上次出错的地方/)
  assert.match(briefText, /最新试玩反馈：/)
  assert.match(briefText, /卡住：不知道往哪走/)
  assert.match(briefText, /最想改的一件事：加远程怪/)
  assert.match(briefText, /收尾要求：/)
  assert.match(briefText, /game_version_add/)
  assert.match(briefText, /game_inbox_done/)
  assert.doesNotMatch(briefText, /机器人试跑|试玩分数|试玩四问|达标|门槛|这一轮|底板|sim/i)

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

test('v4: studio handoff page + pending count, reflects version facts, and exports runnable zip', async () => {
  const { ws, file: contentFile } = makeSurvivorWorkspace()
  await addVersion(ws, { title: '第一版', summary: ['能走能打'] })
  const studio = await startStudio(ws, { open: false })
  const postJson = (url, body) => fetchJson(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  try {
    const page = await (await fetch(studio.url)).text()
    assert.ok(page.includes('handoff-command'))
    assert.ok(page.includes('复制开工指令'))
    assert.ok(page.includes('交接指令'))
    assert.ok(page.includes('打开文件夹'))
    assert.ok(page.includes('未处理'))
    assert.equal(page.includes('claude -p'), false)
    assert.equal(page.includes('AI 命令'), false)
    assert.equal(page.includes('运行回合'), false)
    assert.doesNotMatch(page, /id="share-btn"[^>]*disabled/)
    assert.doesNotMatch(page, STUDIO_BANNED)

    // 没有打包好的 exe：导出返回明确错误；导出按钮在 state 里是 ready=false
    let state = (await fetchJson(studio.url + 'api/state')).data
    assert.equal(state.export.ready, false)
    assert.equal(state.facts.exportable, false)
    const noBuild = await postJson(studio.url + 'api/export', {})
    assert.equal(noBuild.status, 409)
    assert.equal(noBuild.data.ok, false)
    assert.match(noBuild.data.message, /还没有打包好的游戏/)
    assert.match(noBuild.data.message, /导出构建/)

    // 说一句话 → count + handoff instruction（含工作区路径与先调 brief/project_get 的要求）
    const said = await postJson(studio.url + 'api/inbox', { text: '怪太多了，少刷一点', kind: 'say' })
    assert.equal(said.status, 200)
    assert.equal(said.data.ok, true)
    assert.equal(said.data.count, 1)
    assert.equal(said.data.entry.id, 'ib-1')
    assert.match(said.data.instruction, /按 round brief 完成本轮修改/)
    assert.ok(said.data.instruction.includes(path.resolve(ws)))
    state = (await fetchJson(studio.url + 'api/state')).data
    assert.equal(state.inbox_count, 1)
    assert.match(state.handoff_instruction, /按 round brief 完成本轮修改/)
    assert.match(state.handoff_instruction, /先调 game_round_brief \/ game_project_get 再动手/)
    assert.ok(state.handoff_instruction.includes(path.resolve(ws)))
    assert.equal('ai_instruction' in state, false)
    assert.equal('round' in state, false)
    assert.equal(buildRoundBrief(ws).inbox.pending_count, 1)

    // 模拟外部 Agent 收尾：标 done + 写新版本 → 刷新 state 后未处理归零、版本号前进
    markInboxDone(ws, ['ib-1'])
    await addVersion(ws, { title: '第二版：少刷一点怪', summary: ['前期怪少了一点'] })
    state = (await fetchJson(studio.url + 'api/state')).data
    assert.equal(state.inbox_count, 0)
    assert.equal(state.version_number, 2)
    assert.equal(state.version.title, '第二版：少刷一点怪')
    const brief = buildRoundBrief(ws)
    assert.equal(brief.inbox.pending_count, 0)
    assert.equal(brief.version.seq, 2)

    // 阶段与机器人试跑已移除：state 只提供版本/工程事实
    assert.equal('stage' in state, false)
    assert.equal('sim' in state, false)
    assert.equal(state.facts.version_number, 2)
    assert.equal(state.facts.latest_test, null)
    assert.equal(state.facts.latest_build, null)
    assert.equal(state.facts.latest_preview, null)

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
    assert.equal(state.facts.exportable, true)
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

test('v6: removed AI execution routes return 404, page/docs stay clean and API table matches studio.mjs', async () => {
  const { ws } = makeSurvivorWorkspace()
  const studio = await startStudio(ws, { open: false })
  const postJson = (url, body) => fetchJson(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  try {
    const page = await (await fetch(studio.url)).text()
    assert.equal(page.includes('claude -p'), false)
    assert.equal(page.includes('AI 命令'), false)
    assert.equal(page.includes('运行回合'), false)
    assert.ok(page.includes('交接指令'))
    assert.ok(page.includes('复制开工指令'))
    assert.ok(page.includes('接入 Agent（只读）'))
    assert.doesNotMatch(page, STUDIO_BANNED)

    const state = (await fetchJson(studio.url + 'api/state')).data
    assert.equal('round' in state, false)
    assert.equal('ai_instruction' in state, false)
    assert.match(state.handoff_instruction, /先调 game_round_brief \/ game_project_get 再动手/)
    assert.match(state.handoff_instruction, /按 round brief 完成本轮修改/)

    const settings = (await fetchJson(studio.url + 'api/settings')).data
    assert.equal(settings.ok, true)
    assert.equal('ai_command' in settings, false)
    assert.equal('ai_clients' in settings, false)
    assert.equal('workspace' in settings, true)
    assert.equal('mode' in settings, true)

    const removed = [
      ['POST', 'api/round/run', {}],
      ['GET', 'api/rounds', null],
      ['POST', 'api/settings/ai', { command: 'node --version' }],
      ['POST', 'api/settings/ai/test', { command: 'node --version' }],
      ['POST', 'api/ai/bind', {}],
    ]
    for (const [method, rel, body] of removed) {
      const res = body ? await postJson(studio.url + rel, body) : await fetchJson(studio.url + rel, { method })
      assert.equal(res.status, 404, `${method} ${rel} must be 404`)
      assert.equal(res.data.ok, false)
    }
    assert.equal(fs.existsSync(path.join(ws, '.game-harness', 'studio', 'ai.json')), false)
    assert.equal(fs.existsSync(path.join(ws, '.game-harness', 'studio', 'rounds')), false)

    const source = fs.readFileSync(path.join(REPO_ROOT, 'lib', 'studio.mjs'), 'utf8')
    const sourceRoutes = new Set([...source.matchAll(/['"`](\/api\/[A-Za-z0-9_/-]+)/g)].map(match => match[1]))
    const docs = fs.readFileSync(path.join(REPO_ROOT, 'docs', 'studio.md'), 'utf8')
    const start = docs.indexOf('## HTTP API')
    assert.ok(start >= 0)
    const end = docs.indexOf('\n## ', start + 1)
    const table = docs.slice(start, end >= 0 ? end : undefined)
    const documented = new Set([...table.matchAll(/`(\/api\/[A-Za-z0-9_/-]+)(?:\?[^`]*)?`/g)].map(match => match[1]))
    assert.deepEqual([...sourceRoutes].filter(route => !documented.has(route)), [], 'docs/studio.md API table must cover every route')
    for (const [method, rel] of removed) {
      const route = '/' + rel
      assert.equal(sourceRoutes.has(route), false, `removed route must not exist: ${route}`)
      assert.equal(table.includes(route), false, `removed route must not be documented as available: ${route}`)
      assert.equal(new RegExp('\\| ' + method + ' \\| `' + route + '`').test(table), false)
    }
  } finally {
    await studio.close()
  }
})
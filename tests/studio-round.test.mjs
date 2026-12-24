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

test('v4: studio shows AI instruction + pending count, reflects version facts, and exports runnable zip', async () => {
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

    // 没有打包好的 exe：导出返回明确错误；导出按钮在 state 里是 ready=false
    let state = (await fetchJson(studio.url + 'api/state')).data
    assert.equal(state.export.ready, false)
    assert.equal(state.facts.exportable, false)
    const noBuild = await postJson(studio.url + 'api/export', {})
    assert.equal(noBuild.status, 409)
    assert.equal(noBuild.data.ok, false)
    assert.match(noBuild.data.message, /还没有打包好的游戏/)
    assert.match(noBuild.data.message, /导出构建/)

    // 说一句话 → count + instruction（含工作区路径与按 round brief 完成本轮修改）
    const said = await postJson(studio.url + 'api/inbox', { text: '怪太多了，少刷一点', kind: 'say' })
    assert.equal(said.status, 200)
    assert.equal(said.data.ok, true)
    assert.equal(said.data.count, 1)
    assert.equal(said.data.entry.id, 'ib-1')
    assert.match(said.data.instruction, /按 round brief 完成本轮修改/)
    assert.ok(said.data.instruction.includes(path.resolve(ws)))
    state = (await fetchJson(studio.url + 'api/state')).data
    assert.equal(state.inbox_count, 1)
    assert.match(state.ai_instruction, /按 round brief 完成本轮修改/)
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
    assert.ok(page.includes('交给 AI 修改'))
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
    assert.match(prompt, /不要修改测试断言或绕过校验/)
    assert.match(prompt, /intent tune_wave/)
    assert.doesNotMatch(prompt, /module|survivor-sim|tower-sim|门槛|试玩四问|底板|这一轮/)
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
    assert.match(state.round.error, /未完成/)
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
    assert.match(second.data.message, /已有 AI 任务正在运行/)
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

test('v5: round run missing CLI — 409 clear message, button disabled via state.round.available=false', async () => {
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
    assert.match(page, /交给 AI 修改/)
    assert.match(page, /先装好并登录 Claude Code，或按 docs\/studio\.md 配置自己的 AI 命令/)
    assert.doesNotMatch(page, STUDIO_BANNED)
  } finally {
    await studio.close()
  }
})

// ===== 第 8 步：C 无 Node 下载校验安装（mock 单测） =====


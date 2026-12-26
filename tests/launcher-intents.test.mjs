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
  assert.equal('modules' in manifest, false, '模组系统已移除，manifest 不再声明 modules')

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
  const setup = fs.readFileSync(path.join(REPO_ROOT, 'docs', 'getting-started.md'), 'utf8')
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

  // doctor --fix：整个 Unity 工程缺失时套默认底板；用临时编辑器路径保证无 Unity 的 CI 也会写 ProjectVersion.txt
  const bare = path.join(tempDir(), 'bare')
  fs.mkdirSync(bare, { recursive: true })
  initDemo(bare)
  const fakeUnity = path.join(home, 'Unity', '6000.7.1f1', 'Editor', 'Unity.exe')
  fs.mkdirSync(path.dirname(fakeUnity), { recursive: true })
  fs.writeFileSync(fakeUnity, '')
  updateProject(bare, { editor_path: fakeUnity })
  const fix2 = doctorFix(bare, { home })
  assert.ok(fix2.fixed.some(item => item.startsWith('scaffold:')))
  assert.ok(fs.existsSync(path.join(bare, 'UnityProject', 'ProjectSettings', 'ProjectVersion.txt')))
  assert.match(fix2.text, /已套用默认起手模板/)

  // CLI 入口：doctor --fix 退出 0 并输出人话
  const cli = spawnSync(process.execPath, [CLI_PATH, 'doctor', '--fix', '--workspace', ws], { encoding: 'utf8', env: { ...process.env, UNITY_EDITOR: fakeUnity } })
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
  assert.match(text, /\| 说明 \| 数据字段 \| 范围 \| 默认值 \|/)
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
  assert.match(gridReport.text, /内容操作只支持割草幸存者模板（survivor）和塔防模板（tower）/)
  assert.equal(gridReport.steps[0].step, 'read')

  await assert.rejects(() => runIntent(ws, 'delete_everything', {}), err => err.code === 'INVALID_INPUT' && /未知内容操作/.test(err.message))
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
  assert.match(knobs.stdout, /\| 说明 \| 数据字段 \| 范围 \| 默认值 \|/)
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
  await intentErr(ws2, 'tune_wave', { wave_index: 1, count: 2, at_second: 3 }, '塔防模板的 tune_wave 只接受 wave_index / enemy / count / hp_scale')
  await intentErr(ws2, 'tune_wave', { wave_index: 1, count: 2, speed: 2 }, '塔防模板的 tune_wave 只接受 wave_index / enemy / count / hp_scale')
  await intentErr(ws2, 'tune_wave', { wave_index: 1, enemy: '石巨人', count: 1 }, /^第 1 波里没有敌人「石巨人」（brute）。这一波的组：哥布林 ×5$/)
  await intentErr(ws2, 'tune_wave', { wave_index: 1, enemy: '哥布林', count: 5 }, /^这些值现在就是这样，没有需要改的：第 1 波/)
  await intentErr(ws2, 'tune_wave', { wave_index: 1, hp_scale: 1 }, /^这些值现在就是这样，没有需要改的：第 1 波/)
  await intentErr(ws2, 'tune_wave', { count: 2 }, /缺少参数 wave_index/)
  await intentErr(ws2, 'tune_wave', { wave_index: 6, count: 2 }, /wave_index/)
  await intentErr(ws2, 'tune_wave', { wave_index: 1, count: 51 }, /count/)
  await intentErr(ws2, 'tune_wave', { wave_index: 1, hp_scale: 20.1 }, /hp_scale/)
  await intentErr(ws2, 'tune_wave', { wave_index: 1, count: 2, foo: 1 }, /不认识的参数/)
})

test('tower intents: 测试/打包失败自动回滚，内容逐字节还原；跨模板与操作列表；MCP 工具', async () => {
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

  // 跨模板
  const surv = makeSurvivorWorkspace()
  const survBefore = fs.readFileSync(surv.file)
  await assert.rejects(() => runIntent(surv.ws, 'add_tower', { name: '激光塔' }, { skipUnity: true }), err => err.code === 'INVALID_INPUT' && err.message === '割草幸存者模板不能执行 add_tower；可用：tune_wave / add_enemy / add_upgrade')
  assert.deepEqual(fs.readFileSync(surv.file), survBefore)
  assert.equal(listSnapshots(surv.ws).length, 0)

  const tower2 = makeTowerWorkspace()
  const tBefore = fs.readFileSync(tower2.file)
  await assert.rejects(() => runIntent(tower2.ws, 'add_enemy', { name: '新敌人' }, { skipUnity: true }), err => err.code === 'INVALID_INPUT' && err.message === '塔防模板不能执行 add_enemy；可用：tune_wave / add_tower')
  await assert.rejects(() => runIntent(tower2.ws, 'add_upgrade', { name: '新升级', kind: 'damage_pct', value: 0.2 }, { skipUnity: true }), err => err.code === 'INVALID_INPUT' && err.message === '塔防模板不能执行 add_upgrade；可用：tune_wave / add_tower')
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
  assert.equal(tools.some(item => item.name === 'game_tower_sim'), false, 'robot sim tools must be removed')
  assert.equal(tools.some(item => item.name === 'game_survivor_sim'), false, 'robot sim tools must be removed')

  // CLI 入口必须放行塔防内容操作，再由 runIntent 按模板分派报错
  const cliTower = spawnSync(process.execPath, [CLI_PATH, 'intent', 'add_tower', '--json', '{"name":"激光塔"}', '--workspace', tower2.ws, '--no-unity', '--no-shot'], { encoding: 'utf8' })
  assert.equal(cliTower.status, 0, cliTower.stderr || cliTower.stdout)
  assert.match(cliTower.stdout, /完成 · add_tower/)
  assert.match(fs.readFileSync(tower2.file, 'utf8'), /"激光塔"/)
  const cliWrong = spawnSync(process.execPath, [CLI_PATH, 'intent', 'add_tower', '--json', '{"name":"激光塔"}', '--workspace', surv.ws, '--no-unity', '--no-shot'], { encoding: 'utf8' })
  assert.equal(cliWrong.status, 1)
  assert.match(cliWrong.stdout + cliWrong.stderr, /割草幸存者模板不能执行 add_tower；可用：tune_wave \/ add_enemy \/ add_upgrade/)
})


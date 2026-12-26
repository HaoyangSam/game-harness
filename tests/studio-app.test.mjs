import {
  test, assert, fs, os, path, spawn, createHash,
  CLI_PATH, REPO_ROOT, initProject, readProject, loadManifest,
  startStudio, renderStudioPage, tempDir, initDemo, writeFakeJob, STUDIO_BANNED,
} from './helpers.mjs'
import { addRecentProject, readRecentProjects, studioRecentFile } from '../lib/studio.mjs'

function testEnv(home) {
  return {
    ...process.env,
    HOME: home,
    USERPROFILE: home,
    APPDATA: path.join(home, 'AppData', 'Roaming'),
  }
}

function sha256File(file) {
  try { return createHash('sha256').update(fs.readFileSync(file)).digest('hex') } catch { return null }
}

async function apiJson(url, options) {
  const res = await fetch(url, options)
  let data = null
  try { data = await res.json() } catch { data = null }
  return { status: res.status, data }
}

function postJson(url, body) {
  return apiJson(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) })
}

function qs(ws) {
  return '?ws=' + encodeURIComponent(ws)
}

test('studio app: GET / has project-home skeleton and 7 nav items with no banned copy', () => {
  const page = renderStudioPage()
  assert.ok(page.includes('项目首页'))
  assert.ok(page.includes('新建项目'))
  assert.ok(page.includes('打开已有项目'))
  assert.ok(page.includes('最近打开'))
  for (const label of ['总览', '预览', '版本', '试玩与反馈', 'AI 任务', '构建与导出', '环境与设置']) {
    assert.ok(page.includes(label), `页面应包含导航项：${label}`)
  }
  assert.equal((page.match(/data-nav=/g) || []).length, 7)
  assert.ok(page.includes('← 所有项目'))
  assert.equal((page.match(/<script>/g) || []).length, 1)
  const script = page.match(/<script>([\s\S]*)<\/script>/)[1]
  new Function(script)
  assert.doesNotMatch(page, STUDIO_BANNED)
  assert.doesNotMatch(page, /stage\b|\bsim\b|verdict|评分|打分|阶段/)
})

test('studio app: home mode rejects project API without ws and returns 403 for invalid or outside ws', async () => {
  const home = tempDir('gh-studio-home-')
  const root = tempDir('gh-studio-root-')
  const outside = tempDir('gh-studio-outside-')
  initDemo(outside)
  const notProject = path.join(root, 'not-a-project')
  fs.mkdirSync(notProject, { recursive: true })
  const studio = await startStudio(null, { open: false, port: 0, root, home, env: testEnv(home) })
  try {
    for (const endpoint of ['api/state', 'api/jobs', 'api/rounds', 'api/exports', 'api/settings', 'api/doctor']) {
      const res = await apiJson(studio.url + endpoint)
      assert.equal(res.status, 400, `${endpoint} 没有 ws 时应拒绝`)
      assert.equal(res.data.ok, false)
      assert.equal(res.data.code, 'WS_REQUIRED')
    }
    const relative = await apiJson(studio.url + 'api/state?ws=' + encodeURIComponent('relative/project'))
    assert.equal(relative.status, 403)
    assert.equal(relative.data.code, 'WS_FORBIDDEN')
    for (const bad of [outside, notProject, path.join(root, 'missing-dir')]) {
      const res = await apiJson(studio.url + 'api/state' + qs(bad))
      assert.equal(res.status, 403, `不允许访问未注册/越界路径：${bad}`)
      assert.equal(res.data.code, 'WS_FORBIDDEN')
    }
    const list = await apiJson(studio.url + 'api/projects')
    assert.equal(list.status, 200)
    assert.equal(list.data.ok, true)
    assert.equal(list.data.root, path.resolve(root))
    assert.equal(list.data.templates.length, 4)
    assert.deepEqual(list.data.templates.map(t => t.id), ['survivor', 'tower', 'grid', 'rollball'])
  } finally {
    await studio.close()
    for (const dir of [home, root, outside]) fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('studio app: bound workspace keeps legacy /api/state without ws and old placeholder fields stay absent', async () => {
  const home = tempDir('gh-studio-home-')
  const root = tempDir('gh-studio-root-')
  const ws = tempDir('gh-studio-bound-')
  initDemo(ws)
  const studio = await startStudio(ws, { open: false, port: 0, root, home, env: testEnv(home) })
  try {
    const state = await apiJson(studio.url + 'api/state')
    assert.equal(state.status, 200)
    assert.equal(state.data.ok, true)
    assert.equal(state.data.workspace, path.resolve(ws))
    assert.equal(state.data.game.name, '占位肉鸽')
    assert.equal(state.data.project.name, '占位肉鸽')
    assert.equal(typeof state.data.project.template_label, 'string')
    assert.equal(typeof state.data.project.mode_label, 'string')
    assert.ok(Array.isArray(state.data.next_steps))
    assert.ok(state.data.next_steps.some(item => item.key === 'no_build'))
    assert.ok(Array.isArray(state.data.playtests))
    assert.ok(Array.isArray(state.data.inbox_pending))
    assert.equal(state.data.stage, undefined)
    assert.equal(state.data.sim, undefined)
    assert.ok(!Object.prototype.hasOwnProperty.call(state.data, 'stage'))
    assert.ok(!Object.prototype.hasOwnProperty.call(state.data, 'sim'))
    assert.ok(state.data.shots.latest_meta === null)
    assert.equal(state.data.shots.latest, null)
    for (const endpoint of ['api/snapshots', 'api/jobs', 'api/exports', 'api/rounds', 'api/settings']) {
      const res = await apiJson(studio.url + endpoint)
      assert.equal(res.status, 200, `${endpoint} 应保持可用`)
      assert.equal(res.data.ok, true)
    }
    const page = await fetch(studio.url).then(r => r.text())
    assert.equal((page.match(/data-nav=/g) || []).length, 7)
  } finally {
    await studio.close()
    for (const dir of [home, root, ws]) fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('studio app: CLI studio without --workspace starts on project home and serves /api/projects', async () => {
  const home = tempDir('gh-studio-home-')
  const root = tempDir('gh-studio-root-')
  fs.mkdirSync(home, { recursive: true })
  const child = spawn(process.execPath, [CLI_PATH, 'studio', '--no-open', '--port', '0', '--root', root], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: testEnv(home),
  })
  try {
    const url = await new Promise((resolve, reject) => {
      let out = ''
      const timer = setTimeout(() => reject(new Error('studio 没有按时启动：' + out)), 15000)
      child.stdout.on('data', chunk => {
        out += chunk.toString()
        const matched = out.match(/http:\/\/127\.0\.0\.1:\d+\//)
        if (matched) { clearTimeout(timer); resolve(matched[0]) }
      })
      child.stderr.on('data', chunk => { out += chunk.toString() })
      child.on('exit', code => { clearTimeout(timer); reject(new Error('studio 提前退出：' + code + ' ' + out)) })
    })
    const list = await apiJson(url + 'api/projects')
    assert.equal(list.status, 200)
    assert.equal(list.data.root, path.resolve(root))
    assert.equal(list.data.bound_workspace, null)
    const state = await apiJson(url + 'api/state')
    assert.equal(state.status, 400)
    assert.equal(state.data.code, 'WS_REQUIRED')
  } finally {
    if (child.exitCode === null) {
      child.kill()
      await Promise.race([new Promise(resolve => child.once('exit', resolve)), new Promise(resolve => setTimeout(resolve, 2000))])
    }
    for (const dir of [home, root]) fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('studio app: projects list discovers temp root projects and reports metadata', async () => {
  const home = tempDir('gh-studio-home-')
  const root = tempDir('gh-studio-root-')
  const wsA = path.join(root, 'SurvivorA')
  const wsB = path.join(root, 'TowerB')
  initProject(wsA, { name: '幸存者A', genre: '割草', core_loop: '走位', target_slice_minutes: 10 })
  initProject(wsB, { name: '塔防B', genre: '塔防', core_loop: '建塔', target_slice_minutes: 10 })
  fs.mkdirSync(path.join(wsA, 'nested', 'fake'), { recursive: true })
  fs.mkdirSync(path.join(root, 'plain-dir'), { recursive: true })
  const studio = await startStudio(null, { open: false, port: 0, root, home, env: testEnv(home) })
  try {
    const list = await apiJson(studio.url + 'api/projects')
    assert.equal(list.status, 200)
    assert.equal(list.data.projects.length, 2)
    const a = list.data.projects.find(p => p.path === path.resolve(wsA))
    const b = list.data.projects.find(p => p.path === path.resolve(wsB))
    assert.ok(a && b)
    assert.equal(a.valid, true)
    assert.equal(a.exists, true)
    assert.equal(a.broken, false)
    assert.equal(a.name, '幸存者A')
    assert.equal(a.version_number, 0)
    assert.equal(typeof a.template_label, 'string')
    assert.equal(typeof a.mtime_ms, 'number')
    assert.ok(a.mtime)
  } finally {
    await studio.close()
    for (const dir of [home, root]) fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('studio app: POST /api/projects creates a tower project through init+scaffold, rejects duplicates without overwriting', async () => {
  const home = tempDir('gh-studio-home-')
  const root = tempDir('gh-studio-root-')
  const outside = tempDir('gh-studio-outside-')
  const studio = await startStudio(null, { open: false, port: 0, root, home, env: testEnv(home) })
  try {
    const target = path.join(root, 'tower-demo')
    const created = await postJson(studio.url + 'api/projects', { name: '塔防测试', template: 'tower', dir: target })
    assert.equal(created.status, 201, JSON.stringify(created.data))
    assert.equal(created.data.ok, true)
    assert.equal(created.data.workspace, path.resolve(target))
    assert.ok(fs.existsSync(path.join(target, '.game-harness', 'project.json')))
    assert.ok(fs.existsSync(path.join(target, 'UnityProject', 'ProjectSettings', 'ProjectVersion.txt')))
    assert.ok(fs.existsSync(path.join(target, 'UnityProject', 'Assets', 'Game', 'Resources', 'tower-content.json')))
    assert.equal(JSON.parse(fs.readFileSync(path.join(target, '.game-harness', 'project.json'), 'utf8')).name, '塔防测试')
    assert.equal(created.data.project.template, 'tower')

    const recent = readRecentProjects(home)
    assert.ok(recent.some(item => item === path.resolve(target)))
    const list = await apiJson(studio.url + 'api/projects')
    const listed = list.data.projects.find(p => p.path === path.resolve(target))
    assert.ok(listed)
    assert.equal(listed.recent, true)
    assert.equal(listed.valid, true)
    assert.equal(listed.template, 'tower')

    const sentinel = path.join(target, 'keep-me.txt')
    fs.writeFileSync(sentinel, 'do not overwrite', 'utf8')
    const projectBefore = fs.readFileSync(path.join(target, '.game-harness', 'project.json'), 'utf8')
    const duplicate = await postJson(studio.url + 'api/projects', { name: '塔防测试', template: 'survivor', dir: target })
    assert.equal(duplicate.status, 409)
    assert.equal(duplicate.data.code, 'DIR_EXISTS')
    assert.equal(fs.readFileSync(sentinel, 'utf8'), 'do not overwrite')
    assert.equal(fs.readFileSync(path.join(target, '.game-harness', 'project.json'), 'utf8'), projectBefore)

    const outsideDir = path.join(outside, 'x')
    const outsideRes = await postJson(studio.url + 'api/projects', { name: '越界', template: 'survivor', dir: outsideDir })
    assert.equal(outsideRes.status, 400)
    assert.equal(outsideRes.data.code, 'DIR_OUTSIDE_ROOT')
    assert.equal(fs.existsSync(outsideDir), false)

    const badName = await postJson(studio.url + 'api/projects', { name: 'bad/name', template: 'survivor', dir: path.join(root, 'bad') })
    assert.equal(badName.status, 400)
    assert.equal(badName.data.code, 'INVALID_NAME')
    assert.equal(fs.existsSync(path.join(root, 'bad')), false)

    const badTemplate = await postJson(studio.url + 'api/projects', { name: '无模板', template: 'unknown', dir: path.join(root, 'bad-tpl') })
    assert.equal(badTemplate.status, 400)
    assert.equal(badTemplate.data.code, 'INVALID_TEMPLATE')

    const defaults = await postJson(studio.url + 'api/projects', { template: 'survivor' })
    assert.equal(defaults.status, 201, JSON.stringify(defaults.data))
    assert.equal(defaults.data.workspace, path.resolve(path.join(root, '我的游戏')))
    assert.equal(defaults.data.project.name, '我的游戏')
    assert.ok(fs.existsSync(path.join(root, '我的游戏', '.game-harness', 'project.json')))
    assert.ok(fs.existsSync(path.join(root, '我的游戏', 'UnityProject', 'ProjectSettings', 'ProjectVersion.txt')))
  } finally {
    await studio.close()
    for (const dir of [home, root, outside]) fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('studio app: open rejects non-project directories, recent read/write/remove never deletes disk and is capped at 20', async () => {
  const home = tempDir('gh-studio-home-')
  const root = tempDir('gh-studio-root-')
  const ws = tempDir('gh-studio-open-')
  initDemo(ws)
  const plain = tempDir('gh-studio-plain-')
  const studio = await startStudio(null, { open: false, port: 0, root, home, env: testEnv(home) })
  try {
    const missing = await postJson(studio.url + 'api/projects/open', { path: path.join(plain, 'does-not-exist') })
    assert.equal(missing.status, 400)
    const notProject = await postJson(studio.url + 'api/projects/open', { path: plain })
    assert.ok(notProject.status >= 400 && notProject.status < 500)
    assert.equal(notProject.data.ok, false)
    assert.equal(readRecentProjects(home).length, 0)

    const opened = await postJson(studio.url + 'api/projects/open', { path: ws })
    assert.equal(opened.status, 200)
    assert.equal(opened.data.ok, true)
    assert.equal(opened.data.project.name, '占位肉鸽')
    const recentFile = studioRecentFile(home)
    assert.ok(fs.existsSync(recentFile))
    assert.ok(Array.isArray(JSON.parse(fs.readFileSync(recentFile, 'utf8'))))
    assert.ok(readRecentProjects(home).some(item => item === path.resolve(ws)))
    const list = await apiJson(studio.url + 'api/projects')
    const listed = list.data.projects.find(p => p.path === path.resolve(ws))
    assert.ok(listed && listed.recent === true)

    const removed = await postJson(studio.url + 'api/projects/recent/remove', { path: ws })
    assert.equal(removed.status, 200)
    assert.equal(readRecentProjects(home).some(item => item === path.resolve(ws)), false)
    assert.ok(fs.existsSync(ws))
    assert.ok(fs.existsSync(path.join(ws, '.game-harness', 'project.json')))

    const dirs = []
    for (let i = 0; i < 25; i += 1) {
      const dir = tempDir('gh-studio-recent-')
      dirs.push(dir)
      addRecentProject(home, dir)
    }
    const capped = readRecentProjects(home)
    assert.equal(capped.length, 20)
    assert.equal(capped[0], path.resolve(dirs[24]))
    assert.equal(capped[19], path.resolve(dirs[5]))
    for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true })
  } finally {
    await studio.close()
    for (const dir of [home, root, ws, plain]) fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('studio app: jobs, rounds, exports read-only endpoints return expected structures', async () => {
  const home = tempDir('gh-studio-home-')
  const root = tempDir('gh-studio-root-')
  const ws = tempDir('gh-studio-data-')
  initDemo(ws)
  const studio = await startStudio(ws, { open: false, port: 0, root, home, env: testEnv(home) })
  try {
    const a = new Date(Date.now() - 120000).toISOString()
    const b = new Date(Date.now() - 60000).toISOString()
    const c = new Date().toISOString()
    writeFakeJob(ws, { id: 'job-tests', preset: 'unity_editmode_tests', label: 'EditMode 测试', status: 'passed', started_at: a, finished_at: b, exit_code: 0, tests: { total: 7, passed: 7, failed: 0, result: 'Passed' } })
    writeFakeJob(ws, { id: 'job-build', preset: 'unity_build_windows', label: 'Windows 构建', status: 'failed', started_at: b, finished_at: c, exit_code: 1, error: 'boom' })
    writeFakeJob(ws, { id: 'job-running', preset: 'unity_build_windows', label: 'Windows 构建', status: 'running', started_at: c })
    for (let i = 0; i < 22; i += 1) {
      const at = new Date(Date.now() - (300000 + i * 1000)).toISOString()
      writeFakeJob(ws, { id: 'job-old-' + i, preset: 'unity_compile', label: '编译检查', status: 'passed', started_at: at, finished_at: at, exit_code: 0 })
    }
    const jobs = await apiJson(studio.url + 'api/jobs')
    assert.equal(jobs.status, 200)
    assert.equal(jobs.data.ok, true)
    assert.equal(jobs.data.jobs.length, 20)
    assert.equal(jobs.data.running, 1)
    const first = jobs.data.jobs.find(j => j.id === 'job-tests')
    assert.ok(first)
    assert.equal(first.preset, 'unity_editmode_tests')
    assert.equal(first.status, 'passed')
    assert.equal(first.exit_code, 0)
    assert.equal(typeof first.elapsed_ms, 'number')
    assert.ok(first.elapsed_ms >= 59000)
    assert.deepEqual(first.tests, { passed: 7, failed: 0, total: 7, result: 'Passed' })
    const running = jobs.data.jobs.find(j => j.id === 'job-running')
    assert.ok(running && running.status === 'running' && running.finished_at === null)

    const badPreset = await postJson(studio.url + 'api/jobs/run', { preset: 'unity_open' })
    assert.equal(badPreset.status, 400)
    assert.equal(badPreset.data.code, 'INVALID_PRESET')
    const unknownPreset = await postJson(studio.url + 'api/jobs/run', { preset: 'whatever' })
    assert.equal(unknownPreset.status, 400)

    const exportsDir = path.join(ws, 'exports')
    fs.mkdirSync(exportsDir, { recursive: true })
    fs.writeFileSync(path.join(exportsDir, 'Game-v1.zip'), Buffer.alloc(1234, 1))
    fs.writeFileSync(path.join(exportsDir, 'notes.txt'), 'not a zip')
    const exportsRes = await apiJson(studio.url + 'api/exports')
    assert.equal(exportsRes.status, 200)
    assert.equal(exportsRes.data.ok, true)
    assert.equal(exportsRes.data.exports.length, 1)
    assert.equal(exportsRes.data.exports[0].name, 'Game-v1.zip')
    assert.equal(exportsRes.data.exports[0].bytes, 1234)
    assert.equal(typeof exportsRes.data.exports[0].mtime_ms, 'number')
    assert.equal(typeof exportsRes.data.ready, 'boolean')

    const roundDir = path.join(ws, '.game-harness', 'studio', 'rounds', 'round-001')
    fs.mkdirSync(roundDir, { recursive: true })
    fs.writeFileSync(path.join(roundDir, 'prompt.md'), '# test prompt\n把第 2 波改简单一点', 'utf8')
    fs.writeFileSync(path.join(roundDir, 'run.log'), [
      'started_at: 2026-12-26T01:00:00.000Z',
      'before_version: 2',
      'echo output',
      '--- result ---',
      'finished_at: 2026-12-26T01:02:00.000Z',
      'elapsed_ms: 120000',
      'exit_code: 0',
      'timed_out: false',
      'inbox_cleared: true',
      'before_version: 2',
      'after_version: 3',
      'version_plus_one: true',
      'ok: false',
      'ok_steps: 3',
      'missing_steps: review | shots',
    ].join('\n'), 'utf8')
    const incompleteDir = path.join(ws, '.game-harness', 'studio', 'rounds', 'round-002')
    fs.mkdirSync(incompleteDir, { recursive: true })
    fs.writeFileSync(path.join(incompleteDir, 'prompt.md'), '# second prompt', 'utf8')

    const rounds = await apiJson(studio.url + 'api/rounds')
    assert.equal(rounds.status, 200)
    assert.equal(rounds.data.ok, true)
    assert.equal(rounds.data.running, false)
    assert.equal(rounds.data.current_id, null)
    assert.equal(rounds.data.rounds.length, 2)
    const r1 = rounds.data.rounds.find(r => r.id === 'round-001')
    assert.ok(r1)
    assert.equal(r1.started_at, '2026-12-26T01:00:00.000Z')
    assert.equal(r1.elapsed_ms, 120000)
    assert.equal(r1.status, 'failed')
    assert.equal(r1.status_label, '失败')
    assert.equal(r1.has_missing_steps, true)
    assert.deepEqual(r1.missing_steps, ['review', 'shots'])
    assert.equal(r1.version_incremented, true)
    assert.equal(r1.exit_code, 0)
    assert.ok(r1.prompt_excerpt.includes('第 2 波'))
    assert.ok(r1.log_tail.includes('--- result ---'))
    assert.equal(r1.prompt_path, '.game-harness/studio/rounds/round-001/prompt.md')
    assert.equal(r1.log_path, '.game-harness/studio/rounds/round-001/run.log')
    const r2 = rounds.data.rounds.find(r => r.id === 'round-002')
    assert.ok(r2)
    assert.equal(r2.status, 'incomplete')
    assert.equal(r2.has_missing_steps, false)
    assert.equal(r2.version_incremented, false)

    const snaps = await apiJson(studio.url + 'api/snapshots')
    assert.equal(snaps.status, 200)
    assert.ok(Array.isArray(snaps.data.snapshots))
    assert.ok(Array.isArray(snaps.data.versions))
  } finally {
    await studio.close()
    for (const dir of [home, root, ws]) fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('studio app: AI bind writes temp HOME config with backup, is idempotent, points to current ws; real ~/.claude.json untouched', async () => {
  const home = tempDir('gh-studio-home-')
  const root = tempDir('gh-studio-root-')
  const ws = tempDir('gh-studio-bind-')
  initDemo(ws)
  const realClaude = path.join(os.homedir(), '.claude.json')
  const realBefore = sha256File(realClaude)
  const manifest = loadManifest(REPO_ROOT)
  const serverName = manifest.mcp.server_name
  fs.mkdirSync(path.join(home, '.claude'), { recursive: true })
  const configFile = path.join(home, '.claude.json')
  const oldWorkspace = path.join(home, 'old-project')
  fs.writeFileSync(configFile, JSON.stringify({
    theme: 'dark',
    mcpServers: {
      [serverName]: { command: 'node', args: ['old.js', '--workspace', oldWorkspace] },
      other: { command: 'echo', args: ['keep'] },
    },
  }, null, 2), 'utf8')
  const studio = await startStudio(ws, { open: false, port: 0, root, home, env: testEnv(home) })
  try {
    const before = await apiJson(studio.url + 'api/settings')
    assert.equal(before.status, 200)
    const codeClient = before.data.ai_clients.find(c => c.id === 'claude_code')
    assert.ok(codeClient, '应列出 Claude Code 客户端')
    assert.equal(codeClient.installed, true)
    assert.equal(codeClient.points_to_current, false)
    assert.equal(codeClient.configured_workspace.toLowerCase(), oldWorkspace.toLowerCase())
    const cursorClient = before.data.ai_clients.find(c => c.id === 'cursor')
    assert.ok(cursorClient)
    assert.equal(cursorClient.installed, false)

    const first = await postJson(studio.url + 'api/ai/bind', {})
    assert.equal(first.status, 200, JSON.stringify(first.data))
    assert.equal(first.data.ok, true)
    const firstCode = first.data.results.find(r => r.id === 'claude_code')
    assert.ok(firstCode)
    assert.equal(firstCode.status, 'updated')
    assert.ok(firstCode.backup && fs.existsSync(firstCode.backup), '第一次改写前应有备份')
    const backupJson = JSON.parse(fs.readFileSync(firstCode.backup, 'utf8'))
    assert.equal(backupJson.mcpServers[serverName].args[backupJson.mcpServers[serverName].args.indexOf('--workspace') + 1].toLowerCase(), oldWorkspace.toLowerCase())
    const afterConfig = JSON.parse(fs.readFileSync(configFile, 'utf8'))
    assert.equal(afterConfig.theme, 'dark')
    assert.ok(afterConfig.mcpServers.other)
    const args = afterConfig.mcpServers[serverName].args
    const idx = args.indexOf('--workspace')
    assert.ok(idx >= 0, '配置参数里应有 --workspace')
    assert.equal(path.resolve(args[idx + 1]).toLowerCase(), path.resolve(ws).toLowerCase())
    const afterClient = first.data.clients.find(c => c.id === 'claude_code')
    assert.equal(afterClient.points_to_current, true)
    assert.equal(afterClient.config_status, 'current')
    const backupsAfterFirst = fs.readdirSync(home).filter(name => name.startsWith('.claude.json.bak-'))
    assert.equal(backupsAfterFirst.length, 1)

    const second = await postJson(studio.url + 'api/ai/bind', {})
    assert.equal(second.status, 200)
    const secondCode = second.data.results.find(r => r.id === 'claude_code')
    assert.equal(secondCode.status, 'unchanged')
    assert.equal(secondCode.backup, null)
    const backupsAfterSecond = fs.readdirSync(home).filter(name => name.startsWith('.claude.json.bak-'))
    assert.equal(backupsAfterSecond.length, 1)
    assert.equal(sha256File(realClaude), realBefore, '真实 ~/.claude.json 前后哈希必须一致')
  } finally {
    await studio.close()
    for (const dir of [home, root, ws]) fs.rmSync(dir, { recursive: true, force: true })
    assert.equal(sha256File(realClaude), realBefore, '清理后真实 ~/.claude.json 哈希也必须一致')
  }
})

test('studio app: settings round-trip AI command and mode, invalid ai.json is rejected without overwrite', async () => {
  const home = tempDir('gh-studio-home-')
  const root = tempDir('gh-studio-root-')
  const ws = tempDir('gh-studio-settings-')
  initDemo(ws)
  const studio = await startStudio(ws, { open: false, port: 0, root, home, env: testEnv(home) })
  try {
    const initial = await apiJson(studio.url + 'api/settings')
    assert.equal(initial.status, 200)
    assert.equal(initial.data.doctor.items.length, 4)
    assert.equal(initial.data.mode.current, 'guided')
    assert.equal(initial.data.mode.choices.length, 2)
    assert.equal(initial.data.ai_command.env_name, 'GH_AI_CMD')
    assert.equal(initial.data.ai_command.available, true)
    assert.equal(initial.data.ai_command.file, '.game-harness/studio/ai.json')

    const saved = await postJson(studio.url + 'api/settings/ai', { command: 'node --version' })
    assert.equal(saved.status, 200, JSON.stringify(saved.data))
    const aiFile = path.join(ws, '.game-harness', 'studio', 'ai.json')
    assert.equal(JSON.parse(fs.readFileSync(aiFile, 'utf8')).command, 'node --version')
    const afterSave = await apiJson(studio.url + 'api/settings')
    assert.equal(afterSave.data.ai_command.command_text, 'node --version')
    assert.equal(afterSave.data.ai_command.effective_command, 'node --version')

    const cleared = await postJson(studio.url + 'api/settings/ai', { command: '' })
    assert.equal(cleared.status, 200)
    assert.equal(JSON.parse(fs.readFileSync(aiFile, 'utf8')).command, undefined)

    const tested = await postJson(studio.url + 'api/settings/ai/test', { command: '"' + process.execPath + '" --version' })
    assert.equal(tested.status, 200)
    assert.equal(tested.data.ok, true)
    assert.equal(tested.data.exit_code, 0)
    assert.ok(String(tested.data.output).includes('v' + process.versions.node))

    const badTest = await postJson(studio.url + 'api/settings/ai/test', { command: 'definitely-not-a-real-command-gh-test' })
    assert.equal(badTest.status, 200)
    assert.equal(badTest.data.ok, false)

    const modeRes = await postJson(studio.url + 'api/settings/mode', { mode: 'free' })
    assert.equal(modeRes.status, 200)
    assert.equal(modeRes.data.mode, 'free')
    assert.equal(readProject(ws).mode, 'free')
    const badMode = await postJson(studio.url + 'api/settings/mode', { mode: 'auto' })
    assert.equal(badMode.status, 400)
    assert.equal(badMode.data.code, 'INVALID_MODE')

    fs.writeFileSync(aiFile, '{ this is not json', 'utf8')
    const brokenSettings = await apiJson(studio.url + 'api/settings')
    assert.equal(brokenSettings.status, 200)
    assert.equal(brokenSettings.data.ai_command.valid, false)
    assert.ok(brokenSettings.data.ai_command.error)
    const rejected = await postJson(studio.url + 'api/settings/ai', { command: 'node --version' })
    assert.equal(rejected.status, 409)
    assert.equal(rejected.data.code, 'AI_CONFIG_INVALID')
    assert.equal(fs.readFileSync(aiFile, 'utf8'), '{ this is not json')
  } finally {
    await studio.close()
    for (const dir of [home, root, ws]) fs.rmSync(dir, { recursive: true, force: true })
  }
})
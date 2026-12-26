import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { createHash } from 'node:crypto'
import {
  CLI_PATH, REPO_ROOT, tempDir, loadManifest, spawnSync,
} from './helpers.mjs'
import {
  runSetup, runSetupWithConfirmation, setupChangeLines, setupExitCode, formatSetupReport, detectMachine, queryUnityChangeset,
  unityHubInstallArgs, nodeBootstrapPlan, SETUP_ACTION_STATUSES, REQUIRED_SETUP_ACTIONS,
  WINGET_HUB_ARGS,
} from '../lib/setup.mjs'

const NODE_PAYLOAD = Buffer.from('fake-node-msi-bytes-for-setup-test')
const NODE_SHA = createHash('sha256').update(NODE_PAYLOAD).digest('hex')
const HUB_URL = 'https://unity.com/download'

function cloneManifest(overrides = {}) {
  const manifest = JSON.parse(JSON.stringify(loadManifest(REPO_ROOT)))
  manifest.node = {
    ...manifest.node,
    version: 'v22.9.9',
    download_url: 'https://nodejs.org/dist/v22.9.9/node-v22.9.9-x64.msi',
    sha256: NODE_SHA,
    size_bytes: NODE_PAYLOAD.length,
  }
  manifest.unity = { ...manifest.unity, recommended: '6000.7.1f1', changeset: '' }
  return Object.assign(manifest, overrides)
}

function makeRepo({ templates = 4 } = {}) {
  const repo = tempDir('gh-setup-repo-')
  const dirs = ['templates/survivor-slice', 'templates/tower-slice', 'templates/unity-slice', 'templates/rollball-3d']
  for (const dir of dirs.slice(0, templates)) fs.mkdirSync(path.join(repo, ...dir.split('/')), { recursive: true })
  fs.mkdirSync(path.join(repo, 'bin'), { recursive: true })
  fs.writeFileSync(path.join(repo, 'bin', 'game-harness.mjs'), '// fixture\n')
  return repo
}

function writeFile(file, text = 'x') {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, text)
  return file
}

function makeBase(overrides = {}) {
  const sandbox = tempDir('gh-setup-base-')
  const home = path.join(sandbox, 'home')
  fs.mkdirSync(home, { recursive: true })
  const hubExe = writeFile(path.join(sandbox, 'Unity Hub', 'Unity Hub.exe'))
  const editorRoot = path.join(sandbox, 'Editors')
  writeFile(path.join(editorRoot, '6000.7.1f1', 'Editor', 'Unity.exe'))
  const licenseFile = writeFile(path.join(sandbox, 'Unity', 'Unity_lic.ulf'))
  const repoRoot = overrides.repoRoot || makeRepo()
  const manifest = overrides.manifest || cloneManifest()
  const base = {
    repoRoot,
    manifest,
    nodeVersion: 'v22.23.2',
    env: {},
    platform: 'win32',
    home,
    hubPaths: [hubExe],
    editorRoots: [editorRoot],
    programRoots: [],
    registryQuery: () => '',
    wingetPath: null,
    licenseFile,
    tempDir: path.join(sandbox, 'tmp'),
    fetchImpl: async () => { throw new Error('本用例不应发起网络请求') },
    spawn: () => { throw new Error('本用例不应执行安装命令') },
    fetchTimeoutMs: 200,
  }
  return { ...base, ...overrides }
}

function action(report, id) {
  return report.actions.find(item => item.id === id)
}

function spawnSpy(response = { status: 0, stdout: '', stderr: '' }) {
  const calls = []
  const fn = (cmd, args, opts) => {
    calls.push({ cmd, args: [...args], opts })
    return typeof response === 'function' ? response(cmd, args, opts) : response
  }
  return { calls, fn }
}

function fetchSpy(handler) {
  const calls = []
  const fn = async (url, opts) => {
    calls.push({ url, opts })
    return handler(url, opts)
  }
  return { calls, fn }
}

function nodePayloadResponse() {
  return { ok: true, status: 200, arrayBuffer: async () => NODE_PAYLOAD.buffer.slice(NODE_PAYLOAD.byteOffset, NODE_PAYLOAD.byteOffset + NODE_PAYLOAD.byteLength) }
}

test('setup: Node missing downloads official MSI, verifies sha256, then calls msiexec', async () => {
  const spy = spawnSpy({ status: 0 })
  const fetcher = fetchSpy(() => nodePayloadResponse())
  const base = makeBase({ nodeVersion: 'v20.1.0', spawn: spy.fn, fetchImpl: fetcher.fn })
  const report = await runSetup(base)
  const node = action(report, 'node')
  assert.equal(node.status, 'installed')
  assert.match(node.detail, /sha256 匹配/)
  assert.equal(fetcher.calls.length, 1)
  assert.equal(fetcher.calls[0].url, 'https://nodejs.org/dist/v22.9.9/node-v22.9.9-x64.msi')
  assert.equal(spy.calls.length, 1)
  assert.equal(spy.calls[0].cmd, 'msiexec')
  assert.deepEqual(spy.calls[0].args.slice(0, 2), ['/i', path.join(base.tempDir, 'node-v22.9.9-x64.msi')])
  assert.deepEqual(spy.calls[0].args.slice(2), ['/qb', '/norestart'])
  assert.equal(report.ok, true)
  assert.equal(setupExitCode(report), 0)
})

test('setup: Node sha256 mismatch stops and never calls the installer', async () => {
  const spy = spawnSpy({ status: 0 })
  const tampered = Buffer.from('tampered-node-msi-bytes')
  const fetcher = fetchSpy(() => ({
    ok: true, status: 200,
    arrayBuffer: async () => tampered.buffer.slice(tampered.byteOffset, tampered.byteOffset + tampered.byteLength),
  }))
  const base = makeBase({ nodeVersion: 'v20.1.0', spawn: spy.fn, fetchImpl: fetcher.fn })
  const report = await runSetup(base)
  const node = action(report, 'node')
  assert.equal(node.status, 'failed')
  assert.match(node.detail, /sha256 校验不符/)
  assert.match(node.detail, /未调用安装器/)
  assert.equal(spy.calls.length, 0, '哈希不符时绝不能调用安装器')
  assert.equal(fs.existsSync(path.join(base.tempDir, 'node-v22.9.9-x64.msi')), false)
  assert.equal(report.ok, false)
  assert.equal(setupExitCode(report), 1)
})

test('setup: Node already satisfied skips install and network; full-ready run is idempotent', async () => {
  const spy = spawnSpy({ status: 0 })
  const fetcher = fetchSpy(() => nodePayloadResponse())
  const base = makeBase({ spawn: spy.fn, fetchImpl: fetcher.fn })
  const first = await runSetup(base)
  assert.equal(first.ok, true)
  assert.equal(setupExitCode(first), 0)
  const node = action(first, 'node')
  assert.equal(node.status, 'ok')
  assert.match(node.detail, /Node v22\.23\.2/)
  assert.equal(spy.calls.length, 0)
  assert.equal(fetcher.calls.length, 0)
  for (const id of REQUIRED_SETUP_ACTIONS) {
    assert.ok(['ok', 'installed', 'fixed'].includes(action(first, id).status), `${id} 应为就绪状态`)
  }
  const second = await runSetup(base)
  assert.equal(second.ok, true)
  assert.equal(spy.calls.length, 0)
  assert.equal(fetcher.calls.length, 0)
  assert.deepEqual(second.actions, first.actions)
})

test('setup: missing Hub uses winget exact args when winget is available', async () => {
  const sandbox = tempDir('gh-setup-winget-')
  const binDir = path.join(sandbox, 'bin')
  writeFile(path.join(binDir, 'winget.exe'))
  const spy = spawnSpy({ status: 0, stdout: 'installed', stderr: '' })
  const base = makeBase({
    hubPaths: [],
    editorRoots: [],
    env: { PATH: binDir, LOCALAPPDATA: path.join(sandbox, 'local') },
    wingetPath: undefined,
    spawn: spy.fn,
  })
  const detected = detectMachine(base)
  assert.equal(detected.unity_hub.ok, false)
  assert.equal(detected.unity_hub.winget_available, true)
  const report = await runSetup(base)
  const hub = action(report, 'unity_hub')
  assert.equal(hub.status, 'installed')
  assert.equal(spy.calls.length, 1)
  assert.equal(spy.calls[0].cmd, 'winget')
  assert.deepEqual(spy.calls[0].args, [...WINGET_HUB_ARGS])
  assert.match(action(report, 'unity_editor').manual_hint || '', /Installs → Install Editor/)
})

test('setup: missing Hub without winget returns official link and manual steps', async () => {
  const spy = spawnSpy({ status: 0 })
  const base = makeBase({ hubPaths: [], editorRoots: [], wingetPath: null, spawn: spy.fn })
  const report = await runSetup(base)
  const hub = action(report, 'unity_hub')
  assert.equal(hub.status, 'manual')
  assert.match(hub.detail, /未找到 winget/)
  assert.ok(hub.manual_hint.includes(HUB_URL))
  assert.equal(spy.calls.length, 0)
  assert.equal(setupExitCode(report), 2)
})

test('setup: missing Editor with Hub uses official headless install with version and changeset', async () => {
  const manifest = cloneManifest()
  manifest.unity.changeset = 'abc123def456'
  const spy = spawnSpy({ status: 0, stdout: '', stderr: '' })
  const fetcher = fetchSpy(() => { throw new Error('清单已有 changeset 时不应查询 Release API') })
  const base = makeBase({ manifest, editorRoots: [], spawn: spy.fn, fetchImpl: fetcher.fn })
  const report = await runSetup(base)
  const editor = action(report, 'unity_editor')
  assert.equal(editor.status, 'installed')
  assert.equal(fetcher.calls.length, 0)
  assert.equal(spy.calls.length, 1)
  assert.equal(spy.calls[0].cmd, base.hubPaths[0])
  assert.deepEqual(spy.calls[0].args, ['--', '--headless', 'install', '--version', '6000.7.1f1', '--changeset', 'abc123def456'])
  assert.deepEqual(unityHubInstallArgs('6000.7.1f1', 'abc123def456'), spy.calls[0].args)
  assert.equal(setupExitCode(report), 0)
})

test('setup: missing changeset queries Unity Release API; dry-run prints command without spawn; failure becomes manual', async () => {
  const manifest = cloneManifest()
  manifest.unity.changeset = ''
  const fetcher = fetchSpy(() => ({
    ok: true, status: 200,
    json: async () => ({ results: [{ version: '6000.7.1f1', shortRevision: 'deadbeefcafe' }] }),
  }))
  const spy = spawnSpy({ status: 0 })
  const base = makeBase({ manifest, editorRoots: [], fetchImpl: fetcher.fn, spawn: spy.fn })
  const dry = await runSetup({ ...base, dryRun: true })
  const dryEditor = action(dry, 'unity_editor')
  assert.equal(dryEditor.status, 'skipped')
  assert.match(dryEditor.detail, /--headless install --version 6000\.7\.1f1 --changeset deadbeefcafe/)
  assert.equal(fetcher.calls.length, 1)
  assert.match(fetcher.calls[0].url, /^https:\/\/services\.api\.unity\.com\/unity\/editor\/release\/v1\/releases\?/)
  assert.match(fetcher.calls[0].url, /version=6000\.7\.1f1/)
  assert.equal(spy.calls.length, 0)

  const failFetch = fetchSpy(() => ({ ok: false, status: 503 }))
  const fail = await runSetup({ ...base, fetchImpl: failFetch.fn, spawn: spy.fn })
  const manualEditor = action(fail, 'unity_editor')
  assert.equal(manualEditor.status, 'manual')
  assert.match(manualEditor.detail, /无法获取 Unity 6000\.7\.1f1 的 changeset/)
  assert.match(manualEditor.manual_hint, /Installs → Install Editor/)
  assert.equal(spy.calls.length, 0)
  assert.equal(setupExitCode(fail), 2)
})

test('setup: Release API parser rejects missing or bogus changesets without fabricating URLs', async () => {
  const noHit = await queryUnityChangeset('6000.7.1f1', {
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ results: [] }) }),
  })
  assert.equal(noHit.changeset, '')
  assert.match(noHit.error, /没有找到/)
  assert.equal('url' in noHit, false)
  const bad = await queryUnityChangeset('6000.7.1f1', {
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ results: [{ version: '6000.7.1f1', shortRevision: 'bad value!' }] }) }),
  })
  assert.equal(bad.changeset, '')
})

test('setup: --check never calls spawn or fetch and does not modify the machine', async () => {
  const spy = spawnSpy({ status: 0 })
  const fetcher = fetchSpy(() => nodePayloadResponse())
  const manifest = cloneManifest()
  manifest.unity.changeset = ''
  const base = makeBase({
    manifest,
    nodeVersion: 'v20.1.0',
    hubPaths: [],
    editorRoots: [],
    wingetPath: null,
    spawn: spy.fn,
    fetchImpl: fetcher.fn,
  })
  const report = await runSetup({ ...base, check: true })
  assert.equal(spy.calls.length, 0, '--check 不能调用 spawn')
  assert.equal(fetcher.calls.length, 0, '--check 不应访问网络')
  assert.equal(action(report, 'node').status, 'skipped')
  assert.match(action(report, 'node').detail, /node-v22\.9\.9-x64\.msi/)
  assert.match(action(report, 'node').detail, new RegExp(NODE_SHA))
  assert.equal(action(report, 'unity_hub').status, 'manual')
  assert.equal(action(report, 'unity_editor').status, 'manual')
  assert.equal(action(report, 'unity_license').status, 'ok')
  assert.equal(action(report, 'templates').status, 'ok')
  assert.equal(fs.existsSync(path.join(base.tempDir, 'node-v22.9.9-x64.msi')), false)
  assert.equal(setupExitCode(report), 2)
})

test('setup: --dry-run prints commands including download URL and sha256 without spawning', async () => {
  const manifest = cloneManifest()
  manifest.unity.changeset = 'feedface1234'
  const spy = spawnSpy({ status: 0 })
  const fetcher = fetchSpy(() => nodePayloadResponse())
  const base = makeBase({ manifest, nodeVersion: 'v20.1.0', editorRoots: [], spawn: spy.fn, fetchImpl: fetcher.fn })
  const report = await runSetup({ ...base, dryRun: true })
  assert.equal(spy.calls.length, 0, '--dry-run 不能执行任何安装命令')
  assert.equal(fetcher.calls.length, 0, '--dry-run 不能下载安装包')
  const node = action(report, 'node')
  assert.equal(node.status, 'skipped')
  assert.equal(node.planned, true, 'dry-run 计划动作必须有 planned: true')
  assert.ok(node.detail.includes('https://nodejs.org/dist/v22.9.9/node-v22.9.9-x64.msi'))
  assert.ok(node.detail.includes(NODE_SHA))
  assert.match(node.detail, /msiexec \/i/)
  const editor = action(report, 'unity_editor')
  assert.equal(editor.status, 'skipped')
  assert.equal(editor.planned, true, 'dry-run 计划动作必须有 planned: true')
  assert.match(editor.detail, /--headless install --version 6000\.7\.1f1 --changeset feedface1234/)
  const text = formatSetupReport(report)
  assert.match(text, /组件 \| 状态 \| 版本\/路径\/说明/)
  assert.match(text, /还需你手动/)
  assert.match(text, /下一步/)
  assert.ok(text.includes('https://nodejs.org/dist/v22.9.9/node-v22.9.9-x64.msi'))
  assert.equal(fs.existsSync(path.join(base.tempDir, 'node-v22.9.9-x64.msi')), false)
  assert.equal(setupExitCode(report), 2)
})

test('setup confirm: TTY answer y prints planned changes once and executes them', async () => {
  const spy = spawnSpy({ status: 0 })
  const fetcher = fetchSpy(() => nodePayloadResponse())
  const home = path.join(tempDir('gh-setup-confirm-'), 'home')
  fs.mkdirSync(path.join(home, '.claude'), { recursive: true })
  const configFile = path.join(home, '.claude.json')
  fs.writeFileSync(configFile, JSON.stringify({ theme: 'dark', mcpServers: {} }, null, 2))
  const base = makeBase({ nodeVersion: 'v20.1.0', spawn: spy.fn, fetchImpl: fetcher.fn, home, workspace: '/tmp/game-confirm' })
  const plans = []
  const questions = []
  const outcome = await runSetupWithConfirmation({
    ...base,
    isTTY: true,
    onPlan: lines => { plans.push(...lines) },
    ask: async question => { questions.push(question); return 'y' },
  })
  assert.deepEqual(questions, ['确认执行以上 2 项变更？[y/N]'])
  assert.equal(plans.length, 2)
  assert.ok(plans.some(line => /msiexec \/i/.test(line)))
  assert.ok(plans.some(line => line.includes(`MCP 配置：${configFile}`)))
  assert.equal(outcome.confirmed, true)
  assert.equal(outcome.exitCode, 0)
  assert.equal(spy.calls.length, 1)
  assert.equal(fetcher.calls.length, 1)
  assert.equal(action(outcome.report, 'node').status, 'installed')
  assert.equal(action(outcome.report, 'ai_claude_code').status, 'fixed')
  const written = JSON.parse(fs.readFileSync(configFile, 'utf8'))
  assert.equal(written.theme, 'dark')
  assert.ok(written.mcpServers['game-harness'])
})

test('setup confirm: TTY answer N or empty defaults to N, makes no changes and exits 2', async () => {
  for (const answer of ['N', '']) {
    const spy = spawnSpy({ status: 0 })
    const fetcher = fetchSpy(() => nodePayloadResponse())
    const home = path.join(tempDir('gh-setup-cancel-'), 'home')
    fs.mkdirSync(path.join(home, '.claude'), { recursive: true })
    const configFile = path.join(home, '.claude.json')
    const original = JSON.stringify({ theme: 'dark', mcpServers: {} }, null, 2)
    fs.writeFileSync(configFile, original)
    const base = makeBase({ nodeVersion: 'v20.1.0', spawn: spy.fn, fetchImpl: fetcher.fn, home, workspace: '/tmp/game-cancel' })
    const plans = []
    const outcome = await runSetupWithConfirmation({
      ...base,
      isTTY: true,
      onPlan: lines => { plans.push(...lines) },
      ask: async () => answer,
    })
    assert.equal(outcome.cancelled, true)
    assert.equal(outcome.confirmed, undefined)
    assert.equal(outcome.exitCode, 2)
    assert.equal(spy.calls.length, 0, '取消时不能调用安装器')
    assert.equal(fetcher.calls.length, 0, '取消时不能下载')
    assert.equal(fs.readFileSync(configFile, 'utf8'), original, '取消时不能写配置')
    assert.equal(fs.readdirSync(home).filter(name => name.startsWith('.claude.json.bak-')).length, 0)
    assert.equal(plans.length, 2)
    assert.match(outcome.message, /加 --yes 可跳过确认/)
    assert.equal(outcome.report.confirmation_required, true)
    assert.equal(outcome.report.cancelled, true)
    assert.equal(outcome.report.ok, false)
    assert.doesNotThrow(() => JSON.parse(JSON.stringify(outcome.report)))
  }
})

test('setup confirm: non-TTY without --yes blocks with exit 2, no spawn, no config write, JSON parseable', async () => {
  const spy = spawnSpy({ status: 0 })
  const fetcher = fetchSpy(() => nodePayloadResponse())
  const home = path.join(tempDir('gh-setup-nontty-'), 'home')
  fs.mkdirSync(path.join(home, '.claude'), { recursive: true })
  const configFile = path.join(home, '.claude.json')
  const original = JSON.stringify({ theme: 'dark', mcpServers: {} }, null, 2)
  fs.writeFileSync(configFile, original)
  const base = makeBase({ nodeVersion: 'v20.1.0', spawn: spy.fn, fetchImpl: fetcher.fn, home, workspace: '/tmp/game-nontty' })
  const outcome = await runSetupWithConfirmation({
    ...base,
    isTTY: false,
    onPlan: () => { throw new Error('非 TTY 不应打印计划清单') },
    ask: () => { throw new Error('非 TTY 不应询问') },
  })
  assert.equal(outcome.blocked, 'non_tty')
  assert.equal(outcome.exitCode, 2)
  assert.equal(outcome.message, '非交互环境需要 --yes')
  assert.equal(spy.calls.length, 0)
  assert.equal(fetcher.calls.length, 0)
  assert.equal(fs.readFileSync(configFile, 'utf8'), original)
  assert.equal(action(outcome.report, 'node').planned, true)
  assert.equal(action(outcome.report, 'ai_claude_code').planned, true)
  assert.equal(outcome.report.confirmation_required, true)
  assert.equal(outcome.report.ok, false)
  const parsed = JSON.parse(JSON.stringify(outcome.report))
  assert.equal(parsed.message, '非交互环境需要 --yes')
  assert.ok(Array.isArray(parsed.actions))
  assert.ok(parsed.machine)

  const readySpy = spawnSpy({ status: 0 })
  const ready = await runSetupWithConfirmation({ ...makeBase({ spawn: readySpy.fn, fetchImpl: fetchSpy(() => nodePayloadResponse()).fn }), isTTY: false })
  assert.equal(ready.blocked, 'non_tty')
  assert.equal(ready.exitCode, 2, '全就绪但没有 --yes 的非交互调用也必须提示 --yes')
  assert.equal(ready.message, '非交互环境需要 --yes')
  assert.equal(readySpy.calls.length, 0)
})

test('setup confirm: --yes executes directly without printing plan or asking', async () => {
  const spy = spawnSpy({ status: 0 })
  const fetcher = fetchSpy(() => nodePayloadResponse())
  const home = path.join(tempDir('gh-setup-yes-'), 'home')
  fs.mkdirSync(path.join(home, '.claude'), { recursive: true })
  const configFile = path.join(home, '.claude.json')
  fs.writeFileSync(configFile, JSON.stringify({ theme: 'dark', mcpServers: {} }, null, 2))
  const base = makeBase({ nodeVersion: 'v20.1.0', spawn: spy.fn, fetchImpl: fetcher.fn, home, workspace: '/tmp/game-yes' })
  let planned = 0
  let asked = 0
  const outcome = await runSetupWithConfirmation({
    ...base,
    yes: true,
    isTTY: false,
    onPlan: () => { planned += 1 },
    ask: () => { asked += 1; return 'N' },
  })
  assert.equal(planned, 0)
  assert.equal(asked, 0)
  assert.equal(outcome.confirmed, true)
  assert.equal(outcome.exitCode, 0)
  assert.equal(spy.calls.length, 1)
  assert.equal(fetcher.calls.length, 1)
  const written = JSON.parse(fs.readFileSync(configFile, 'utf8'))
  assert.ok(written.mcpServers['game-harness'])
})

test('setup: dry-run marks all planned actions and change lines carry commands and MCP paths', async () => {
  const spy = spawnSpy({ status: 0 })
  const sandbox = tempDir('gh-setup-dry-plan-')
  const binDir = path.join(sandbox, 'bin')
  writeFile(path.join(binDir, 'winget.exe'))
  const home = path.join(sandbox, 'home')
  fs.mkdirSync(path.join(home, '.claude'), { recursive: true })
  const configFile = path.join(home, '.claude.json')
  fs.writeFileSync(configFile, JSON.stringify({ mcpServers: {} }, null, 2))
  const base = makeBase({
    nodeVersion: 'v20.1.0',
    hubPaths: [],
    editorRoots: [],
    wingetPath: undefined,
    env: { PATH: binDir, LOCALAPPDATA: path.join(sandbox, 'local') },
    home,
    workspace: '/tmp/game-dry',
    spawn: spy.fn,
    fetchImpl: fetchSpy(() => nodePayloadResponse()).fn,
  })
  const report = await runSetup({ ...base, dryRun: true })
  assert.equal(spy.calls.length, 0)
  assert.equal(action(report, 'node').planned, true)
  assert.equal(action(report, 'unity_hub').planned, true)
  assert.equal(action(report, 'ai_claude_code').planned, true)
  assert.equal(action(report, 'unity_editor').planned, undefined, '没有计划执行的动作不能带 planned')
  const lines = setupChangeLines(report)
  assert.equal(lines.length, 3)
  assert.ok(lines.some(line => /msiexec \/i/.test(line)))
  assert.ok(lines.some(line => /^winget install --id Unity\.UnityHub --exact/.test(line)))
  assert.ok(lines.some(line => line.includes(`MCP 配置：${configFile}`)))
})

test('setup: JSON report has fixed top-level keys, machine keys and status enum', async () => {
  const base = makeBase()
  const report = await runSetup({ ...base, check: true })
  assert.deepEqual(Object.keys(report).sort(), ['actions', 'machine', 'ok'])
  assert.deepEqual(Object.keys(report.machine).sort(), ['ai_clients', 'node', 'templates', 'unity_editor', 'unity_hub', 'unity_license'])
  assert.deepEqual(Object.keys(report.machine.node).sort(), ['min_major', 'ok', 'path', 'version'])
  for (const item of report.actions) {
    assert.ok(SETUP_ACTION_STATUSES.includes(item.status), `非法状态：${item.status}`)
    assert.equal(typeof item.id, 'string')
    assert.equal(typeof item.detail, 'string')
    for (const key of Object.keys(item)) {
      assert.ok(['id', 'status', 'detail', 'manual_hint'].includes(key), `多余字段：${key}`)
    }
  }
  const parsed = JSON.parse(JSON.stringify(report))
  assert.equal(parsed.ok, report.ok)
  assert.equal(parsed.actions.length, report.actions.length)
})

test('setup: exit code 2 for manual items and exit code 1 for failed action', async () => {
  const manual = await runSetup(makeBase({ licenseFile: path.join(tempDir('gh-setup-license-'), 'missing.ulf'), check: true }))
  assert.equal(action(manual, 'unity_license').status, 'manual')
  assert.equal(setupExitCode(manual), 2)
  assert.equal(manual.ok, false)

  const spy = spawnSpy({ status: 1, stdout: '', stderr: 'winget failed' })
  const failed = await runSetup(makeBase({ hubPaths: [], editorRoots: [], wingetPath: 'C:\\fake\\winget.exe', spawn: spy.fn }))
  assert.equal(action(failed, 'unity_hub').status, 'failed')
  assert.equal(setupExitCode(failed), 1)
  assert.equal(failed.ok, false)
})

test('setup: existing MCP entry is untouched and idempotent; new config backs up once', async () => {
  const base = makeBase()
  const home = path.join(tempDir('gh-setup-mcp-'), 'home')
  const claudeDir = path.join(home, '.claude')
  fs.mkdirSync(claudeDir, { recursive: true })
  const configFile = path.join(home, '.claude.json')
  fs.writeFileSync(configFile, JSON.stringify({ theme: 'dark', mcpServers: {} }, null, 2))
  const report = await runSetup({ ...base, home, workspace: '/tmp/game-one' })
  const claude = action(report, 'ai_claude_code')
  assert.equal(claude.status, 'fixed')
  assert.match(claude.detail, /改前备份/)
  const backups = fs.readdirSync(home).filter(name => name.startsWith('.claude.json.bak-'))
  assert.equal(backups.length, 1)
  const written = JSON.parse(fs.readFileSync(configFile, 'utf8'))
  assert.equal(written.theme, 'dark')
  const workspace = path.resolve('/tmp/game-one')
  assert.deepEqual(written.mcpServers['game-harness'].args.slice(-2), ['--workspace', workspace])

  const before = fs.readFileSync(configFile, 'utf8')
  const second = await runSetup({ ...base, home, workspace: '/tmp/game-one' })
  assert.equal(action(second, 'ai_claude_code').status, 'ok')
  assert.equal(fs.readFileSync(configFile, 'utf8'), before)
  assert.equal(fs.readdirSync(home).filter(name => name.startsWith('.claude.json.bak-')).length, 1)

  const check = await runSetup({ ...base, home, workspace: '/tmp/game-one', check: true })
  assert.equal(action(check, 'ai_claude_code').status, 'ok')
  assert.equal(fs.readdirSync(home).filter(name => name.startsWith('.claude.json.bak-')).length, 1)
})

test('setup: DSH only gets official plugin hint without executing commands; missing templates are reported', async () => {
  const repo = makeRepo()
  fs.rmSync(path.join(repo, 'templates', 'tower-slice'), { recursive: true, force: true })
  const sandbox = tempDir('gh-setup-dsh-')
  const home = path.join(sandbox, 'home')
  fs.mkdirSync(path.join(home, '.dsh'), { recursive: true })
  const spy = spawnSpy({ status: 0 })
  const base = makeBase({ repoRoot: repo, home, hubPaths: [], editorRoots: [], spawn: spy.fn })
  const report = await runSetup(base)
  const dsh = action(report, 'ai_dsh')
  assert.equal(dsh.status, 'manual')
  assert.match(dsh.manual_hint, /npx -y @deepseek-ai\/dsh plugin --profile web add/)
  const templates = action(report, 'templates')
  assert.equal(templates.status, 'manual')
  assert.match(templates.detail, /缺少模板：tower/)
  assert.equal(spy.calls.length, 0)
})

test('setup: Hub detection supports PATH/where and registry hooks', () => {
  const sandbox = tempDir('gh-setup-detect-')
  const binDir = path.join(sandbox, 'bin')
  const whereHub = writeFile(path.join(binDir, 'unityhub.exe'))
  const whereMachine = detectMachine({
    repoRoot: makeRepo(), manifest: cloneManifest(), env: { PATH: binDir }, platform: 'win32', home: sandbox,
    hubPaths: [], editorRoots: [], programRoots: [], registryQuery: () => '', wingetPath: null,
    licenseFile: path.join(sandbox, 'missing.ulf'),
  })
  assert.equal(whereMachine.unity_hub.ok, true)
  assert.equal(whereMachine.unity_hub.source, 'where')
  assert.equal(whereMachine.unity_hub.path, whereHub)

  const regHub = writeFile(path.join(sandbox, 'Program Files', 'Unity Hub', 'Unity Hub.exe'))
  const regMachine = detectMachine({
    repoRoot: makeRepo(), manifest: cloneManifest(), env: {}, platform: 'win32', home: sandbox,
    hubPaths: [], editorRoots: [], programRoots: [], registryQuery: () => path.dirname(regHub), wingetPath: null,
    licenseFile: path.join(sandbox, 'missing.ulf'),
  })
  assert.equal(regMachine.unity_hub.ok, true)
  assert.equal(regMachine.unity_hub.source, 'registry')
  assert.equal(regMachine.unity_hub.path, regHub)
})

test('setup CLI: --help groups, intent wording, line width and unified argument errors', () => {
  const help = spawnSync(process.execPath, [CLI_PATH, '--help'], { encoding: 'utf8' })
  assert.equal(help.status, 0, help.stderr)
  const lines = help.stdout.split(/\r?\n/)
  const maxLen = Math.max(...lines.map(line => line.length))
  assert.ok(maxLen <= 110, `帮助行超过 110 列：${maxLen}`)
  const section = (start, end) => {
    const from = lines.indexOf(start)
    const to = lines.indexOf(end)
    assert.ok(from >= 0 && to > from, `${start} 分组缺失`)
    return lines.slice(from + 1, to).join('\n')
  }
  assert.match(section('环境', '工程'), /game-harness setup \[--check\]/)
  const setupLine = lines.find(line => line.includes('game-harness setup [--check]'))
  assert.ok(setupLine && setupLine.includes('检查机器组件（默认 --fix，交互确认；--yes 跳过）'), 'setup 帮助行缺少确认语义')
  assert.ok(setupLine.length <= 110, `setup 帮助行超过 110 列：${setupLine.length}`)
  assert.doesNotMatch(section('任务', '快照与版本'), /playtest|round brief|round done/)
  assert.match(section('快照与版本', '内容操作'), /playtest add[\s\S]*playtest list/)
  assert.match(section('Agent 接入', '其它'), /studio[\s\S]*mcp[\s\S]*connect[\s\S]*round brief[\s\S]*round done/)
  assert.match(help.stdout, /列出可用内容操作（割草幸存者：tune_wave \/ add_enemy \/ add_upgrade；塔防：tune_wave \/ add_tower）/)
  assert.doesNotMatch(help.stdout, /改一波怪/)

  const bad = spawnSync(process.execPath, [CLI_PATH, 'setup', '--bogus'], { encoding: 'utf8' })
  assert.equal(bad.status, 1)
  assert.equal(bad.stdout, '')
  assert.match(bad.stderr, /^Game Harness error \[UNKNOWN_FLAG\]: 未知参数：--bogus。下一步：/m)
  const conflict = spawnSync(process.execPath, [CLI_PATH, 'setup', '--check', '--fix'], { encoding: 'utf8' })
  assert.equal(conflict.status, 1)
  assert.match(conflict.stderr, /Game Harness error \[INVALID_INPUT\]: --check 与 --fix 不能同时使用。下一步：/)
})

test('setup CLI: --check --json stdout is valid JSON only', () => {
  const run = spawnSync(process.execPath, [CLI_PATH, 'setup', '--check', '--json'], { encoding: 'utf8', timeout: 60000 })
  assert.ok(run.status === 0 || run.status === 2, `意外退出码 ${run.status}: ${run.stderr}`)
  assert.equal(run.stderr, '')
  const trimmed = run.stdout.trim()
  assert.ok(trimmed.startsWith('{') && trimmed.endsWith('}'), 'stdout 必须只有 JSON')
  const report = JSON.parse(trimmed)
  assert.deepEqual(Object.keys(report).sort(), ['actions', 'machine', 'ok'])
  assert.equal(report.machine.templates.ok, true)
  for (const action of report.actions) {
    assert.ok(SETUP_ACTION_STATUSES.includes(action.status), `非法状态：${action.status}`)
  }
})

test('setup: nodeBootstrapPlan keeps manifest version and official URL/sha256', () => {
  const manifest = cloneManifest()
  const plan = nodeBootstrapPlan(manifest, { tempDir: path.join(os.tmpdir(), 'gh-plan') })
  assert.match(plan.url, /^https:\/\/nodejs\.org\/dist\/v22\.9\.9\/node-v22\.9\.9-x64\.msi$/)
  assert.equal(plan.sha256, NODE_SHA)
  assert.equal(plan.msiPath, path.join(os.tmpdir(), 'gh-plan', 'node-v22.9.9-x64.msi'))
})
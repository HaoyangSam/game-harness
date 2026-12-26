import { test, assert, fs, path, spawnSync, CLI_PATH, REPO_ROOT, tempDir, initProject, readProject } from './helpers.mjs'
import {
  KICKOFF_LEAD,
  resolveConnectWorkspace,
  buildConnectInfo,
  formatConnectInfo,
  buildKickoffInstruction,
} from '../lib/connect.mjs'
import { loadManifest, mcpEntry } from '../lib/setup.mjs'

const MANIFEST = loadManifest(REPO_ROOT)

function makeProject(prefix) {
  const ws = tempDir(prefix)
  initProject(ws, {
    name: '接入测试',
    engine: 'unity',
    genre: '2D 割草幸存者',
    core_loop: '自动攻击、拾取经验并升级',
    target_slice_minutes: 12,
  })
  return ws
}

function runCli(args, options = {}) {
  return spawnSync(process.execPath, [CLI_PATH, ...args], { encoding: 'utf8', ...options })
}

test('connect: buildConnectInfo returns mcp + CLI sections with absolute paths and prompts', () => {
  const ws = makeProject('gh connect space ')
  try {
    const info = buildConnectInfo(ws)
    assert.deepEqual(Object.keys(info).sort(), ['cli_prompt', 'cli_steps', 'mcp', 'prompt', 'workspace'])
    assert.equal(info.workspace, path.resolve(ws))
    assert.equal(info.mcp.server_name, 'game-harness')
    const bin = path.join(REPO_ROOT, 'bin', 'game-harness.mjs')
    const expectedEntry = mcpEntry(REPO_ROOT, MANIFEST, path.resolve(ws))
    assert.deepEqual(info.mcp.entry, expectedEntry)
    assert.equal(info.mcp.entry.command, 'node')
    assert.deepEqual(info.mcp.entry.args, [bin, 'mcp', '--workspace', path.resolve(ws)])
    assert.ok(path.isAbsolute(info.mcp.entry.args[0]))
    assert.ok(path.isAbsolute(info.mcp.entry.args[3]))
    assert.equal(info.mcp.entry.args.includes('--workspace'), true)

    for (const needle of ['game_project_get', 'game_round_brief', 'AGENTS.md', 'job 证据', '不评价游戏']) {
      assert.ok(info.prompt.includes(needle), `prompt 应包含 ${needle}`)
    }
    assert.equal(/\b(claude|codex)\b/i.test(info.prompt), false, 'prompt 不应绑定具体客户端')
    assert.ok(info.cli_prompt.includes(path.join(REPO_ROOT, 'docs', 'agent-quickstart.md')))
    assert.ok(info.cli_prompt.includes(path.join(path.resolve(ws), 'AGENTS.md')))
    for (const needle of ['job 证据', '不评价游戏', '不需要 MCP 或 Studio']) {
      assert.ok(info.cli_prompt.includes(needle), `cli_prompt 应包含 ${needle}`)
    }
    assert.equal(info.cli_steps.length, 7)
    const joined = info.cli_steps.join('\n')
    for (const cmd of ['doctor', 'round brief', 'tool game_project_get', 'preset unity_compile', 'wait <jobId>', 'diagnose <jobId>', 'version add']) {
      assert.ok(joined.includes(cmd), `cli_steps 应包含 ${cmd}`)
    }
    for (const step of info.cli_steps) {
      assert.ok(step.includes(bin), '每一步都应使用仓库绝对路径')
      assert.ok(step.includes('--workspace'), '每一步都应带 --workspace')
      assert.ok(step.includes(path.resolve(ws)), '每一步都应带项目绝对路径')
    }
    assert.ok(info.cli_steps[1].includes(`"${path.resolve(ws)}"`), '含空格的路径应加引号')
  } finally {
    fs.rmSync(ws, { recursive: true, force: true })
  }
})

test('connect: formatConnectInfo text and buildKickoffInstruction carry both agent paths', () => {
  const ws = makeProject('gh-connect-fmt-')
  try {
    const info = buildConnectInfo(ws)
    const text = formatConnectInfo(info)
    assert.ok(text.includes('Game Harness 通用接入信息'))
    assert.ok(text.includes('mcpServers'))
    assert.ok(text.includes('"game-harness"'))
    assert.ok(text.includes('开场提示'))
    assert.ok(text.includes('只会跑命令的 Agent'))
    assert.ok(text.includes('豆包工作'))
    assert.ok(text.includes('WorkBuddy'))
    assert.ok(text.includes('启动提示词'))
    assert.ok(text.includes('round brief'))
    assert.ok(text.includes(path.resolve(ws)))
    assert.ok(text.includes('--workspace'))

    const kickoff = buildKickoffInstruction(ws)
    assert.ok(kickoff.startsWith(KICKOFF_LEAD))
    assert.ok(kickoff.includes('先调 game_round_brief / game_project_get 再动手'))
    assert.ok(kickoff.includes('round brief'))
    assert.ok(kickoff.includes(path.resolve(ws)))
    assert.ok(kickoff.length > KICKOFF_LEAD.length + 40)
  } finally {
    fs.rmSync(ws, { recursive: true, force: true })
  }
})

test('connect CLI: --json outputs mcp/cli structure, Windows path escaping and absolute paths', () => {
  const ws = makeProject('gh connect cli ')
  try {
    const run = runCli(['connect', '--workspace', ws, '--json'])
    assert.equal(run.status, 0, run.stderr)
    const raw = run.stdout
    const data = JSON.parse(raw)
    assert.equal(data.workspace, path.resolve(ws))
    assert.equal(data.mcp.server_name, 'game-harness')
    assert.equal(data.mcp.entry.command, 'node')
    assert.equal(data.mcp.entry.args[0], path.join(REPO_ROOT, 'bin', 'game-harness.mjs'))
    assert.deepEqual(data.mcp.entry.args.slice(1, 3), ['mcp', '--workspace'])
    assert.equal(data.mcp.entry.args[3], path.resolve(ws))
    assert.ok(data.prompt.includes('game_project_get') && data.prompt.includes('game_round_brief'))
    assert.ok(data.cli_prompt.includes('agent-quickstart.md'))
    assert.ok(Array.isArray(data.cli_steps) && data.cli_steps.length === 7)
    assert.equal(JSON.stringify(data).includes('claude -p'), false)

    // JSON 里的路径必须正确转义：解析后是真实绝对路径，原始输出包含转义后的反斜杠（Windows）
    if (process.platform === 'win32') {
      assert.ok(raw.includes('\\\\'), 'Windows 路径在 JSON 中应转义为双反斜杠')
      assert.ok(raw.includes(JSON.stringify(path.resolve(ws)).slice(1, -1)), 'workspace 路径应按 JSON 规则转义')
      assert.ok(path.isAbsolute(data.mcp.entry.args[0]))
      assert.ok(path.isAbsolute(data.mcp.entry.args[3]))
    }
    const text = runCli(['connect', '--workspace', ws])
    assert.equal(text.status, 0, text.stderr)
    assert.ok(text.stdout.includes('mcpServers'))
    assert.ok(text.stdout.includes('开场提示'))
    assert.ok(text.stdout.includes('启动提示词'))
    assert.ok(text.stdout.includes('"mcp"'))
    assert.ok(text.stdout.includes('--workspace'))
    assert.ok(text.stdout.includes(path.resolve(ws)))
  } finally {
    fs.rmSync(ws, { recursive: true, force: true })
  }
})

test('connect CLI: without --workspace uses cwd project and never hardcodes examples', () => {
  const ws = makeProject('gh-connect-cwd-')
  try {
    const run = runCli(['connect', '--json'], { cwd: ws })
    assert.equal(run.status, 0, run.stderr)
    const data = JSON.parse(run.stdout)
    assert.equal(data.workspace, path.resolve(ws))
    assert.equal(data.mcp.entry.args[3], path.resolve(ws))
    assert.equal(run.stdout.includes('examples/'), false)
    assert.equal(run.stdout.includes('survivor-slice'), false)
  } finally {
    fs.rmSync(ws, { recursive: true, force: true })
  }
})

test('connect: invalid workspace errors are clear and non-zero', () => {
  const empty = tempDir('gh-connect-empty-')
  try {
    assert.throws(() => resolveConnectWorkspace(path.join(empty, 'missing-dir')), /workspace 目录不存在/)
    assert.throws(() => resolveConnectWorkspace(empty), /不是 Game Harness 项目/)
    assert.throws(() => resolveConnectWorkspace(empty), /project\.json/)
    const missing = runCli(['connect', '--workspace', path.join(empty, 'missing-dir'), '--json'])
    assert.notEqual(missing.status, 0)
    assert.match(missing.stderr, /NOT_FOUND/)
    assert.match(missing.stderr, /workspace 目录不存在/)
    const notProject = runCli(['connect', '--workspace', empty])
    assert.notEqual(notProject.status, 0)
    assert.match(notProject.stderr, /NOT_FOUND/)
    assert.match(notProject.stderr, /不是 Game Harness 项目/)
    assert.match(notProject.stderr, /project\.json/)
    assert.match(notProject.stderr, /game-harness init/)
    const badFlag = runCli(['connect', '--bogus'])
    assert.notEqual(badFlag.status, 0)
    assert.match(badFlag.stderr, /UNKNOWN_FLAG/)
  } finally {
    fs.rmSync(empty, { recursive: true, force: true })
  }
})

test('init: AGENTS.md has CLI fallback section, CLAUDE.md is created only when missing, repeat init is idempotent', () => {
  const fresh = tempDir('gh-init-agents-')
  const existing = tempDir('gh-init-claude-')
  try {
    initProject(fresh, { name: '代理规则测试', genre: 'survivor', core_loop: '自动攻击与升级' })
    const agents = fs.readFileSync(path.join(fresh, 'AGENTS.md'), 'utf8')
    assert.ok(agents.includes('如果当前 Agent 不能用 MCP，就在项目目录运行 node <Game Harness 仓库>/bin/game-harness.mjs <子命令> --workspace .'))
    assert.ok(agents.includes('docs/agent-quickstart.md'))
    for (const cmd of ['doctor', 'round brief', 'tool game_project_get', 'preset unity_compile', 'version add']) {
      assert.ok(agents.includes(`game-harness.mjs ${cmd} --workspace .`), `AGENTS.md 缺少 CLI 兜底子命令：${cmd}`)
    }
    const claude = fs.readFileSync(path.join(fresh, 'CLAUDE.md'), 'utf8')
    assert.equal(claude, '@AGENTS.md\n')

    // 已有用户 CLAUDE.md：init 不覆盖
    fs.writeFileSync(path.join(existing, 'CLAUDE.md'), '# 用户自己的说明\n保留我\n', 'utf8')
    initProject(existing, { name: '已有说明', genre: 'survivor', core_loop: '自动攻击与升级' })
    assert.equal(fs.readFileSync(path.join(existing, 'CLAUDE.md'), 'utf8'), '# 用户自己的说明\n保留我\n')

    // 缺失才补：删掉 CLAUDE.md 后重复 init（幂等）会补回单行别名，不改项目配置
    const projectFile = path.join(fresh, '.game-harness', 'project.json')
    const projectBefore = fs.readFileSync(projectFile, 'utf8')
    const agentsBefore = fs.readFileSync(path.join(fresh, 'AGENTS.md'), 'utf8')
    fs.rmSync(path.join(fresh, 'CLAUDE.md'))
    const again = initProject(fresh, { name: '换了名字也不覆盖', genre: 'tower', core_loop: '别的' })
    assert.equal(again.name, '代理规则测试')
    assert.equal(readProject(fresh).name, '代理规则测试')
    assert.equal(fs.readFileSync(projectFile, 'utf8'), projectBefore)
    assert.equal(fs.readFileSync(path.join(fresh, 'AGENTS.md'), 'utf8'), agentsBefore)
    assert.equal(fs.readFileSync(path.join(fresh, 'CLAUDE.md'), 'utf8'), '@AGENTS.md\n')
    assert.equal(fs.readdirSync(fresh).filter(name => name === 'CLAUDE.md').length, 1)
  } finally {
    fs.rmSync(fresh, { recursive: true, force: true })
    fs.rmSync(existing, { recursive: true, force: true })
  }
})
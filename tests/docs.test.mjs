import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import { tools, SKILL_CONTENT } from '../lib/tools.mjs'
import { renderStudioPage } from '../lib/studio-page.mjs'

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const CLI_PATH = path.join(REPO_ROOT, 'bin', 'game-harness.mjs')

const SECTION4_BANNED = /改一波怪|新旗舰|底板|夹具|人话|许愿池|老板决定|第\s*[0-9N]+\s*轮|达标|门槛|能玩了|有内容了|好玩了|可以分享了|小白|哄|玩具|模块市场|回归模板|回归工程/
const REMOVED_SYSTEMS = /survivor-sim|tower-sim|game_survivor_sim|game_tower_sim|module add|SIM_RULES|failed_rules|verdict|computeStage/

function markdownFiles() {
  const files = ['README.md', 'QUICKSTART.md', 'CONTRIBUTING.md']
  for (const name of fs.readdirSync(path.join(REPO_ROOT, 'docs'))) {
    if (name.endsWith('.md')) files.push(path.join('docs', name))
  }
  for (const name of fs.readdirSync(path.join(REPO_ROOT, 'docs', 'advanced'))) {
    if (name.endsWith('.md')) files.push(path.join('docs', 'advanced', name))
  }
  for (const name of ['survivor-slice', 'tower-slice', 'unity-slice', 'rollball-3d']) {
    files.push(path.join('templates', name, 'README.md'))
  }
  return files
}

function helpText() {
  const run = spawnSync(process.execPath, [CLI_PATH, '--help'], { encoding: 'utf8' })
  assert.equal(run.status, 0, run.stderr)
  return run.stdout
}

function cliCommands() {
  const set = new Set()
  for (const line of helpText().split(/\r?\n/)) {
    const match = line.trim().match(/^game-harness ([a-z][a-z0-9-]*)/)
    if (match) set.add(match[1])
  }
  return set
}

test('docs: README/QUICKSTART/CONTRIBUTING stay within line limits and README makes no fabricated claims', () => {
  const readme = fs.readFileSync(path.join(REPO_ROOT, 'README.md'), 'utf8')
  const quickstart = fs.readFileSync(path.join(REPO_ROOT, 'QUICKSTART.md'), 'utf8')
  const contributing = fs.readFileSync(path.join(REPO_ROOT, 'CONTRIBUTING.md'), 'utf8')
  assert.ok(readme.split(/\r?\n/).length <= 180, 'README must stay within 180 lines')
  assert.ok(quickstart.split(/\r?\n/).length <= 60, 'QUICKSTART must stay within 60 lines')
  assert.ok(contributing.split(/\r?\n/).length <= 40, 'CONTRIBUTING must stay within 40 lines')
  assert.ok(quickstart.includes('GameHarnessLauncher.cmd'))
  assert.doesNotMatch(readme, /\bjob-/)
  assert.doesNotMatch(readme, /https?:\/\/(?:www\.npmjs\.com|npmjs\.com)|registry\.npmjs\.org/)
})

test('docs: every game-harness command mentioned in current docs exists in CLI help', () => {
  const commands = cliCommands()
  assert.ok(commands.size >= 25, `CLI help should expose all top-level commands, got ${commands.size}`)
  const missing = []
  for (const rel of markdownFiles()) {
    const text = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8')
    const re = /\bgame-harness ([a-z][a-z0-9-]*)/g
    let match
    while ((match = re.exec(text))) {
      if (!commands.has(match[1])) missing.push(`${rel}: game-harness ${match[1]}`)
    }
  }
  assert.deepEqual(missing, [], 'docs mention unknown CLI commands:\n' + missing.join('\n'))
})

test('docs: every game_* identifier in current docs exists in tools.mjs', () => {
  const names = new Set(tools.map(tool => tool.name))
  assert.equal(names.size, 40)
  assert.equal(names.has('game_survivor_sim'), false)
  assert.equal(names.has('game_tower_sim'), false)
  const missing = []
  for (const rel of markdownFiles()) {
    const text = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8')
    const re = /\bgame_[a-z][a-z0-9_]*\b/g
    let match
    while ((match = re.exec(text))) {
      if (!names.has(match[0])) missing.push(`${rel}: ${match[0]}`)
    }
  }
  assert.deepEqual(missing, [], 'docs mention unknown tools:\n' + missing.join('\n'))
})

test('docs and user-facing text: banned legacy wording and removed systems are absent', () => {
  const targets = new Map()
  for (const rel of markdownFiles()) {
    targets.set(rel, fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8'))
  }
  targets.set('lib/tools.mjs (descriptions + skill)', tools.map(tool => `${tool.name}\n${tool.description}\n${JSON.stringify(tool.inputSchema || {})}`).join('\n') + '\n' + SKILL_CONTENT)
  targets.set('lib/studio-page.mjs (rendered page)', renderStudioPage())
  targets.set('bin/game-harness.mjs (--help)', helpText())
  const bad = []
  for (const [name, text] of targets) {
    for (const [label, regex] of [['section4', SECTION4_BANNED], ['removed-system', REMOVED_SYSTEMS]]) {
      const match = text.match(regex)
      if (match) bad.push(`${name}: ${label} matched ${match[0]}`)
    }
  }
  assert.deepEqual(bad, [], 'legacy wording found:\n' + bad.join('\n'))
})

test('docs: local markdown links resolve to existing files', () => {
  const broken = []
  for (const rel of markdownFiles()) {
    const text = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8')
    const re = /!?\[[^\]]*\]\(([^)]+)\)/g
    let match
    while ((match = re.exec(text))) {
      const raw = match[1].trim()
      if (!raw || /^(?:https?:|mailto:|#)/.test(raw)) continue
      const target = raw.split('#')[0]
      if (!target) continue
      const resolved = path.resolve(REPO_ROOT, path.dirname(rel), target)
      if (!fs.existsSync(resolved)) broken.push(`${rel}: ${raw}`)
    }
  }
  assert.deepEqual(broken, [], 'broken local links:\n' + broken.join('\n'))
})

test('docs: archive directory is excluded from the public tree and current docs do not reference it', () => {
  assert.equal(fs.existsSync(path.join(REPO_ROOT, 'docs', 'archive')), false, 'docs/archive must not be in the public tree')
  const refs = []
  for (const rel of markdownFiles()) {
    const text = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8')
    if (/docs\/archive|\(archive\/|\.\.\/archive\//.test(text)) refs.push(rel)
  }
  assert.deepEqual(refs, [], 'current docs must not reference removed docs/archive:\n' + refs.join('\n'))
})

test('docs: connect-agent.md and agent-quickstart.md exist and are linked from README', () => {
  const readme = fs.readFileSync(path.join(REPO_ROOT, 'README.md'), 'utf8')
  for (const name of ['connect-agent.md', 'agent-quickstart.md']) {
    const file = path.join(REPO_ROOT, 'docs', name)
    assert.ok(fs.existsSync(file), `missing docs/${name}`)
    assert.match(readme, new RegExp('docs/' + name.replace('.', '\\.')), `README must link docs/${name}`)
  }
  const connect = fs.readFileSync(path.join(REPO_ROOT, 'docs', 'connect-agent.md'), 'utf8')
  assert.match(connect, /Claude Code 2\.1\.337/)
  assert.match(connect, /e2e-mcp\.md/)
  assert.match(connect, /WorkBuddy/)
  const quickstart = fs.readFileSync(path.join(REPO_ROOT, 'docs', 'agent-quickstart.md'), 'utf8')
  for (const cmd of ['round brief', 'tool game_project_get', 'status', 'doctor', 'preset', 'wait', 'jobs', 'diagnose', 'intent', 'snapshot', 'version add', 'playtest add', 'connect']) {
    assert.ok(quickstart.includes('`' + cmd + '`'), `agent-quickstart.md missing command row: ${cmd}`)
  }
})

test('docs: high-frequency MCP tool contracts match tools.mjs required parameters', () => {
  const reference = fs.readFileSync(path.join(REPO_ROOT, 'docs', 'mcp-reference.md'), 'utf8')
  const start = reference.indexOf('## 高频工具契约（10 个）')
  const end = reference.indexOf('## 其余 30 个工具摘要')
  assert.ok(start >= 0 && end > start, 'mcp-reference.md must contain the contract section and summary section')
  const contractText = reference.slice(start, end)
  const sections = [...contractText.matchAll(/^### `(game_[a-z0-9_]+)`\s*$/gm)]
  const expectedTools = [
    'game_project_init', 'game_project_get', 'game_unity_inspect', 'game_unity_editor', 'game_preset_run',
    'game_custom_run', 'game_job_wait', 'game_content_validate', 'game_version_add', 'game_round_brief',
  ]
  assert.deepEqual(sections.map(match => match[1]), expectedTools, 'contract sections must cover exactly the 10 high-frequency tools')
  for (let i = 0; i < sections.length; i += 1) {
    const name = sections[i][1]
    const body = contractText.slice(sections[i].index + sections[i][0].length, i + 1 < sections.length ? sections[i + 1].index : contractText.length)
    for (const field of ['用途', '必填参数', '可选参数', '返回关键字段', '相关错误码', '最小调用示例']) {
      assert.ok(body.includes(`- ${field}：`) || body.includes(`- ${field}`), `${name} contract missing ${field}`)
    }
    const requiredLine = body.match(/^- 必填参数：(.+)$/m)
    assert.ok(requiredLine, `${name} contract missing 必填参数 line`)
    const documented = requiredLine[1].includes('无') ? [] : [...requiredLine[1].matchAll(/`([^`]+)`/g)].map(match => match[1])
    const actual = tools.find(tool => tool.name === name)
    assert.ok(actual, `unknown tool in contract: ${name}`)
    assert.deepEqual([...documented].sort(), [...(actual.inputSchema.required || [])].sort(), `${name} documented required params must equal inputSchema.required`)
  }
  const summaryText = reference.slice(end)
  for (const tool of tools) {
    assert.match(reference, new RegExp('`' + tool.name + '`'), `mcp-reference.md must mention ${tool.name}`)
    if (!expectedTools.includes(tool.name)) {
      assert.ok(summaryText.includes('`' + tool.name + '`'), `${tool.name} must stay in the 30-tool one-line summary`)
    }
  }
})

test('docs: template READMEs exist, stay within 25 lines and cover onboarding sections', () => {
  const templates = ['survivor-slice', 'tower-slice', 'unity-slice', 'rollball-3d']
  for (const name of templates) {
    const rel = path.join('templates', name, 'README.md')
    const file = path.join(REPO_ROOT, rel)
    assert.ok(fs.existsSync(file), `missing ${rel}`)
    const text = fs.readFileSync(file, 'utf8')
    const lines = text.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n').length
    assert.ok(lines <= 25, `${rel} must stay within 25 lines, got ${lines}`)
    for (const field of ['怎么跑', '关键文件', '想改玩法先看哪里']) {
      assert.ok(text.includes(field), `${rel} missing section: ${field}`)
    }
  }
  const templatesDoc = fs.readFileSync(path.join(REPO_ROOT, 'docs', 'templates.md'), 'utf8')
  for (const name of templates) {
    assert.ok(templatesDoc.includes(`../templates/${name}/README.md`), `docs/templates.md must link ${name}/README.md`)
  }
})

test('docs: docs/studio.md API table covers every /api/ route string in studio.mjs', () => {
  const source = fs.readFileSync(path.join(REPO_ROOT, 'lib', 'studio.mjs'), 'utf8')
  const routes = new Set()
  for (const match of source.matchAll(/['"`](\/api\/[A-Za-z0-9_/-]+)/g)) routes.add(match[1])
  assert.ok(routes.size >= 19, `expected at least 19 /api/ routes in studio.mjs, got ${routes.size}`)
  for (const removed of ['/api/round/run', '/api/rounds', '/api/settings/ai', '/api/settings/ai/test', '/api/ai/bind']) {
    assert.equal(routes.has(removed), false, `removed route must not exist in studio.mjs: ${removed}`)
  }
  const doc = fs.readFileSync(path.join(REPO_ROOT, 'docs', 'studio.md'), 'utf8')
  const start = doc.indexOf('## HTTP API')
  assert.ok(start >= 0, 'docs/studio.md must contain an HTTP API section')
  const next = doc.indexOf('\n## ', start + 1)
  const table = next >= 0 ? doc.slice(start, next) : doc.slice(start)
  const documented = new Set()
  for (const match of table.matchAll(/`(\/api\/[A-Za-z0-9_/-]+)(?:\?[^`]*)?`/g)) documented.add(match[1])
  const missing = [...routes].filter(route => !documented.has(route))
  assert.deepEqual(missing, [], 'docs/studio.md API table is missing routes:\n' + missing.join('\n'))
})

test('docs: CI workflow keeps Windows Node 22 check and test baseline', () => {
  const workflow = fs.readFileSync(path.join(REPO_ROOT, '.github', 'workflows', 'ci.yml'), 'utf8')
  assert.doesNotMatch(workflow, /\t/, 'ci.yml must not contain tabs')
  assert.match(workflow, /^name:\s*CI\s*$/m)
  assert.match(workflow, /^on:\s*\n\s{2}push:\s*\n\s{2}pull_request:\s*$/m)
  assert.match(workflow, /^jobs:\s*\n\s{2}test:\s*$/m)
  assert.match(workflow, /runs-on:\s*windows-latest/)
  assert.match(workflow, /uses:\s*actions\/checkout@v4/)
  assert.match(workflow, /uses:\s*actions\/setup-node@v4[\s\S]*?node-version:\s*22/)
  assert.match(workflow, /run:\s*npm run check/)
  assert.match(workflow, /run:\s*npm test/)
})
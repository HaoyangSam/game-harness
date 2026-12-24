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

const SECTION4_BANNED = /改一波怪|新旗舰|底板|夹具|人话|许愿池|老板决定|第\s*[0-9N]+\s*轮|达标|门槛|能玩了|有内容了|好玩了|可以分享了|小白|哄|玩具|模块市场/
const REMOVED_SYSTEMS = /survivor-sim|tower-sim|game_survivor_sim|game_tower_sim|module add|SIM_RULES|failed_rules|verdict|computeStage/

function markdownFiles() {
  const files = ['README.md', 'QUICKSTART.md', 'CONTRIBUTING.md']
  for (const name of fs.readdirSync(path.join(REPO_ROOT, 'docs'))) {
    if (name.endsWith('.md')) files.push(path.join('docs', name))
  }
  for (const name of fs.readdirSync(path.join(REPO_ROOT, 'docs', 'advanced'))) {
    if (name.endsWith('.md')) files.push(path.join('docs', 'advanced', name))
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
  assert.doesNotMatch(readme, /https?:\/\/(?:github\.com|www\.npmjs\.com|npmjs\.com)|registry\.npmjs\.org/)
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

test('docs: archive keeps historical records and points to current docs', () => {
  const archiveDir = path.join(REPO_ROOT, 'docs', 'archive')
  const must = [
    'README.md', 'README-v0.7.23.md', 'PLAN.md', 'ROADMAP.md', 'e2e-run.md', 'tower.md', 'flagship.md',
    'baseline.md', 'baseline-runs.json', 'intents.md', 'modules.md', 'sim.md',
    'e2e-launcher-interactive.log', 'e2e-launcher-wizard.log', 'e2e-screenshots',
    'ENGINE_SETUP.md', 'MCP_SETUP.md', 'WORKFLOW.md', 'ART_PIPELINE.md', 'launcher.md',
    'studio-v0.7.23.md', 'CROSS_PROJECT_VALIDATION-v0.7.23.md',
  ]
  for (const name of must) assert.ok(fs.existsSync(path.join(archiveDir, name)), 'missing archive entry: ' + name)
  const index = fs.readFileSync(path.join(archiveDir, 'README.md'), 'utf8')
  assert.match(index, /\.\.\/README\.md/)
  const archivedReadme = fs.readFileSync(path.join(archiveDir, 'README-v0.7.23.md'), 'utf8')
  assert.match(archivedReadme, /V0\.7\.23/)
})
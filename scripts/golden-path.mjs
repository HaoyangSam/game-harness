#!/usr/bin/env node
/**
 * 黄金路径（GridRun 工装夹具）自动判分脚本。
 *
 * 三条路径（对应施工单第 0 步）：
 *   A 改数值：改第 1 层史莱姆数量与血量，确认运行时生效
 *   B 加敌人：新增一种敌人并放进第 1 层，确认出现在游戏里
 *   C 加一关：新增第 11 层（maxFloor 10 → 11），内容校验 + 测试通过
 *
 * 用法：
 *   node scripts/golden-path.mjs A|B|C|all [--json] [--keep] [--workdir <dir>]
 *   node scripts/golden-path.mjs --apply-only <A|B|C> --verify-only <workspace>   （只判分已有工作区，不复制夹具）
 *   node scripts/golden-path.mjs --verify-only <A|B|C> <workspace>               （对模型改过的工作区跑判分流水线）
 *
 * 判分流水线（每一步都必须真实通过）：
 *   1. content-validate（内容校验）
 *   2. unity_editmode_tests（EditMode 测试，NUnit XML 全部通过）
 *   3. unity_build_windows（Windows 构建）
 *   4. 运行构建出的 exe -gh-smoke，从 [GameHarness] smoke-ok 行核对运行时生效
 *
 * 脚本只在工作区副本里动手；默认副本放在系统临时目录，不改仓库里的 fixtures。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { validateGridContentFile } from '../lib/content.mjs'
import { buildPresetCommand } from '../lib/engines.mjs'
import { startJob, waitForJob } from '../lib/jobs.mjs'
import { readProject } from '../lib/harness.mjs'

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url))
export const REPO_ROOT = path.resolve(SCRIPT_DIR, '..')
export const FIXTURE_DIR = path.join(REPO_ROOT, 'examples', 'first-slice')
const CONTENT_REL = path.join('UnityProject', 'Assets', 'Game', 'Resources', 'grid-content.json')
const TESTS_REL = path.join('UnityProject', 'Assets', 'Game', 'Tests', 'EditMode', 'GridContentTests.cs')
const EXE_REL = path.join('UnityProject', 'Builds', 'Windows', 'GameHarness.exe')

const SKIP_PREFIXES = [
  'UnityProject/Builds',
  'UnityProject/Logs',
  'UnityProject/Temp',
  'UnityProject/UserSettings',
  'UnityProject/obj',
  '.game-harness/jobs',
  '.game-harness/test-results',
  '.game-harness/previews',
  '.game-harness/context',
  '.game-harness/snapshots',
  '.game-harness/playtests.json',
  '.game-harness/versions.json',
  '.game-harness/studio.json',
]

function toPosix(p) {
  return p.split(path.sep).join('/')
}

function shouldSkip(rel) {
  return SKIP_PREFIXES.some(prefix => rel === prefix || rel.startsWith(`${prefix}/`))
}

export function copyFixture(dst) {
  const src = FIXTURE_DIR
  if (!fs.existsSync(src)) throw new Error(`找不到夹具目录：${src}`)
  const copyDir = (from, to, rel) => {
    fs.mkdirSync(to, { recursive: true })
    for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
      const childRel = rel ? `${rel}/${entry.name}` : entry.name
      if (shouldSkip(childRel)) continue
      const fromPath = path.join(from, entry.name)
      const toPath = path.join(to, entry.name)
      if (entry.isDirectory()) copyDir(fromPath, toPath, childRel)
      else if (entry.isFile()) fs.copyFileSync(fromPath, toPath)
    }
  }
  copyDir(src, dst, '')
  return dst
}

function readContent(ws) {
  return JSON.parse(fs.readFileSync(path.join(ws, CONTENT_REL), 'utf8'))
}

function writeContent(ws, data) {
  fs.writeFileSync(path.join(ws, CONTENT_REL), `${JSON.stringify(data, null, 2)}\n`, 'utf8')
}

function patchTests(ws, replacements) {
  const file = path.join(ws, TESTS_REL)
  let text = fs.readFileSync(file, 'utf8')
  for (const [from, to] of replacements) {
    if (!text.includes(from)) throw new Error(`测试文件里找不到要更新的断言：${from}`)
    text = text.replace(from, to)
  }
  fs.writeFileSync(file, text, 'utf8')
}

/** 和第 1 层运行时加载的敌人对照：数量、总血量、名字。 */
export function expectFloorOne(data) {
  const floorOne = data.floors.find(item => item.floor === 1)
  if (!floorOne) throw new Error('内容里没有第 1 层')
  let enemies = 0
  let enemyHp = 0
  const names = []
  for (const spawn of floorOne.spawns) {
    const enemy = data.enemies.find(item => item.id === spawn.enemyId)
    if (!enemy) throw new Error(`第 1 层引用了未定义敌人：${spawn.enemyId}`)
    enemies += spawn.count
    enemyHp += spawn.count * (enemy.hpBase + enemy.hpPerFloor * 1)
    names.push(enemy.name)
  }
  return { enemies, enemyHp, names }
}

export const GOLDEN_CASES = {
  A: {
    id: 'A',
    title: '改数值：第 1 层史莱姆 2 只→4 只，史莱姆 hpBase 2→5（第 1 层单只血量 3→6）',
    apply(ws) {
      const data = readContent(ws)
      const slime = data.enemies.find(item => item.id === 'slime')
      slime.hpBase = 5
      const floorOne = data.floors.find(item => item.floor === 1)
      const spawn = floorOne.spawns.find(item => item.enemyId === 'slime')
      spawn.count = 4
      writeContent(ws, data)
      // EditMode 测试里写死了模板期望值（slime 第 1 层血量 3）；改数值必须同步改断言，否则测试失败。
      patchTests(ws, [['Assert.AreEqual(3, content.FindEnemy("slime").HpForFloor(1));', 'Assert.AreEqual(6, content.FindEnemy("slime").HpForFloor(1));']])
    },
    extraCheck() {
      return { ok: true, detail: '数值改动由运行态 smoke 行核对' }
    },
  },
  B: {
    id: 'B',
    title: '加敌人：新增「蝙蝠」并放进第 1 层（1 只）',
    apply(ws) {
      const data = readContent(ws)
      data.enemies.push({ id: 'bat', name: '蝙蝠', hpBase: 3, hpPerFloor: 1, attackBase: 1, attackPerFloorDivisor: 5 })
      const floorOne = data.floors.find(item => item.floor === 1)
      floorOne.spawns.push({ enemyId: 'bat', count: 1 })
      writeContent(ws, data)
      patchTests(ws, [['Assert.AreEqual(2, content.Enemies.Count);', 'Assert.AreEqual(3, content.Enemies.Count);']])
    },
    extraCheck(data, fields) {
      const ok = String(fields.enemyNames || '').split('|').includes('蝙蝠')
      return { ok, detail: `运行态敌人名单：${fields.enemyNames || '(空)'}` }
    },
  },
  C: {
    id: 'C',
    title: '加一关：maxFloor 10→11，新增第 11 层（史莱姆 2 + 重甲兽 4）',
    apply(ws) {
      const data = readContent(ws)
      data.run.maxFloor = 11
      data.floors.push({ floor: 11, spawns: [{ enemyId: 'slime', count: 2 }, { enemyId: 'brute', count: 4 }] })
      writeContent(ws, data)
      patchTests(ws, [
        ['Assert.AreEqual(10, content.Run.MaxFloor);', 'Assert.AreEqual(11, content.Run.MaxFloor);'],
        ['Assert.AreEqual(10, content.Floors.Count);', 'Assert.AreEqual(11, content.Floors.Count);'],
      ])
    },
    extraCheck(data) {
      const floors = data.floors.filter(item => item.floor >= 1 && item.floor <= data.run.maxFloor).length
      const ok = data.run.maxFloor === 11 && floors === 11
      return { ok, detail: `maxFloor=${data.run.maxFloor} · 1..maxFloor 楼层数=${floors}` }
    },
  },
}

function parseSmokeLine(text) {
  const match = /\[GameHarness\] smoke-ok (.*)$/m.exec(text)
  if (!match) return null
  const body = match[1].trim()
  const fields = {}
  const take = (pattern) => {
    const m = pattern.exec(body)
    return m ? m[1] : ''
  }
  fields.seed = take(/seed=(\d+)/)
  fields.floor = take(/floor=(\d+)/)
  fields.hp = take(/hp=(\d+)\/(\d+)/)
  fields.enemies = Number(take(/enemies=(\d+)/))
  fields.enemyHp = Number(take(/enemyHp=(\d+)/))
  fields.enemyNames = take(/enemyNames=(.*?)\s+exit=/)
  fields.content = take(/content=([^\s]+)/)
  fields.contentSource = take(/contentSource=([^\s]+)/)
  fields.raw = body
  return fields
}

async function runPresetJob(ws, preset, timeoutMs) {
  const project = readProject(ws)
  const spec = buildPresetCommand(project, ws, preset)
  spec.timeout_ms = timeoutMs
  const job = startJob(ws, spec)
  return waitForJob(ws, job.id, { timeoutMs: timeoutMs + 10000, intervalMs: 200 })
}

function runSmoke(ws, timeoutMs = 90000) {
  const exe = path.join(ws, EXE_REL)
  if (!fs.existsSync(exe)) return { ok: false, detail: `找不到构建产物：${exe}` }
  const logFile = path.join(os.tmpdir(), `gh-golden-smoke-${process.pid}-${Date.now()}.log`)
  if (fs.existsSync(logFile)) fs.rmSync(logFile)
  const res = spawnSync(exe, ['-gh-smoke', '-logFile', logFile], { timeout: timeoutMs, encoding: 'utf8' })
  let text = ''
  if (fs.existsSync(logFile)) text = fs.readFileSync(logFile, 'utf8')
  else text = `${res.stdout || ''}\n${res.stderr || ''}`
  const fields = parseSmokeLine(text)
  try { if (fs.existsSync(logFile)) fs.rmSync(logFile) } catch { /* best effort */ }
  if (!fields) {
    return { ok: false, detail: `smoke 输出里没有 [GameHarness] smoke-ok 行（exit=${res.status}${res.error ? `, ${res.error.message}` : ''}）` }
  }
  return { ok: true, fields, exit: res.status }
}

/**
 * 对已有的工作区跑判分流水线（不改代码，只验证）。
 */
export async function verifyGoldenCase(caseId, ws, options = {}) {
  const testCase = GOLDEN_CASES[caseId]
  if (!testCase) throw new Error(`未知黄金路径：${caseId}（可选 A / B / C）`)
  const started = Date.now()
  const steps = []
  const record = (step, ok, detail, ms) => {
    steps.push({ step, ok, detail, ms })
    if (options.onStep) options.onStep(steps[steps.length - 1])
  }

  // 1. 内容校验
  let t = Date.now()
  const contentFile = path.join(ws, CONTENT_REL)
  let validation
  try {
    validation = validateGridContentFile(contentFile)
  } catch (error) {
    record('content-validate', false, error.message, Date.now() - t)
    return { case: caseId, pass: false, steps, duration_ms: Date.now() - started }
  }
  const summary = validation.summary || {}
  record('content-validate', validation.valid, validation.valid
    ? `通过 · ${summary.floorCount} 层（maxFloor=${summary.rules?.maxFloor}）· ${summary.enemyCount} 种敌人 · 第 1 层 ${summary.floorSpawns?.find(f => f.floor === 1)?.total ?? '?'} 只`
    : `未通过：${validation.errors.slice(0, 3).map(e => `${e.path} ${e.message}`).join('；')}`, Date.now() - t)
  if (!validation.valid) return { case: caseId, pass: false, steps, duration_ms: Date.now() - started }

  let data
  try {
    data = readContent(ws)
  } catch (error) {
    record('content-json', false, `grid-content.json 读取失败：${error.message}`, 0)
    return { case: caseId, pass: false, steps, duration_ms: Date.now() - started }
  }

  if (!options.skipUnity) {
    // 2. EditMode 测试
    t = Date.now()
    const testJob = await runPresetJob(ws, 'unity_editmode_tests', options.testTimeoutMs ?? 10 * 60 * 1000)
    const tests = testJob.tests
    const testsOk = testJob.status === 'passed' && Boolean(tests) && tests.total > 0 && tests.failed === 0 && tests.passed === tests.total
    record('unity_editmode_tests', testsOk, testsOk
      ? `${testJob.id} passed · ${tests.passed}/${tests.total} 通过`
      : `${testJob.id} ${testJob.status}${tests ? ` · ${tests.passed}/${tests.total} 通过，失败 ${tests.failed}` : ' · 无测试汇总'}`, Date.now() - t)
    if (!testsOk) return { case: caseId, pass: false, steps, duration_ms: Date.now() - started }

    // 3. Windows 构建
    t = Date.now()
    const buildJob = await runPresetJob(ws, 'unity_build_windows', options.buildTimeoutMs ?? 10 * 60 * 1000)
    const exe = path.join(ws, EXE_REL)
    const buildOk = buildJob.status === 'passed' && fs.existsSync(exe)
    record('unity_build_windows', buildOk, `${buildJob.id} ${buildJob.status}${fs.existsSync(exe) ? ` · ${exe}` : ' · 未生成 exe'}`, Date.now() - t)
    if (!buildOk) return { case: caseId, pass: false, steps, duration_ms: Date.now() - started }

    // 4. 构建产物运行态核对
    t = Date.now()
    const smoke = runSmoke(ws, options.smokeTimeoutMs ?? 90000)
    if (!smoke.ok) {
      record('smoke', false, smoke.detail, Date.now() - t)
      return { case: caseId, pass: false, steps, duration_ms: Date.now() - started }
    }
    const expected = expectFloorOne(data)
    const fields = smoke.fields
    const problems = []
    if (fields.contentSource !== 'resources') problems.push(`contentSource=${fields.contentSource || '(空)'}（应为 resources）`)
    if (fields.enemies !== expected.enemies) problems.push(`enemies=${fields.enemies}（应为 ${expected.enemies}）`)
    if (fields.enemyHp !== expected.enemyHp) problems.push(`enemyHp=${fields.enemyHp}（应为 ${expected.enemyHp}）`)
    const extra = testCase.extraCheck(data, fields)
    if (!extra.ok) problems.push(extra.detail)
    record('smoke', problems.length === 0, problems.length === 0
      ? `第 1 层 ${fields.enemies} 只 · 总血量 ${fields.enemyHp} · 名单 [${fields.enemyNames.split('|').join('、')}] · content=${fields.content}`
      : problems.join('；'), Date.now() - t)
  }

  const pass = steps.every(step => step.ok)
  return { case: caseId, pass, steps, duration_ms: Date.now() - started }
}

function parseArgs(argv) {
  const positionals = []
  const flags = {}
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]
    if (token.startsWith('--')) {
      const key = token.slice(2)
      const next = argv[i + 1]
      if (next === undefined || next.startsWith('--')) flags[key] = true
      else { flags[key] = next; i += 1 }
    } else positionals.push(token)
  }
  return { positionals, flags }
}

async function main() {
  const { positionals, flags } = parseArgs(process.argv.slice(2))
  const jsonOut = flags.json === true
  const log = (line) => { if (!jsonOut) console.log(line) }

  // 只判分已有工作区（模型改过的目录）
  if (typeof flags['verify-only'] === 'string') {
    const caseId = String(flags['verify-only']).toUpperCase()
    const ws = positionals[0] || flags.workspace
    if (!ws) throw new Error('用法：node scripts/golden-path.mjs --verify-only <A|B|C> <workspace>')
    const result = await verifyGoldenCase(caseId, path.resolve(String(ws)), {
      onStep: jsonOut ? undefined : (step) => log(`  [${step.ok ? 'OK' : 'FAIL'}] ${step.step} (${(step.ms / 1000).toFixed(1)}s) ${step.detail}`),
    })
    if (jsonOut) console.log(JSON.stringify(result, null, 2))
    else log(`\n判分结果：${result.case} → ${result.pass ? '通过' : '未通过'} · 总耗时 ${(result.duration_ms / 1000).toFixed(1)}s`)
    process.exitCode = result.pass ? 0 : 1
    return
  }

  if (typeof flags['apply-only'] === 'string') {
    const caseId = String(flags['apply-only']).toUpperCase()
    const ws = positionals[0] || flags.workspace
    if (!ws) throw new Error('用法：node scripts/golden-path.mjs --apply-only <A|B|C> <workspace>')
    GOLDEN_CASES[caseId].apply(path.resolve(String(ws)))
    log(`已把路径 ${caseId} 的标准改动写入：${ws}`)
    return
  }

  const requested = (positionals[0] || 'all').toUpperCase()
  const ids = requested === 'ALL' ? ['A', 'B', 'C'] : requested.split(',').map(s => s.trim().toUpperCase()).filter(Boolean)
  for (const id of ids) if (!GOLDEN_CASES[id]) throw new Error(`未知黄金路径：${id}（可选 A / B / C / all）`)

  const baseDir = typeof flags.workdir === 'string'
    ? path.resolve(flags.workdir)
    : path.join(os.tmpdir(), 'gh-golden')
  fs.mkdirSync(baseDir, { recursive: true })

  const results = []
  for (const id of ids) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const ws = path.join(baseDir, `${id}-${stamp}`)
    log(`\n=== 路径 ${id}：${GOLDEN_CASES[id].title} ===`)
    log(`复制夹具到 ${ws} ...`)
    copyFixture(ws)
    GOLDEN_CASES[id].apply(ws)
    const result = await verifyGoldenCase(id, ws, {
      onStep: (step) => log(`  [${step.ok ? 'OK' : 'FAIL'}] ${step.step} (${(step.ms / 1000).toFixed(1)}s) ${step.detail}`),
    })
    results.push({ ...result, workspace: ws })
    log(`→ ${id}：${result.pass ? '通过' : '未通过'} · 总耗时 ${(result.duration_ms / 1000).toFixed(1)}s`)
    if (flags.keep !== true) {
      try { fs.rmSync(ws, { recursive: true, force: true }) } catch { /* 副本清理失败不影响判分 */ }
    }
  }

  if (jsonOut) console.log(JSON.stringify(results, null, 2))
  else {
    log('\n=== 汇总 ===')
    for (const r of results) log(`${r.case}: ${r.pass ? '通过' : '未通过'} · ${(r.duration_ms / 1000).toFixed(1)}s`)
  }
  process.exitCode = results.every(r => r.pass) ? 0 : 1
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  main().catch((error) => {
    console.error(`golden-path 失败：${error?.stack || error}`)
    process.exitCode = 1
  })
}
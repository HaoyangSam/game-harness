#!/usr/bin/env node
/**
 * 黄金路径「中等模型」试跑器（第 0 步 baseline 用）。
 *
 * 对每条黄金路径：复制 examples/first-slice 到临时目录 → 让本机 claude CLI（当前配置的 DeepSeek 模型）
 * 在副本里独立完成改动 → 用 scripts/golden-path.mjs 的 verifyGoldenCase 真实跑
 * 内容校验 / EditMode 测试 / Windows 构建 / exe smoke 判分 → 把耗时与失败原因写进 docs/baseline-runs.json。
 *
 * 用法：
 *   node scripts/baseline-trial.mjs --case A --runs 5
 *   node scripts/baseline-trial.mjs --case all --runs 5
 *   node scripts/baseline-trial.mjs --case A --runs 1 --keep --trials-dir <dir>
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { copyFixture, verifyGoldenCase, GOLDEN_CASES, REPO_ROOT } from './golden-path.mjs'

const CLI = path.join(REPO_ROOT, 'bin', 'game-harness.mjs')
export const MODEL_LABEL = process.env.GAME_HARNESS_BASELINE_MODEL || 'deepseek-flash[1m]（claude CLI · ANTHROPIC_BASE_URL=api.deepseek.com/anthropic）'

const TASKS = {
  A: '把第 1 层（floor 1）史莱姆的数量从 2 只改成 4 只，并把史莱姆的基础血量 hpBase 从 2 改成 5。完成后游戏里第 1 层应该有 4 只史莱姆、每只血量 6。',
  B: '新增一种敌人「蝙蝠」：id 用 bat，hpBase 3、hpPerFloor 1、attackBase 1、attackPerFloorDivisor 5；把它放进第 1 层，数量 1 只。完成后游戏里第 1 层应该出现蝙蝠。',
  C: '把游戏加长一关：最大层数 maxFloor 从 10 改成 11，并新增第 11 层（2 只史莱姆 + 4 只重甲兽）。完成后内容校验和 EditMode 测试都要通过。',
}

export function buildPrompt(caseId) {
  return `你在 Windows 上工作，当前目录就是一个 Game Harness 游戏项目工作区（里面有 UnityProject、.game-harness、docs）。Unity 是 6000.7.1f1，已安装，不要自己去装或找 Unity。

harness 命令行在 ${CLI}，在 workspace 目录下这样用（node 22 已在 PATH）：

- 内容校验：node "${CLI}" content-validate --workspace .
- EditMode 测试：node "${CLI}" preset unity_editmode_tests --workspace .   （返回 job id 后）node "${CLI}" wait <jobId> --workspace . --timeout-ms 300000
- Windows 构建：node "${CLI}" preset unity_build_windows --workspace .   （返回 job id 后）node "${CLI}" wait <jobId> --workspace . --timeout-ms 300000
- 运行态冒烟：UnityProject\\Builds\\Windows\\GameHarness.exe -gh-smoke -logFile smoke.log  然后查看 smoke.log 里的 [GameHarness] smoke-ok 行

任务：${TASKS[caseId]}

要求：
1. 直接修改 UnityProject 里的文件完成；不要改 .game-harness 里的账本文件，不要动当前目录之外的任何文件。
2. 必须真实跑到：content-validate 通过、unity_editmode_tests 全部通过、unity_build_windows 成功、smoke-ok 行能体现你的改动。
3. 如果测试或校验失败，读报错、改好、重跑，直到全部通过，不要跳过或删测试。
4. 最后用 3 句话以内汇报：改了什么文件、跑了哪些命令、结果如何。`
}

function runClaude(ws, prompt, timeoutMs) {
  return new Promise((resolve) => {
    const started = Date.now()
    const args = ['-p', '--output-format', 'json', '--dangerously-skip-permissions', '--max-turns', '80']
    const child = spawn('claude', args, { cwd: ws, shell: true, windowsHide: true, env: { ...process.env } })
    let stdout = ''
    let stderr = ''
    let timedOut = false
    child.stdout.on('data', (chunk) => { stdout += chunk.toString('utf8') })
    child.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8') })
    const timer = setTimeout(() => { timedOut = true; try { child.kill() } catch { /* ignore */ } }, timeoutMs)
    child.on('error', (error) => { clearTimeout(timer); resolve({ ok: false, error: error.message, stdout, stderr, duration_ms: Date.now() - started, timedOut }) })
    child.on('close', (code) => {
      clearTimeout(timer)
      let parsed = null
      const trimmed = stdout.trim()
      const jsonStart = trimmed.indexOf('{')
      if (jsonStart >= 0) {
        try { parsed = JSON.parse(trimmed.slice(jsonStart)) } catch { /* keep raw text */ }
      }
      resolve({ ok: code === 0 && !timedOut, exit_code: code, parsed, stdout, stderr, duration_ms: Date.now() - started, timedOut })
    })
    child.stdin.write(prompt, 'utf8')
    child.stdin.end()
  })
}

function summarizeClaude(run) {
  const p = run.parsed || {}
  return {
    exit_code: run.exit_code ?? null,
    timed_out: run.timedOut === true,
    num_turns: p.num_turns ?? null,
    is_error: p.is_error ?? null,
    result_excerpt: typeof p.result === 'string' ? p.result.slice(0, 800) : '',
    usage: p.usage ? { input_tokens: p.usage.input_tokens ?? null, output_tokens: p.usage.output_tokens ?? null } : null,
    stderr_excerpt: String(run.stderr || '').slice(0, 400),
  }
}

function parseArgs(argv) {
  const flags = {}
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]
    if (!token.startsWith('--')) continue
    const key = token.slice(2)
    const next = argv[i + 1]
    if (next === undefined || next.startsWith('--')) flags[key] = true
    else { flags[key] = next; i += 1 }
  }
  return flags
}

async function main() {
  const flags = parseArgs(process.argv.slice(2))
  const caseArg = String(flags.case || 'A').toUpperCase()
  const cases = caseArg === 'ALL' ? ['A', 'B', 'C'] : caseArg.split(',').map(s => s.trim().toUpperCase())
  for (const id of cases) if (!GOLDEN_CASES[id]) throw new Error(`未知黄金路径：${id}`)
  const runs = Math.max(1, Number(flags.runs) || 1)
  const timeoutMs = Math.max(1, Number(flags['timeout-min']) || 12) * 60 * 1000
  const trialsDir = typeof flags['trials-dir'] === 'string' ? path.resolve(flags['trials-dir']) : path.join(os.tmpdir(), 'gh-baseline-trials')
  const outFile = path.resolve(REPO_ROOT, typeof flags.out === 'string' ? flags.out : 'docs/baseline-runs.json')
  fs.mkdirSync(trialsDir, { recursive: true })

  const records = fs.existsSync(outFile) ? (() => { try { return JSON.parse(fs.readFileSync(outFile, 'utf8')) } catch { return [] } })() : []
  const startedAt = new Date().toISOString()
  for (const caseId of cases) {
    // 续跑：已有记录的试次编号往后接，不覆盖之前的成绩。
    const priorCount = records.filter(item => item.case === caseId).length
    for (let i = 1; i <= runs; i += 1) {
      const trialNo = priorCount + i
      const stamp = new Date().toISOString().replace(/[:.]/g, '-')
      const ws = path.join(trialsDir, `${caseId}-${trialNo}-${stamp}`)
      process.stderr.write(`[${new Date().toISOString()}] ${caseId} 第 ${trialNo} 次：复制夹具 → ${ws}\n`)
      copyFixture(ws)
      const run = await runClaude(ws, buildPrompt(caseId), timeoutMs)
      process.stderr.write(`[${new Date().toISOString()}] ${caseId} 第 ${trialNo} 次：模型结束（${(run.duration_ms / 1000).toFixed(0)}s，exit=${run.exit_code}${run.timedOut ? '，超时' : ''}）→ 开始判分\n`)
      const verdict = await verifyGoldenCase(caseId, ws, {})
      const failed = verdict.steps.find(step => !step.ok)
      const record = {
        case: caseId,
        trial: trialNo,
        model: MODEL_LABEL,
        started_at: stamp,
        model_duration_ms: run.duration_ms,
        verify_duration_ms: verdict.duration_ms,
        total_duration_ms: run.duration_ms + verdict.duration_ms,
        pass: verdict.pass,
        failed_step: failed ? failed.step : '',
        failure_reason: failed ? failed.detail : '',
        steps: verdict.steps,
        claude: summarizeClaude(run),
      }
      records.push(record)
      fs.writeFileSync(outFile, `${JSON.stringify(records, null, 2)}\n`, 'utf8')
      process.stderr.write(`[${new Date().toISOString()}] ${caseId} 第 ${i} 次：${verdict.pass ? '通过' : `未通过（${record.failed_step}: ${record.failure_reason}）`} · 模型 ${(run.duration_ms / 1000).toFixed(0)}s + 判分 ${(verdict.duration_ms / 1000).toFixed(0)}s\n`)
      if (flags.keep !== true) {
        try { fs.rmSync(ws, { recursive: true, force: true }) } catch { /* 清理失败不影响结果 */ }
      }
    }
  }
  console.log(JSON.stringify({ out: outFile, started_at: startedAt, added: records.filter(r => r.started_at >= startedAt).map(r => ({ case: r.case, trial: r.trial, pass: r.pass, model_ms: r.model_duration_ms, verify_ms: r.verify_duration_ms, failed_step: r.failed_step, failure_reason: r.failure_reason })) }, null, 2))
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  main().catch((error) => {
    console.error(`baseline-trial 失败：${error?.stack || error}`)
    process.exitCode = 1
  })
}
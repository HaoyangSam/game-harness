/**
 * 结构化试玩记录 + 版本摘要 + 版本 diff —— 零第三方依赖，Node 22+。
 *
 * 文件：
 *   .game-harness/playtests.json  { schema, next_id, playtests: [{id, seq, created_at, build_label, minutes, fun, stuck, bored, wish, note}] }
 *   .game-harness/versions.json   { schema, next_seq, versions: [{seq, snapshot_id, created_at, title, summary:[≤3], playtest_id}] }
 *
 * 旧版 game_playtest_add（写 docs/qa/PLAYTESTS.md）保留；harness.mjs 的 addPlaytest 会顺带调用 appendPlaytestRecord 同步写入 playtests.json。
 * 本模块不 import harness.mjs（避免循环依赖），错误对象带 code 字段。
 */
import fs from 'node:fs'
import path from 'node:path'

export const PLAYTEST_SCHEMA = 1
export const VERSION_SCHEMA = 1
export const MAX_VERSION_SUMMARY = 3

function fail(message, code = 'INVALID_INPUT') {
  const error = new Error(message)
  error.code = code
  error.name = 'GameHarnessError'
  return error
}

function nowIso() {
  return new Date().toISOString()
}

function harnessDir(ws) {
  return path.join(path.resolve(ws), '.game-harness')
}

export function playtestsFile(workspace) {
  return path.join(harnessDir(workspace), 'playtests.json')
}

export function versionsFile(workspace) {
  return path.join(harnessDir(workspace), 'versions.json')
}

function writeJsonAtomic(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`
  fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
  fs.renameSync(tmp, file)
}

function readJsonOr(file, fallback) {
  if (!fs.existsSync(file)) return fallback()
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (error) {
    throw fail(`文件损坏：${file}（${error.message}）`, 'CORRUPT')
  }
}

function cleanString(value, field, { required = false, max = 2000 } = {}) {
  if (value === undefined || value === null) {
    if (required) throw fail(`${field} 不能为空`)
    return ''
  }
  if (typeof value !== 'string') throw fail(`${field} 必须是字符串`)
  const out = value.trim()
  if (required && !out) throw fail(`${field} 不能为空`)
  if (out.length > max) throw fail(`${field} 过长（上限 ${max} 字符）`)
  return out
}

export function readPlaytests(workspace) {
  const data = readJsonOr(playtestsFile(workspace), () => ({ schema: PLAYTEST_SCHEMA, next_id: 1, playtests: [] }))
  if (!data || typeof data !== 'object' || !Array.isArray(data.playtests)) throw fail('playtests.json 格式无效', 'CORRUPT')
  data.schema = PLAYTEST_SCHEMA
  if (!Number.isInteger(data.next_id) || data.next_id < 1) data.next_id = data.playtests.length + 1
  return data
}

export function readVersions(workspace) {
  const data = readJsonOr(versionsFile(workspace), () => ({ schema: VERSION_SCHEMA, next_seq: 1, versions: [] }))
  if (!data || typeof data !== 'object' || !Array.isArray(data.versions)) throw fail('versions.json 格式无效', 'CORRUPT')
  data.schema = VERSION_SCHEMA
  if (!Number.isInteger(data.next_seq) || data.next_seq < 1) data.next_seq = data.versions.length + 1
  return data
}

export function listPlaytests(workspace) {
  return [...readPlaytests(workspace).playtests].sort((a, b) => String(a.id).localeCompare(String(b.id), undefined, { numeric: true }))
}

export function listVersions(workspace) {
  return [...readVersions(workspace).versions].sort((a, b) => a.seq - b.seq)
}

export function latestVersion(workspace) {
  const list = listVersions(workspace)
  return list.length ? list[list.length - 1] : null
}

export function latestPlaytest(workspace) {
  const list = listPlaytests(workspace)
  return list.length ? list[list.length - 1] : null
}

/**
 * 低层：追加一条结构化试玩记录（不校验“是否是 Game Harness 项目”之外的东西）。
 * 返回写入的记录。
 */
export function appendPlaytestRecord(workspace, input = {}) {
  const data = readPlaytests(workspace)
  const fun = Number(input.fun)
  if (!Number.isInteger(fun) || fun < 1 || fun > 5) throw fail('fun 必须是 1–5 的整数')
  let minutes = input.minutes === undefined || input.minutes === null || input.minutes === '' ? null : Number(input.minutes)
  if (minutes !== null && (!Number.isFinite(minutes) || minutes < 0 || minutes > 600)) throw fail('minutes 必须在 0–600 之间（分钟）')
  if (minutes !== null) minutes = Math.round(minutes * 10) / 10
  const versions = readVersions(workspace).versions
  let seq = input.seq === undefined || input.seq === null || input.seq === '' ? null : Number(input.seq)
  if (seq === null) {
    const latest = versions.length ? Math.max(...versions.map(item => item.seq)) : 0
    seq = latest
  }
  if (!Number.isInteger(seq) || seq < 0) throw fail('seq 必须是非负整数（对应的版本号）')
  const record = {
    id: `pt-${data.next_id}`,
    seq,
    created_at: nowIso(),
    build_label: cleanString(input.build_label, 'build_label', { max: 120 }),
    minutes,
    fun,
    stuck: cleanString(input.stuck, 'stuck', { max: 2000 }),
    bored: cleanString(input.bored, 'bored', { max: 2000 }),
    wish: cleanString(input.wish, 'wish', { max: 1000 }),
    note: cleanString(input.note, 'note', { max: 2000 }),
  }
  data.playtests.push(record)
  data.next_id += 1
  writeJsonAtomic(playtestsFile(workspace), data)

  // 把 playtest_id 回填到对应版本（如果这个版本还没有试玩记录）。
  if (seq >= 1) {
    const vdata = readVersions(workspace)
    const version = vdata.versions.find(item => item.seq === seq)
    if (version && !version.playtest_id) {
      version.playtest_id = record.id
      writeJsonAtomic(versionsFile(workspace), vdata)
    }
  }
  return record
}

/** 校验并写入存档快照（版本快照）。延迟加载 snapshots.mjs，避免与 harness.mjs 的 import 顺序纠缠。 */
async function ensureVersionSnapshot(workspace, seq, title) {
  const { createSnapshot } = await import('./snapshots.mjs')
  return createSnapshot(workspace, { reason: `version:${seq}`, summary: title })
}

/**
 * 记一条结构化试玩（4 问格式）：{ fun 1–5, minutes, stuck, bored, wish, note, build_label, seq }。
 * 不传 seq 时默认对应当前最新版本。
 */
export function recordPlaytest(workspace, input = {}) {
  return appendPlaytestRecord(workspace, input)
}

/**
 * 写一条版本摘要（AI 每轮收尾必须写 1–3 条“玩家能感觉到”的变更）。
 * 自动创建对应的快照（snapshot_id）并关联上一版。
 * 返回版本记录 { seq, snapshot_id, created_at, title, summary, playtest_id, previous_seq, auto_snapshot }。
 */
export async function addVersion(workspace, input = {}) {
  const data = readVersions(workspace)
  const title = cleanString(input.title, 'title', { required: true, max: 120 })
  const rawSummary = Array.isArray(input.summary) ? input.summary : (typeof input.summary === 'string' ? input.summary.split(/\r?\n/) : null)
  if (!rawSummary) throw fail('summary 必须是 1–3 条字符串（数组）')
  const summary = rawSummary.map(item => cleanString(String(item ?? ''), 'summary 条目', { max: 200 })).filter(Boolean)
  if (summary.length < 1 || summary.length > MAX_VERSION_SUMMARY) {
    throw fail(`summary 必须写 1–${MAX_VERSION_SUMMARY} 条玩家能感觉到的变更（当前 ${summary.length} 条）`)
  }
  const seq = data.next_seq
  const previous = [...data.versions].sort((a, b) => a.seq - b.seq).pop() || null
  let snapshotId = input.snapshot_id === undefined || input.snapshot_id === null ? null : Number(input.snapshot_id)
  let autoSnapshot = false
  if (snapshotId === null) {
    const snap = await ensureVersionSnapshot(workspace, seq, title)
    snapshotId = snap.seq
    autoSnapshot = true
  } else if (!Number.isInteger(snapshotId) || snapshotId < 1) {
    throw fail('snapshot_id 必须是正整数（快照版本号）')
  }
  const record = {
    seq,
    snapshot_id: snapshotId,
    created_at: nowIso(),
    title,
    summary,
    playtest_id: input.playtest_id ? cleanString(String(input.playtest_id), 'playtest_id', { max: 40 }) : null,
    previous_seq: previous ? previous.seq : null,
  }
  const stored = { seq: record.seq, snapshot_id: record.snapshot_id, created_at: record.created_at, title: record.title, summary: record.summary, playtest_id: record.playtest_id }
  data.versions.push(stored)
  data.next_seq = seq + 1
  writeJsonAtomic(versionsFile(workspace), data)
  // 截图归属：上一版期间（晚于上一版 version.created_at）拍的截图改绑到新版本 seq。
  if (previous && previous.created_at) {
    try {
      const { rebindPreviewsForVersion } = await import('./previews.mjs')
      rebindPreviewsForVersion(workspace, { fromSeq: seq - 1, toSeq: seq, afterIso: previous.created_at })
    } catch { /* 截图索引损坏不阻塞版本记录 */ }
  }
  return { ...record, auto_snapshot: autoSnapshot }
}

function playtestTextLines(playtest) {
  if (!playtest) return []
  const lines = []
  if (playtest.stuck) lines.push(`卡住：${playtest.stuck}`)
  if (playtest.bored) lines.push(`无聊/太难：${playtest.bored}`)
  if (playtest.wish) lines.push(`最想改：${playtest.wish}`)
  if (playtest.note) lines.push(`备注：${playtest.note}`)
  return lines
}

/**
 * 生成某一版与上一版的 diff：fun 分变化 + 文本对比（版本摘要增删 + 试玩文本），供 studio 显示、也作为下一轮任务输入。
 */
export function diffVersions(workspace, seq = null) {
  const versions = listVersions(workspace)
  if (!versions.length) return null
  const target = seq === null || seq === undefined ? versions[versions.length - 1] : versions.find(item => item.seq === Number(seq))
  if (!target) throw fail(`找不到第 ${seq} 版版本记录`, 'VERSION_NOT_FOUND')
  const index = versions.findIndex(item => item.seq === target.seq)
  const previous = index > 0 ? versions[index - 1] : null
  const playtests = listPlaytests(workspace)
  const byId = id => (id ? playtests.find(item => item.id === id) || null : null)
  const latestFor = version => (version ? (byId(version.playtest_id) || [...playtests].reverse().find(item => item.seq === version.seq) || null) : null)
  const currentPlaytest = latestFor(target)
  const previousPlaytest = latestFor(previous)

  const prevSummary = previous ? previous.summary : []
  const added = target.summary.filter(line => !prevSummary.includes(line))
  const removed = prevSummary.filter(line => !target.summary.includes(line))
  const currentLines = playtestTextLines(currentPlaytest)
  const previousLines = playtestTextLines(previousPlaytest)
  const funBefore = previousPlaytest ? previousPlaytest.fun : null
  const funAfter = currentPlaytest ? currentPlaytest.fun : null

  const textLines = []
  if (previous) textLines.push(`第 ${previous.seq} 版 → 第 ${target.seq} 版「${target.title}」`)
  else textLines.push(`第 ${target.seq} 版「${target.title}」（第一版）`)
  if (funAfter !== null && funBefore !== null) {
    const delta = funAfter - funBefore
    textLines.push(`试玩分数：${funBefore}/5 → ${funAfter}/5（${delta > 0 ? `+${delta}` : delta === 0 ? '持平' : delta}）`)
  } else if (funAfter !== null) {
    textLines.push(`试玩分数：${funAfter}/5（上一版没有试玩记录）`)
  } else {
    textLines.push('试玩分数：这一版还没有试玩记录')
  }
  if (added.length) textLines.push(`新增：${added.join('；')}`)
  if (removed.length) textLines.push(`去掉：${removed.join('；')}`)
  if (!added.length && !removed.length && previous) textLines.push('版本摘要与上一版相同')
  if (currentLines.length) textLines.push(`这一版玩家反馈：${currentLines.join('；')}`)
  if (target.seq >= 1 && currentPlaytest && currentPlaytest.wish) textLines.push(`下一轮任务输入：${currentPlaytest.wish}`)

  return {
    seq: target.seq,
    previous_seq: previous ? previous.seq : null,
    title: target.title,
    previous_title: previous ? previous.title : null,
    summary: target.summary,
    summary_added: added,
    summary_removed: removed,
    fun_before: funBefore,
    fun_after: funAfter,
    fun_delta: funAfter !== null && funBefore !== null ? funAfter - funBefore : null,
    playtest: currentPlaytest,
    previous_playtest: previousPlaytest,
    playtest_text_current: currentLines,
    playtest_text_previous: previousLines,
    next_round_input: currentPlaytest?.wish || '',
    text: textLines.join('\n'),
  }
}

export function formatVersion(version) {
  const lines = [`第 ${version.seq} 版「${version.title}」· ${String(version.created_at || '').replace('T', ' ').slice(0, 19)} · 快照 ${version.snapshot_id}${version.playtest_id ? ` · 试玩 ${version.playtest_id}` : ''}`]
  for (const line of version.summary) lines.push(`  · ${line}`)
  return lines.join('\n')
}

export function formatPlaytest(pt) {
  const parts = [`${pt.id} · 第 ${pt.seq} 版${pt.build_label ? `（${pt.build_label}）` : ''} · 好玩 ${pt.fun}/5${pt.minutes !== null && pt.minutes !== undefined ? ` · 玩了 ${pt.minutes} 分钟` : ''}`]
  if (pt.stuck) parts.push(`  卡住：${pt.stuck}`)
  if (pt.bored) parts.push(`  无聊/太难：${pt.bored}`)
  if (pt.wish) parts.push(`  最想改：${pt.wish}`)
  if (pt.note) parts.push(`  备注：${pt.note}`)
  return parts.join('\n')
}
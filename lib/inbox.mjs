/**
 * Studio 的「说一句话」收件箱（v4）：
 *   - .game-harness/studio/inbox.jsonl 只追加，不删除、不改写原始记录；
 *   - 用户/Studio 写进来的是条目记录 { id, at, kind, text }；
 *   - 处理完由 AI 追加一条标记记录 { type: 'done', id, at } 表示这一条已处理；
 *   - 未处理条数只算没有 done 标记的条目。
 * 老文件里没有 id 的行用稳定 id「ib-line-<行号>」兜底。
 */
import fs from 'node:fs'
import path from 'node:path'

export const INBOX_SCHEMA = 1

function harnessDir(ws) {
  return path.join(path.resolve(ws), '.game-harness')
}

export function inboxFile(workspace) {
  return path.join(harnessDir(workspace), 'studio', 'inbox.jsonl')
}

function parseLines(workspace) {
  const file = inboxFile(workspace)
  let raw = ''
  try { raw = fs.readFileSync(file, 'utf8') } catch { return { file, lines: [], entries: [], done: new Set() } }
  const lines = raw.split(/\r?\n/)
  const entries = []
  const done = new Set()
  for (let i = 0; i < lines.length; i++) {
    const text = lines[i].trim()
    if (!text) continue
    let data
    try { data = JSON.parse(text) } catch { continue }
    if (!data || typeof data !== 'object' || Array.isArray(data)) continue
    if (data.type === 'done') {
      if (typeof data.id === 'string' && data.id) done.add(data.id)
      continue
    }
    if (typeof data.text !== 'string') continue
    const id = typeof data.id === 'string' && data.id ? data.id : `ib-line-${i + 1}`
    entries.push({
      id,
      at: typeof data.at === 'string' ? data.at : '',
      kind: data.kind === 'fix' ? 'fix' : 'say',
      text: data.text,
      line: i + 1,
    })
  }
  return { file, lines, entries, done }
}

/** 所有条目（含已处理标记 done），保持原始写入顺序。 */
export function listInbox(workspace) {
  const { entries, done } = parseLines(workspace)
  return entries.map(entry => ({ ...entry, done: done.has(entry.id) }))
}

/** 还没标 done 的条目。 */
export function listPendingInbox(workspace) {
  return listInbox(workspace).filter(entry => !entry.done)
}

export function countPendingInbox(workspace) {
  return listPendingInbox(workspace).length
}

function nextEntryId(entries) {
  let max = 0
  for (const entry of entries) {
    const match = /^ib-(\d+)$/.exec(entry.id)
    if (match) max = Math.max(max, Number(match[1]))
  }
  return `ib-${max + 1}`
}

/** 追加一条未处理的话。返回 { entry, pending, count }（count = 当前未处理条数）。 */
export function appendInboxEntry(workspace, text, kind = 'say') {
  const value = String(text === undefined || text === null ? '' : text).trim()
  if (!value) throw Object.assign(new Error('先说一句想让游戏变成什么样吧。'), { code: 'INBOX_EMPTY' })
  if (value.length > 2000) throw Object.assign(new Error('这句话太长了（上限 2000 字）'), { code: 'INBOX_TOO_LONG' })
  const { file, entries } = parseLines(workspace)
  const entry = {
    id: nextEntryId(entries),
    at: new Date().toISOString(),
    kind: kind === 'fix' ? 'fix' : 'say',
    text: value,
  }
  fs.mkdirSync(path.dirname(file), { recursive: true })
  let prefix = ''
  try {
    const existing = fs.readFileSync(file, 'utf8')
    if (existing && !existing.endsWith('\n')) prefix = '\n'
  } catch { /* 新文件 */ }
  fs.appendFileSync(file, `${prefix}${JSON.stringify(entry)}\n`, 'utf8')
  return { entry, pending: entry, count: countPendingInbox(workspace) }
}

/**
 * 把指定 id 的 inbox 条目标为 done：只在 inbox.jsonl 末尾追加 done 事件，不删原始记录。
 * 返回 { marked, already_done, pending_count, count }。
 */
export function markInboxDone(workspace, ids) {
  const list = (Array.isArray(ids) ? ids : [ids]).map(id => String(id === undefined || id === null ? '' : id).trim()).filter(Boolean)
  if (!list.length) throw Object.assign(new Error('要标哪几条已处理？请给至少一个 inbox 编号（例如 ib-1）。'), { code: 'INBOX_ID_REQUIRED' })
  const { file, entries, done } = parseLines(workspace)
  const known = new Map(entries.map(entry => [entry.id, entry]))
  const missing = list.filter(id => !known.has(id))
  if (missing.length) {
    throw Object.assign(new Error(`找不到这些收件箱条目：${missing.join(', ')}（原始记录没有被改动）`), { code: 'INBOX_NOT_FOUND' })
  }
  const marked = []
  const already = []
  const fresh = []
  for (const id of list) {
    if (done.has(id)) { already.push(id); continue }
    done.add(id)
    marked.push(id)
    fresh.push({ type: 'done', id, at: new Date().toISOString() })
  }
  if (fresh.length) {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    let prefix = ''
    try {
      const existing = fs.readFileSync(file, 'utf8')
      if (existing && !existing.endsWith('\n')) prefix = '\n'
    } catch { /* ignore */ }
    fs.appendFileSync(file, prefix + fresh.map(item => JSON.stringify(item)).join('\n') + '\n', 'utf8')
  }
  const pendingCount = countPendingInbox(workspace)
  return { marked, already_done: already, pending_count: pendingCount, count: pendingCount }
}

/** 生成直接粘贴给 AI 的一轮指令（含工作区绝对路径与“按 round brief 改一轮”）。 */
export function roundInstruction(workspace) {
  const ws = path.resolve(workspace)
  return [
    `请在 ${ws} 按 round brief 改一轮。`,
    `先运行 game-harness round brief --workspace "${ws}"（或调用 game_round_brief 工具），读未处理的话、当前版本摘要、最新试玩四问、机器人试跑结果和过期状态；`,
    '只做这一轮最值得改的一件事，改完跑验证；收尾必须调用 game_version_add 写版本摘要，并把处理过的收件箱条目标为 done（game_inbox_done 或 round done，不要删原始记录）。',
  ].join('\n')
}
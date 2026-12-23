/**
 * Data-driven GridRun content schema/validation for templates/unity-slice.
 * Runtime parsing lives in C# GridContent.cs; this module validates the same rules
 * before running Unity so agents can edit JSON (floors/enemies/upgrades) instead of rules code.
 */
import fs from 'node:fs'
import path from 'node:path'
import { GameHarnessError, readProject } from './harness.mjs'

export const GRID_CONTENT_REL = path.join('Assets', 'Game', 'Resources', 'grid-content.json')
export const GRID_CONTENT_SCHEMA_REL = path.join('Assets', 'Game', 'Resources', 'grid-content.schema.json')
export const GRID_CONTENT_SCHEMA_VERSION = 1

export const GRID_CONTENT_LIMITS = {
  board: { min: 2, max: 16 },
  maxFloor: { min: 1, max: 50 },
  startHp: { min: 1, max: 999 },
  startAttack: { min: 0, max: 99 },
  floorClearHeal: { min: 0, max: 99 },
  minMaxHp: { min: 1, max: 999 },
  upgradeChoices: { min: 1, max: 8 },
  enemies: { min: 1, max: 16 },
  hpBase: { min: 1, max: 999 },
  hpPerFloor: { min: 0, max: 99 },
  attackBase: { min: 0, max: 99 },
  attackPerFloorDivisor: { min: 1, max: 99 },
  spawnsPerFloor: { min: 1, max: 8 },
  spawnCount: { min: 1, max: 64 },
  upgrades: { min: 1, max: 32 },
  attackBonus: { min: -99, max: 99 },
  maxHpBonus: { min: -99, max: 99 },
  healOnKillBonus: { min: 0, max: 99 },
  healNowBonus: { min: 0, max: 999 },
}

const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,39}$/
const ROOT_KEYS = ['schemaVersion', 'id', 'title', 'board', 'run', 'enemies', 'floors', 'upgrades']
const BOARD_KEYS = ['width', 'height']
const RUN_KEYS = ['maxFloor', 'startHp', 'startAttack', 'floorClearHeal', 'minMaxHp', 'upgradeChoices']
const ENEMY_KEYS = ['id', 'name', 'hpBase', 'hpPerFloor', 'attackBase', 'attackPerFloorDivisor']
const FLOOR_KEYS = ['floor', 'spawns']
const SPAWN_KEYS = ['enemyId', 'count']
const UPGRADE_KEYS = ['id', 'name', 'description', 'attackBonus', 'maxHpBonus', 'healOnKillBonus', 'healNowBonus']

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function has(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key)
}

function typeName(value) {
  if (value === null) return 'null'
  if (Array.isArray(value)) return '数组'
  if (typeof value === 'number' && !Number.isInteger(value)) return '非整数数字'
  if (typeof value === 'object') return '对象'
  if (typeof value === 'string') return '字符串'
  if (typeof value === 'number') return '整数'
  return typeof value
}

function makeCollector(errors) {
  return {
    error(p, message) { errors.push({ path: p, message }) },
    checkObject(value, p, allowedKeys, requiredKeys) {
      if (!isObject(value)) {
        errors.push({ path: p, message: `必须是对象（当前 ${typeName(value)}）` })
        return false
      }
      if (allowedKeys) {
        for (const key of Object.keys(value)) {
          if (!allowedKeys.includes(key)) errors.push({ path: `${p}.${key}`, message: '未知字段' })
        }
      }
      if (requiredKeys) {
        for (const key of requiredKeys) {
          if (!has(value, key)) errors.push({ path: `${p}.${key}`, message: '缺失必填字段' })
        }
      }
      return true
    },
    checkString(value, p, min, max) {
      if (typeof value !== 'string') {
        errors.push({ path: p, message: `必须是字符串（当前 ${typeName(value)}）` })
        return false
      }
      if (!value.trim()) {
        errors.push({ path: p, message: '不能为空或纯空白' })
        return false
      }
      if (min !== undefined && (value.length < min || value.length > max)) {
        errors.push({ path: p, message: `长度必须在 ${min}..${max} 之间（当前 ${value.length}）` })
        return false
      }
      return true
    },
    checkId(value, p) {
      if (typeof value !== 'string') {
        errors.push({ path: p, message: `必须是字符串（当前 ${typeName(value)}）` })
        return false
      }
      if (!ID_PATTERN.test(value)) {
        errors.push({ path: p, message: `必须匹配 ^[a-z0-9][a-z0-9-]{0,39}$（当前 "${value}"）` })
        return false
      }
      return true
    },
    checkInt(value, p, range) {
      if (typeof value !== 'number' || !Number.isInteger(value)) {
        errors.push({ path: p, message: `必须是整数（当前 ${typeName(value)}）` })
        return false
      }
      if (value < range.min || value > range.max) {
        errors.push({ path: p, message: `必须在 ${range.min}..${range.max} 之间（当前 ${value}）` })
        return false
      }
      return true
    },
    checkArray(value, p, range) {
      if (!Array.isArray(value)) {
        errors.push({ path: p, message: `必须是数组（当前 ${typeName(value)}）` })
        return false
      }
      if (value.length < range.min || value.length > range.max) {
        errors.push({ path: p, message: `元素数量必须在 ${range.min}..${range.max} 之间（当前 ${value.length}）` })
        return false
      }
      return true
    },
  }
}

export function summarizeGridContent(data) {
  if (!isObject(data)) return null
  const floors = Array.isArray(data.floors) ? data.floors : []
  const enemies = Array.isArray(data.enemies) ? data.enemies : []
  const upgrades = Array.isArray(data.upgrades) ? data.upgrades : []
  const floorSpawns = floors
    .filter(isObject)
    .map(floor => ({
      floor: floor.floor,
      total: Array.isArray(floor.spawns)
        ? floor.spawns.reduce((sum, spawn) => sum + (isObject(spawn) && Number.isInteger(spawn.count) ? spawn.count : 0), 0)
        : 0,
    }))
  return {
    schemaVersion: data.schemaVersion,
    id: data.id,
    title: data.title,
    board: isObject(data.board) ? { width: data.board.width, height: data.board.height } : null,
    rules: isObject(data.run)
      ? {
          maxFloor: data.run.maxFloor,
          startHp: data.run.startHp,
          startAttack: data.run.startAttack,
          floorClearHeal: data.run.floorClearHeal,
          minMaxHp: data.run.minMaxHp,
          upgradeChoices: data.run.upgradeChoices,
        }
      : null,
    enemyCount: enemies.length,
    enemyIds: enemies.filter(isObject).map(item => item.id).filter(Boolean),
    floorCount: floors.length,
    upgradeCount: upgrades.length,
    totalSpawns: floorSpawns.reduce((sum, item) => sum + item.total, 0),
    maxSpawnsPerFloor: floorSpawns.reduce((max, item) => Math.max(max, item.total), 0),
    floorSpawns,
  }
}

export function validateGridContent(data) {
  const errors = []
  const V = makeCollector(errors)

  if (!V.checkObject(data, '$', ROOT_KEYS, ROOT_KEYS)) {
    return { valid: false, errors, summary: null }
  }

  if (has(data, 'schemaVersion')) V.checkInt(data.schemaVersion, '$.schemaVersion', { min: GRID_CONTENT_SCHEMA_VERSION, max: GRID_CONTENT_SCHEMA_VERSION })
  if (has(data, 'id')) V.checkId(data.id, '$.id')
  if (has(data, 'title')) V.checkString(data.title, '$.title', 1, 60)

  let width = null
  let height = null
  if (has(data, 'board') && V.checkObject(data.board, '$.board', BOARD_KEYS, BOARD_KEYS)) {
    if (has(data.board, 'width') && V.checkInt(data.board.width, '$.board.width', GRID_CONTENT_LIMITS.board)) width = data.board.width
    if (has(data.board, 'height') && V.checkInt(data.board.height, '$.board.height', GRID_CONTENT_LIMITS.board)) height = data.board.height
  }

  let maxFloor = null
  let upgradeChoices = null
  if (has(data, 'run') && V.checkObject(data.run, '$.run', RUN_KEYS, RUN_KEYS)) {
    if (has(data.run, 'maxFloor') && V.checkInt(data.run.maxFloor, '$.run.maxFloor', GRID_CONTENT_LIMITS.maxFloor)) maxFloor = data.run.maxFloor
    if (has(data.run, 'startHp')) V.checkInt(data.run.startHp, '$.run.startHp', GRID_CONTENT_LIMITS.startHp)
    if (has(data.run, 'startAttack')) V.checkInt(data.run.startAttack, '$.run.startAttack', GRID_CONTENT_LIMITS.startAttack)
    if (has(data.run, 'floorClearHeal')) V.checkInt(data.run.floorClearHeal, '$.run.floorClearHeal', GRID_CONTENT_LIMITS.floorClearHeal)
    if (has(data.run, 'minMaxHp')) V.checkInt(data.run.minMaxHp, '$.run.minMaxHp', GRID_CONTENT_LIMITS.minMaxHp)
    if (has(data.run, 'upgradeChoices') && V.checkInt(data.run.upgradeChoices, '$.run.upgradeChoices', GRID_CONTENT_LIMITS.upgradeChoices)) {
      upgradeChoices = data.run.upgradeChoices
    }
  }

  const enemyIds = new Set()
  if (has(data, 'enemies') && V.checkArray(data.enemies, '$.enemies', GRID_CONTENT_LIMITS.enemies)) {
    data.enemies.forEach((enemy, index) => {
      const p = `$.enemies[${index}]`
      if (!V.checkObject(enemy, p, ENEMY_KEYS, ENEMY_KEYS)) return
      if (has(enemy, 'id')) {
        if (V.checkId(enemy.id, `${p}.id`)) {
          if (enemyIds.has(enemy.id)) V.error(`${p}.id`, `重复的敌人 id：${enemy.id}`)
          else enemyIds.add(enemy.id)
        }
      }
      if (has(enemy, 'name')) V.checkString(enemy.name, `${p}.name`, 1, 24)
      if (has(enemy, 'hpBase')) V.checkInt(enemy.hpBase, `${p}.hpBase`, GRID_CONTENT_LIMITS.hpBase)
      if (has(enemy, 'hpPerFloor')) V.checkInt(enemy.hpPerFloor, `${p}.hpPerFloor`, GRID_CONTENT_LIMITS.hpPerFloor)
      if (has(enemy, 'attackBase')) V.checkInt(enemy.attackBase, `${p}.attackBase`, GRID_CONTENT_LIMITS.attackBase)
      if (has(enemy, 'attackPerFloorDivisor')) {
        V.checkInt(enemy.attackPerFloorDivisor, `${p}.attackPerFloorDivisor`, GRID_CONTENT_LIMITS.attackPerFloorDivisor)
      }
    })
  }

  const capacity = width !== null && height !== null ? width * height - 2 : null
  const seenFloors = new Set()
  const validFloors = new Set()
  if (has(data, 'floors') && V.checkArray(data.floors, '$.floors', GRID_CONTENT_LIMITS.maxFloor)) {
    data.floors.forEach((floorDef, index) => {
      const p = `$.floors[${index}]`
      if (!V.checkObject(floorDef, p, FLOOR_KEYS, FLOOR_KEYS)) return
      if (has(floorDef, 'floor')) {
        const max = maxFloor !== null ? maxFloor : GRID_CONTENT_LIMITS.maxFloor.max
        if (V.checkInt(floorDef.floor, `${p}.floor`, { min: 1, max })) {
          if (seenFloors.has(floorDef.floor)) {
            V.error(`${p}.floor`, `楼层重复：${floorDef.floor}`)
          } else {
            seenFloors.add(floorDef.floor)
            validFloors.add(floorDef.floor)
          }
        }
      }
      if (has(floorDef, 'spawns') && V.checkArray(floorDef.spawns, `${p}.spawns`, GRID_CONTENT_LIMITS.spawnsPerFloor)) {
        let total = 0
        let countsValid = true
        floorDef.spawns.forEach((spawn, spawnIndex) => {
          const sp = `${p}.spawns[${spawnIndex}]`
          if (!V.checkObject(spawn, sp, SPAWN_KEYS, SPAWN_KEYS)) {
            countsValid = false
            return
          }
          if (has(spawn, 'enemyId')) {
            if (V.checkString(spawn.enemyId, `${sp}.enemyId`, 1, 40)) {
              if (!enemyIds.has(spawn.enemyId)) V.error(`${sp}.enemyId`, `引用了未定义的敌人：${spawn.enemyId}`)
            }
          }
          if (has(spawn, 'count') && V.checkInt(spawn.count, `${sp}.count`, GRID_CONTENT_LIMITS.spawnCount)) {
            total += spawn.count
          } else {
            countsValid = false
          }
        })
        if (capacity !== null && countsValid && total > capacity) {
          V.error(`${p}.spawns`, `敌人总数 ${total} 超过棋盘可容纳上限 ${capacity}（width*height-2）`)
        }
      }
    })
    if (maxFloor !== null) {
      if (data.floors.length !== maxFloor) {
        V.error('$.floors', `必须恰好覆盖 1..${maxFloor} 层（当前有 ${data.floors.length} 层）`)
      }
      for (let floor = 1; floor <= maxFloor; floor += 1) {
        if (!validFloors.has(floor)) V.error('$.floors', `缺少第 ${floor} 层定义`)
      }
    }
  }

  let upgradeCount = 0
  if (has(data, 'upgrades') && V.checkArray(data.upgrades, '$.upgrades', GRID_CONTENT_LIMITS.upgrades)) {
    upgradeCount = data.upgrades.length
    const upgradeIds = new Set()
    data.upgrades.forEach((upgrade, index) => {
      const p = `$.upgrades[${index}]`
      if (!V.checkObject(upgrade, p, UPGRADE_KEYS, UPGRADE_KEYS)) return
      if (has(upgrade, 'id')) {
        if (V.checkId(upgrade.id, `${p}.id`)) {
          if (upgradeIds.has(upgrade.id)) V.error(`${p}.id`, `重复的升级 id：${upgrade.id}`)
          else upgradeIds.add(upgrade.id)
        }
      }
      if (has(upgrade, 'name')) V.checkString(upgrade.name, `${p}.name`, 1, 24)
      if (has(upgrade, 'description')) V.checkString(upgrade.description, `${p}.description`, 1, 80)
      if (has(upgrade, 'attackBonus')) V.checkInt(upgrade.attackBonus, `${p}.attackBonus`, GRID_CONTENT_LIMITS.attackBonus)
      if (has(upgrade, 'maxHpBonus')) V.checkInt(upgrade.maxHpBonus, `${p}.maxHpBonus`, GRID_CONTENT_LIMITS.maxHpBonus)
      if (has(upgrade, 'healOnKillBonus')) V.checkInt(upgrade.healOnKillBonus, `${p}.healOnKillBonus`, GRID_CONTENT_LIMITS.healOnKillBonus)
      if (has(upgrade, 'healNowBonus')) V.checkInt(upgrade.healNowBonus, `${p}.healNowBonus`, GRID_CONTENT_LIMITS.healNowBonus)
    })
    if (upgradeChoices !== null && upgradeCount < upgradeChoices) {
      V.error('$.upgrades', `升级数量 ${upgradeCount} 少于 run.upgradeChoices=${upgradeChoices}`)
    }
  }

  return { valid: errors.length === 0, errors, summary: summarizeGridContent(data) }
}

function scanStrictJsonTokens(text) {
  const source = String(text)
  const errors = []
  let pos = 0
  const len = source.length
  const skipWs = () => {
    while (pos < len) {
      const ch = source[pos]
      if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') pos += 1
      else break
    }
  }
  const syntax = message => { throw new SyntaxError(message) }
  const parseString = () => {
    const start = pos
    if (source[pos] !== '"') syntax('期望字符串')
    pos += 1
    while (pos < len) {
      const ch = source[pos++]
      if (ch === '"') return JSON.parse(source.slice(start, pos))
      if (ch === '\\') {
        if (pos >= len) syntax('转义序列不完整')
        const esc = source[pos++]
        if (esc === 'u') pos += 4
      }
    }
    return syntax('字符串没有闭合')
  }
  const parseNumber = path => {
    const start = pos
    while (pos < len && /[0-9eE+\-.]/.test(source[pos])) pos += 1
    const token = source.slice(start, pos)
    if (/[.eE]/.test(token)) {
      const normalized = Number(token)
      const hint = Number.isInteger(normalized) ? `请写成 ${normalized}` : '这里只接受整数'
      errors.push({ path, message: `数字 ${token} 使用了小数或指数记法；GridContent.Parse 只接受整数字面量（${hint}）` })
    }
    return Number(token)
  }
  const parseValue = path => {
    skipWs()
    if (pos >= len) return syntax('期望一个值，但已到结尾')
    const ch = source[pos]
    if (ch === '{') return parseObject(path)
    if (ch === '[') return parseArray(path)
    if (ch === '"') return parseString()
    if (ch === '-' || (ch >= '0' && ch <= '9')) return parseNumber(path)
    if (source.startsWith('true', pos)) { pos += 4; return true }
    if (source.startsWith('false', pos)) { pos += 5; return false }
    if (source.startsWith('null', pos)) { pos += 4; return null }
    return syntax(`意外的字符 '${ch}'`)
  }
  const parseObject = path => {
    pos += 1
    skipWs()
    const obj = {}
    const seen = new Set()
    if (source[pos] === '}') { pos += 1; return obj }
    while (true) {
      skipWs()
      const key = parseString()
      if (seen.has(key)) {
        errors.push({ path: `${path}.${key}`, message: `对象字段 "${key}" 重复；GridContent.Parse 会拒绝重复键` })
      }
      seen.add(key)
      skipWs()
      if (source[pos] !== ':') syntax(`字段 "${key}" 后缺少 ':'`)
      pos += 1
      obj[key] = parseValue(`${path}.${key}`)
      skipWs()
      if (source[pos] === '}') { pos += 1; return obj }
      if (source[pos] !== ',') syntax('对象缺少 \',\' 或 \'}\'')
      pos += 1
    }
  }
  const parseArray = path => {
    pos += 1
    skipWs()
    const list = []
    if (source[pos] === ']') { pos += 1; return list }
    while (true) {
      list.push(parseValue(`${path}[${list.length}]`))
      skipWs()
      if (source[pos] === ']') { pos += 1; return list }
      if (source[pos] !== ',') syntax('数组缺少 \',\' 或 \']\'')
      pos += 1
    }
  }
  parseValue('$')
  skipWs()
  if (pos !== len) syntax('文档结尾存在多余字符')
  return errors
}

export function parseGridContent(text) {
  let data
  try {
    data = JSON.parse(text)
  } catch (error) {
    return {
      valid: false,
      errors: [{ path: '$', message: `JSON 语法错误：${error.message}` }],
      summary: null,
      data: null,
    }
  }
  let strictErrors = []
  try {
    strictErrors = scanStrictJsonTokens(text)
  } catch { /* JSON.parse already validated the syntax; scanner is best-effort */ }
  if (strictErrors.length > 0) {
    return { valid: false, errors: strictErrors, summary: null, data: null }
  }
  return { ...validateGridContent(data), data }
}

export function resolveContentPath(workspace, options = {}) {
  const ws = path.resolve(workspace || process.cwd())
  if (typeof options.path === 'string' && options.path.trim()) {
    const p = options.path.trim()
    return path.isAbsolute(p) ? p : path.resolve(ws, p)
  }
  let unityProject = 'UnityProject'
  try {
    const project = readProject(ws)
    if (project?.unity_project) unityProject = project.unity_project
  } catch { /* allow validating a standalone UnityProject folder */ }
  return path.resolve(ws, unityProject, GRID_CONTENT_REL)
}

export function resolveContentSchemaPath(workspace, options = {}) {
  const ws = path.resolve(workspace || process.cwd())
  if (typeof options.schema_path === 'string' && options.schema_path.trim()) {
    const p = options.schema_path.trim()
    return path.isAbsolute(p) ? p : path.resolve(ws, p)
  }
  return path.join(path.dirname(resolveContentPath(ws, options)), 'grid-content.schema.json')
}

export function validateGridContentFile(filePath) {
  let text
  try {
    text = fs.readFileSync(filePath, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') {
      throw new GameHarnessError(`内容文件不存在：${filePath}`, 'CONTENT_FILE_MISSING')
    }
    throw new GameHarnessError(`读取内容文件失败：${error.message}`, 'CONTENT_FILE_READ_FAILED')
  }
  return parseGridContent(text)
}

export function formatContentValidation(result, options = {}) {
  const lines = [`内容校验：${result.valid ? '通过' : '未通过'}`]
  if (options.file) lines.push(`文件：${options.file}`)
  if (options.schema) lines.push(`Schema：${options.schema}`)
  if (result.summary) {
    const s = result.summary
    const board = s.board ? `${s.board.width}x${s.board.height}` : '未知'
    const maxFloor = s.rules?.maxFloor ?? '未知'
    lines.push(`摘要：id=${s.id ?? '未知'} · schemaVersion=${s.schemaVersion ?? '未知'} · 棋盘 ${board} · ${s.floorCount} 层（maxFloor=${maxFloor}）· ${s.enemyCount} 种敌人 · ${s.upgradeCount} 个升级 · 每层最多 ${s.maxSpawnsPerFloor} 个敌人`)
    if (s.enemyIds?.length) lines.push(`敌人：${s.enemyIds.join(', ')}`)
  }
  if (result.errors.length) {
    lines.push(`错误（${result.errors.length}）：`)
    for (const item of result.errors) lines.push(`  - ${item.path}: ${item.message}`)
  } else {
    lines.push('结论：token 级语法（拒绝重复键与小数/指数数字字面量）、字段与跨字段约束全部通过；网格内容规则与 GridContent.Parse 保持一致，运行时由 Resources/grid-content.json 读取，实际加载的 content id 会写入运行时/smoke 日志。')
  }
  return lines.join('\n')
}
/**
 * 第二底板「塔防切片」（template: tower）内容校验器：tower-content.json。
 * 字段/范围/引用校验与模板 C# 的 TowerContent.Parse 保持一致；另提供 pathCells 计算给 Studio/测试复用。
 */
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { GameHarnessError, readProject } from './harness.mjs'

export const TOWER_CONTENT_REL = path.join('Assets', 'Game', 'Resources', 'tower-content.json')
export const TOWER_SCHEMA_REL = path.join('Assets', 'Game', 'Resources', 'tower-content.schema.json')
export const TOWER_SCHEMA_VERSION = 1

export const TOWER_LIMITS = {
  mapWidth: { min: 6, max: 24 },
  mapHeight: { min: 4, max: 16 },
  waypoints: { min: 2, max: 32 },
  startGold: { min: 50, max: 1000 },
  baseHp: { min: 1, max: 50 },
  towers: { min: 3, max: 8 },
  towerCost: { min: 10, max: 500 },
  towerDamage: { min: 1, max: 999 },
  towerRange: { min: 1, max: 12 },
  towerCooldown: { min: 0.1, max: 5 },
  slowFactor: { min: 0.1, max: 1 },
  slowSeconds: { min: 0, max: 5 },
  enemies: { min: 3, max: 8 },
  enemyHp: { min: 1, max: 9999 },
  enemySpeed: { min: 0.2, max: 8 },
  enemyReward: { min: 1, max: 999 },
  leakDamage: { min: 1, max: 5 },
  enemyRadius: { min: 0.1, max: 1.5 },
  waves: { min: 5, max: 20 },
  waveDelay: { min: 0, max: 30 },
  hpScale: { min: 0.1, max: 20 },
  groups: { min: 1, max: 8 },
  groupCount: { min: 1, max: 50 },
  groupInterval: { min: 0.05, max: 10 },
  groupDelay: { min: 0, max: 120 },
}

const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,39}$/
const COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/
const ROOT_KEYS = ['schemaVersion', 'id', 'title', 'map', 'run', 'towers', 'enemies', 'waves']
const MAP_KEYS = ['width', 'height', 'waypoints']
const WAYPOINT_KEYS = ['x', 'y']
const RUN_KEYS = ['startGold', 'baseHp']
const TOWER_KEYS = ['id', 'name', 'cost', 'damage', 'range', 'cooldown', 'slowFactor', 'slowSeconds', 'color']
const ENEMY_KEYS = ['id', 'name', 'hp', 'speed', 'reward', 'leakDamage', 'radius', 'color']
const WAVE_KEYS = ['index', 'delay', 'hpScale', 'groups']
const GROUP_KEYS = ['enemyId', 'count', 'interval', 'delay']

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function has(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key)
}

function typeName(value) {
  if (value === null) return 'null'
  if (Array.isArray(value)) return '数组'
  if (typeof value === 'number' && !Number.isInteger(value)) return '小数'
  if (typeof value === 'object') return '对象'
  if (typeof value === 'string') return '字符串'
  if (typeof value === 'number') return '整数'
  return typeof value
}

function makeCollector(errors) {
  return {
    error(p, message) { errors.push({ path: p, message }) },
    checkObject(value, p, allowedKeys, requiredKeys = allowedKeys) {
      if (!isObject(value)) {
        errors.push({ path: p, message: `必须是对象（当前 ${typeName(value)}）` })
        return false
      }
      for (const key of Object.keys(value)) {
        if (!allowedKeys.includes(key)) errors.push({ path: `${p}.${key}`, message: '未知字段' })
      }
      for (const key of requiredKeys) {
        if (!has(value, key)) errors.push({ path: `${p}.${key}`, message: '缺失必填字段' })
      }
      return true
    },
    checkString(value, p, min, max) {
      if (typeof value !== 'string') {
        errors.push({ path: p, message: `必须是字符串（当前 ${typeName(value)}）` })
        return false
      }
      const trimmed = value.trim()
      if (trimmed.length < min) { errors.push({ path: p, message: '不能为空或过短' }); return false }
      if (value.length > max) { errors.push({ path: p, message: `过长（上限 ${max} 字符）` }); return false }
      return true
    },
    checkId(value, p) {
      if (typeof value !== 'string' || !ID_PATTERN.test(value)) {
        errors.push({ path: p, message: `必须匹配 ^[a-z0-9][a-z0-9-]{0,39}$（当前 ${JSON.stringify(value)}）` })
        return false
      }
      return true
    },
    checkColor(value, p) {
      if (typeof value !== 'string' || !COLOR_PATTERN.test(value)) {
        errors.push({ path: p, message: `必须是 #rrggbb 颜色（当前 ${JSON.stringify(value)}）` })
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
    checkFloat(value, p, range) {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        errors.push({ path: p, message: `必须是数字（当前 ${typeName(value)}）` })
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

/** 固定路径占用的格子：相邻 waypoint 必须水平或垂直相邻，步长逐格展开。 */
export function pathCellsFromMap(map) {
  if (!isObject(map) || !Array.isArray(map.waypoints) || map.waypoints.length < 2) return []
  const cells = []
  const seen = new Set()
  const add = (x, y) => {
    const key = `${x},${y}`
    if (!seen.has(key)) { seen.add(key); cells.push({ x, y }) }
  }
  let prev = null
  for (const wp of map.waypoints) {
    if (!isObject(wp) || !Number.isInteger(wp.x) || !Number.isInteger(wp.y)) return []
    if (!prev) { add(wp.x, wp.y); prev = wp; continue }
    const dx = wp.x - prev.x
    const dy = wp.y - prev.y
    if ((dx !== 0 && dy !== 0) || (dx === 0 && dy === 0)) return []
    const steps = Math.max(Math.abs(dx), Math.abs(dy))
    const sx = Math.sign(dx)
    const sy = Math.sign(dy)
    for (let i = 1; i <= steps; i += 1) add(prev.x + sx * i, prev.y + sy * i)
    prev = wp
  }
  return cells
}

export function summarizeTowerContent(data) {
  if (!isObject(data)) return null
  const towers = Array.isArray(data.towers) ? data.towers : []
  const enemies = Array.isArray(data.enemies) ? data.enemies : []
  const waves = Array.isArray(data.waves) ? data.waves : []
  let totalEnemies = 0
  for (const wave of waves) {
    if (!isObject(wave) || !Array.isArray(wave.groups)) continue
    for (const group of wave.groups) if (isObject(group) && Number.isInteger(group.count)) totalEnemies += group.count
  }
  const cells = pathCellsFromMap(data.map)
  return {
    schemaVersion: data.schemaVersion,
    id: data.id,
    title: data.title,
    map: isObject(data.map) ? { width: data.map.width, height: data.map.height, waypointCount: Array.isArray(data.map.waypoints) ? data.map.waypoints.length : 0, pathCells: cells.length } : null,
    rules: isObject(data.run) ? { startGold: data.run.startGold, baseHp: data.run.baseHp } : null,
    towerCount: towers.length,
    towerNames: towers.filter(isObject).map(item => item.name || item.id).filter(Boolean),
    enemyCount: enemies.length,
    enemyNames: enemies.filter(isObject).map(item => item.name || item.id).filter(Boolean),
    waveCount: waves.length,
    totalEnemies,
    pathCells: cells,
  }
}

export function validateTowerContent(data) {
  const errors = []
  const V = makeCollector(errors)
  if (!V.checkObject(data, '$', ROOT_KEYS, ROOT_KEYS)) return { valid: false, errors, summary: null, data: null }

  if (has(data, 'schemaVersion')) V.checkInt(data.schemaVersion, '$.schemaVersion', { min: TOWER_SCHEMA_VERSION, max: TOWER_SCHEMA_VERSION })
  if (has(data, 'id')) V.checkId(data.id, '$.id')
  if (has(data, 'title')) V.checkString(data.title, '$.title', 1, 60)

  let width = null
  let height = null
  let waypointsValid = false
  if (has(data, 'map') && V.checkObject(data.map, '$.map', MAP_KEYS, MAP_KEYS)) {
    if (has(data.map, 'width') && V.checkInt(data.map.width, '$.map.width', TOWER_LIMITS.mapWidth)) width = data.map.width
    if (has(data.map, 'height') && V.checkInt(data.map.height, '$.map.height', TOWER_LIMITS.mapHeight)) height = data.map.height
    if (has(data.map, 'waypoints') && V.checkArray(data.map.waypoints, '$.map.waypoints', TOWER_LIMITS.waypoints)) {
      let ok = true
      let prev = null
      data.map.waypoints.forEach((wp, index) => {
        const p = `$.map.waypoints[${index}]`
        if (!V.checkObject(wp, p, WAYPOINT_KEYS, WAYPOINT_KEYS)) { ok = false; return }
        const xOk = has(wp, 'x') && V.checkInt(wp.x, `${p}.x`, { min: 0, max: 99 })
        const yOk = has(wp, 'y') && V.checkInt(wp.y, `${p}.y`, { min: 0, max: 99 })
        if (!xOk || !yOk) { ok = false; return }
        if (width !== null && (wp.x < 0 || wp.x >= width)) { V.error(`${p}.x`, `必须在 0..${width - 1} 内（当前 ${wp.x}）`); ok = false }
        if (height !== null && (wp.y < 0 || wp.y >= height)) { V.error(`${p}.y`, `必须在 0..${height - 1} 内（当前 ${wp.y}）`); ok = false }
        if (prev) {
          const dx = wp.x - prev.x
          const dy = wp.y - prev.y
          if ((dx === 0 && dy === 0) || (dx !== 0 && dy !== 0)) {
            V.error(p, '相邻 waypoint 必须水平或垂直且不能重合（路径格子不能斜走）')
            ok = false
          }
        }
        prev = wp
      })
      waypointsValid = ok
    }
  }
  if (waypointsValid && width !== null && height !== null) {
    const seen = new Set()
    for (const cell of pathCellsFromMap(data.map)) {
      const key = `${cell.x},${cell.y}`
      if (seen.has(key)) continue
      seen.add(key)
    }
  }

  if (has(data, 'run') && V.checkObject(data.run, '$.run', RUN_KEYS, RUN_KEYS)) {
    if (has(data.run, 'startGold')) V.checkInt(data.run.startGold, '$.run.startGold', TOWER_LIMITS.startGold)
    if (has(data.run, 'baseHp')) V.checkInt(data.run.baseHp, '$.run.baseHp', TOWER_LIMITS.baseHp)
  }

  const towerIds = new Set()
  if (has(data, 'towers') && V.checkArray(data.towers, '$.towers', TOWER_LIMITS.towers)) {
    data.towers.forEach((tower, index) => {
      const p = `$.towers[${index}]`
      if (!V.checkObject(tower, p, TOWER_KEYS, TOWER_KEYS)) return
      if (has(tower, 'id') && V.checkId(tower.id, `${p}.id`)) {
        if (towerIds.has(tower.id)) V.error(`${p}.id`, `重复的塔 id：${tower.id}`)
        else towerIds.add(tower.id)
      }
      if (has(tower, 'name')) V.checkString(tower.name, `${p}.name`, 1, 24)
      if (has(tower, 'cost')) V.checkInt(tower.cost, `${p}.cost`, TOWER_LIMITS.towerCost)
      if (has(tower, 'damage')) V.checkInt(tower.damage, `${p}.damage`, TOWER_LIMITS.towerDamage)
      if (has(tower, 'range')) V.checkFloat(tower.range, `${p}.range`, TOWER_LIMITS.towerRange)
      if (has(tower, 'cooldown')) V.checkFloat(tower.cooldown, `${p}.cooldown`, TOWER_LIMITS.towerCooldown)
      if (has(tower, 'slowFactor')) V.checkFloat(tower.slowFactor, `${p}.slowFactor`, TOWER_LIMITS.slowFactor)
      if (has(tower, 'slowSeconds')) V.checkFloat(tower.slowSeconds, `${p}.slowSeconds`, TOWER_LIMITS.slowSeconds)
      if (has(tower, 'color')) V.checkColor(tower.color, `${p}.color`)
    })
  }

  const enemyIds = new Set()
  if (has(data, 'enemies') && V.checkArray(data.enemies, '$.enemies', TOWER_LIMITS.enemies)) {
    data.enemies.forEach((enemy, index) => {
      const p = `$.enemies[${index}]`
      if (!V.checkObject(enemy, p, ENEMY_KEYS, ENEMY_KEYS)) return
      if (has(enemy, 'id') && V.checkId(enemy.id, `${p}.id`)) {
        if (enemyIds.has(enemy.id)) V.error(`${p}.id`, `重复的敌人 id：${enemy.id}`)
        else enemyIds.add(enemy.id)
      }
      if (has(enemy, 'name')) V.checkString(enemy.name, `${p}.name`, 1, 24)
      if (has(enemy, 'hp')) V.checkInt(enemy.hp, `${p}.hp`, TOWER_LIMITS.enemyHp)
      if (has(enemy, 'speed')) V.checkFloat(enemy.speed, `${p}.speed`, TOWER_LIMITS.enemySpeed)
      if (has(enemy, 'reward')) V.checkInt(enemy.reward, `${p}.reward`, TOWER_LIMITS.enemyReward)
      if (has(enemy, 'leakDamage')) V.checkInt(enemy.leakDamage, `${p}.leakDamage`, TOWER_LIMITS.leakDamage)
      if (has(enemy, 'radius')) V.checkFloat(enemy.radius, `${p}.radius`, TOWER_LIMITS.enemyRadius)
      if (has(enemy, 'color')) V.checkColor(enemy.color, `${p}.color`)
    })
  }

  if (has(data, 'waves') && V.checkArray(data.waves, '$.waves', TOWER_LIMITS.waves)) {
    let prevIndex = 0
    data.waves.forEach((wave, index) => {
      const p = `$.waves[${index}]`
      if (!V.checkObject(wave, p, WAVE_KEYS, WAVE_KEYS)) return
      if (has(wave, 'index')) {
        if (V.checkInt(wave.index, `${p}.index`, { min: 1, max: 20 })) {
          if (wave.index !== prevIndex + 1) V.error(`${p}.index`, `波次序号必须从 1 开始连续递增（期望 ${prevIndex + 1}，当前 ${wave.index}）`)
          prevIndex = wave.index
        }
      }
      if (has(wave, 'delay')) V.checkFloat(wave.delay, `${p}.delay`, TOWER_LIMITS.waveDelay)
      if (has(wave, 'hpScale')) V.checkFloat(wave.hpScale, `${p}.hpScale`, TOWER_LIMITS.hpScale)
      if (has(wave, 'groups') && V.checkArray(wave.groups, `${p}.groups`, TOWER_LIMITS.groups)) {
        wave.groups.forEach((group, gi) => {
          const gp = `${p}.groups[${gi}]`
          if (!V.checkObject(group, gp, GROUP_KEYS, GROUP_KEYS)) return
          if (has(group, 'enemyId') && typeof group.enemyId === 'string' && enemyIds.size && !enemyIds.has(group.enemyId)) {
            V.error(`${gp}.enemyId`, `引用了未定义的敌人：${group.enemyId}`)
          } else if (has(group, 'enemyId') && typeof group.enemyId !== 'string') {
            V.error(`${gp}.enemyId`, '必须是字符串')
          }
          if (has(group, 'count')) V.checkInt(group.count, `${gp}.count`, TOWER_LIMITS.groupCount)
          if (has(group, 'interval')) V.checkFloat(group.interval, `${gp}.interval`, TOWER_LIMITS.groupInterval)
          if (has(group, 'delay')) V.checkFloat(group.delay, `${gp}.delay`, TOWER_LIMITS.groupDelay)
        })
      }
    })
  }

  return { valid: errors.length === 0, errors, summary: errors.length === 0 ? summarizeTowerContent(data) : null, data: errors.length === 0 ? data : null }
}

export function parseTowerContent(text) {
  let data
  try {
    data = JSON.parse(text)
  } catch (error) {
    return { valid: false, errors: [{ path: '$', message: `JSON 解析失败：${error.message}` }], summary: null, data: null }
  }
  return validateTowerContent(data)
}

/** 把塔防内容写回文件的标准格式：2 空格缩进 + 结尾换行。 */
export function stringifyTowerContent(data) {
  return JSON.stringify(data, null, 2) + '\n'
}

export function resolveTowerContentPath(workspace, options = {}) {
  const ws = path.resolve(workspace || process.cwd())
  if (typeof options.path === 'string' && options.path.trim()) {
    const p = options.path.trim()
    return path.isAbsolute(p) ? p : path.resolve(ws, p)
  }
  let unityProject = 'UnityProject'
  try {
    const project = readProject(ws)
    if (project?.unity_project) unityProject = project.unity_project
  } catch { /* 允许直接指向 UnityProject 目录 */ }
  return path.resolve(ws, unityProject, TOWER_CONTENT_REL)
}

export function resolveTowerContentSchemaPath(workspace, options = {}) {
  const ws = path.resolve(workspace || process.cwd())
  if (typeof options.schema_path === 'string' && options.schema_path.trim()) {
    const p = options.schema_path.trim()
    return path.isAbsolute(p) ? p : path.resolve(ws, p)
  }
  return path.join(path.dirname(resolveTowerContentPath(ws, options)), 'tower-content.schema.json')
}

export function validateTowerContentFile(filePath) {
  let text
  try {
    text = fs.readFileSync(filePath, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') throw new GameHarnessError(`内容文件不存在：${filePath}`, 'CONTENT_FILE_MISSING')
    throw new GameHarnessError(`读取内容文件失败：${error.message}`, 'CONTENT_FILE_READ_FAILED')
  }
  return parseTowerContent(text)
}

export function formatTowerContentValidation(result, options = {}) {
  const lines = [`内容校验：${result.valid ? '通过' : '未通过'}`]
  if (options.file) lines.push(`文件：${options.file}`)
  if (options.schema) lines.push(`Schema：${options.schema}`)
  if (result.summary) {
    const s = result.summary
    const map = s.map ? `${s.map.width}x${s.map.height} · ${s.map.waypointCount} 个路径点 · ${s.map.pathCells} 个路径格` : '未知'
    lines.push(`摘要：id=${s.id ?? '未知'} · schemaVersion=${s.schemaVersion ?? '未知'} · 地图 ${map} · ${s.towerCount} 种塔 · ${s.enemyCount} 种敌人 · ${s.waveCount} 波 · 共 ${s.totalEnemies} 个敌人`)
    if (s.towerNames?.length) lines.push(`塔：${s.towerNames.join(', ')}`)
    if (s.enemyNames?.length) lines.push(`敌人：${s.enemyNames.join(', ')}`)
  }
  if (result.errors.length) {
    lines.push(`错误（${result.errors.length}）：`)
    for (const err of result.errors.slice(0, 20)) lines.push(`  - ${err.path}: ${err.message}`)
    if (result.errors.length > 20) lines.push(`  ...还有 ${result.errors.length - 20} 条`)
  }
  return lines.join('\n')
}

export function towerContentSha256(filePath) {
  return createHash('sha256').update(fs.readFileSync(filePath)).digest('hex')
}
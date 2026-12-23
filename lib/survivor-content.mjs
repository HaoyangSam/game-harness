/**
 * 割草幸存者（新旗舰）内容 survivor-content.json：
 *   - Node 侧校验器：字段、范围、跨字段引用与模板里 C# 的 SurvivorContent.Parse 一一对应；
 *   - 人话「旋钮表」：玩家说法（中文字段名）→ 数据字段 → 范围 → 默认值，供 AI 与 studio 共用；
 *   - 回写格式化：保持模板原有「一行一条」的 JSON 风格，改一处只动一行。
 */
import fs from 'node:fs'
import path from 'node:path'
import { GameHarnessError, readProject } from './harness.mjs'

export const SURVIVOR_CONTENT_REL = path.join('Assets', 'Game', 'Resources', 'survivor-content.json')
export const SURVIVOR_SCHEMA_REL = path.join('Assets', 'Game', 'Resources', 'survivor-content.schema.json')
export const SURVIVOR_SCHEMA_VERSION = 1
export const SURVIVOR_UPGRADE_KINDS = ['damage_pct', 'cooldown_pct', 'max_hp', 'heal', 'speed_pct', 'pickup_pct', 'weapon', 'weapon_count']

export const SURVIVOR_LIMITS = {
  arena: { min: 8, max: 60 },
  playerMaxHp: { min: 10, max: 9999 },
  playerMoveSpeed: { min: 0.5, max: 20 },
  playerPickupRadius: { min: 0.5, max: 12 },
  playerRadius: { min: 0.1, max: 2 },
  durationSeconds: { min: 30, max: 1800 },
  maxEnemies: { min: 10, max: 400 },
  weapons: { min: 1, max: 8 },
  weaponDamage: { min: 1, max: 999 },
  weaponCooldown: { min: 0.05, max: 10 },
  weaponRange: { min: 0.5, max: 30 },
  weaponProjectileSpeed: { min: 2, max: 40 },
  weaponPierce: { min: 0, max: 10 },
  weaponCount: { min: 1, max: 12 },
  weaponSpreadDegrees: { min: 0, max: 180 },
  weaponAoeRadius: { min: 0, max: 6 },
  weaponProjectileRadius: { min: 0.05, max: 1 },
  enemies: { min: 1, max: 12 },
  enemyHp: { min: 1, max: 9999 },
  enemySpeed: { min: 0.1, max: 12 },
  enemyDamage: { min: 0, max: 999 },
  enemyRadius: { min: 0.1, max: 3 },
  enemyXp: { min: 1, max: 999 },
  waves: { min: 1, max: 32 },
  waveSpawnInterval: { min: 0.05, max: 120 },
  waveCount: { min: 1, max: 20 },
  waveHpScale: { min: 0.1, max: 20 },
  upgrades: { min: 3, max: 32 },
  upgradeValue: {
    damage_pct: { min: 0.05, max: 5 },
    cooldown_pct: { min: 0.05, max: 0.9 },
    max_hp: { min: 1, max: 500 },
    heal: { min: 1, max: 999 },
    speed_pct: { min: 0.02, max: 2 },
    pickup_pct: { min: 0.05, max: 5 },
    weapon_count: { min: 1, max: 5 },
  },
}

const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,39}$/
const COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/
const ROOT_KEYS = ['schemaVersion', 'id', 'title', 'arena', 'player', 'run', 'weapons', 'enemies', 'waves', 'upgrades']
/** 可选根字段：开始/结算菜单文案（ui）与受击反馈/音效（fx）；不写就用模板默认。 */
export const SURVIVOR_ROOT_OPTIONAL_KEYS = ['ui', 'fx']
export const SURVIVOR_UI_KEYS = ['title', 'startHint', 'tips', 'winTitle', 'winHint', 'loseTitle', 'loseHint', 'restartLabel']
export const SURVIVOR_FX_KEYS = ['hitFlash', 'shake', 'sound', 'volume']
export const SURVIVOR_UI_LIMITS = {
  title: 24, startHint: 60, tip: 60, tipsMax: 6, winTitle: 24, winHint: 60, loseTitle: 24, loseHint: 60, restartLabel: 12,
}
const ROOT_ALL_KEYS = [...ROOT_KEYS, ...SURVIVOR_ROOT_OPTIONAL_KEYS]
const ARENA_KEYS = ['width', 'height']
const PLAYER_KEYS = ['maxHp', 'moveSpeed', 'pickupRadius', 'radius']
const RUN_KEYS = ['durationSeconds', 'startWeaponId', 'maxEnemies']
const WEAPON_KEYS = ['id', 'name', 'damage', 'cooldown', 'range', 'projectileSpeed', 'pierce', 'count', 'spreadDegrees', 'aoeRadius', 'projectileRadius', 'color']
const ENEMY_KEYS = ['id', 'name', 'hp', 'speed', 'damage', 'radius', 'xp', 'color']
const WAVE_KEYS = ['startSecond', 'endSecond', 'spawnInterval', 'enemyId', 'count', 'hpScale']
const UPGRADE_KEYS = ['id', 'name', 'description', 'kind', 'value', 'weaponId']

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
  const num = (v) => typeof v === 'number' && Number.isFinite(v)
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
    checkText(value, p, min, max) {
      if (typeof value !== 'string') {
        errors.push({ path: p, message: `必须是字符串（当前 ${typeName(value)}）` })
        return false
      }
      if (!value.trim()) {
        errors.push({ path: p, message: '不能为空或纯空白' })
        return false
      }
      if (value.length > max) {
        errors.push({ path: p, message: `过长（上限 ${max} 字符，当前 ${value.length}）` })
        return false
      }
      if (min > 1 && value.trim().length < min) {
        errors.push({ path: p, message: `长度不能少于 ${min}（当前 ${value.trim().length}）` })
        return false
      }
      return true
    },
    checkOptionalText(value, p, max) {
      if (value === null || value === undefined) return true
      if (typeof value !== 'string') {
        errors.push({ path: p, message: `必须是字符串（当前 ${typeName(value)}）` })
        return false
      }
      if (value.length > max) {
        errors.push({ path: p, message: `过长（上限 ${max} 字符，当前 ${value.length}）` })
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
    checkColor(value, p) {
      if (!this.checkOptionalText(value, p, 9)) return false
      if (typeof value !== 'string' || !COLOR_PATTERN.test(value)) {
        errors.push({ path: p, message: '必须是 #rrggbb 颜色（当前 ' + JSON.stringify(value) + '）' })
        return false
      }
      return true
    },
    checkNumber(value, p) {
      if (!num(value)) {
        errors.push({ path: p, message: `必须是数字（当前 ${typeName(value)}）` })
        return false
      }
      return true
    },
    checkFloat(value, p, range) {
      if (!this.checkNumber(value, p)) return false
      const v = value
      if (v < range.min || v > range.max) {
        errors.push({ path: p, message: `必须在 ${range.min}..${range.max} 之间（当前 ${v}）` })
        return false
      }
      return true
    },
    checkInt(value, p, range) {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        errors.push({ path: p, message: `必须是整数（当前 ${typeName(value)}）` })
        return false
      }
      if (!Number.isInteger(value)) {
        errors.push({ path: p, message: `必须是整数（当前 ${value}）` })
        return false
      }
      if (range && (value < range.min || value > range.max)) {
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

export function summarizeSurvivorContent(data) {
  if (!isObject(data)) return null
  const weapons = Array.isArray(data.weapons) ? data.weapons : []
  const enemies = Array.isArray(data.enemies) ? data.enemies : []
  const waves = Array.isArray(data.waves) ? data.waves : []
  const upgrades = Array.isArray(data.upgrades) ? data.upgrades : []
  return {
    schemaVersion: data.schemaVersion,
    id: data.id,
    title: data.title,
    arena: isObject(data.arena) ? { width: data.arena.width, height: data.arena.height } : null,
    player: isObject(data.player)
      ? { maxHp: data.player.maxHp, moveSpeed: data.player.moveSpeed, pickupRadius: data.player.pickupRadius, radius: data.player.radius }
      : null,
    rules: isObject(data.run)
      ? { durationSeconds: data.run.durationSeconds, maxEnemies: data.run.maxEnemies, startWeaponId: data.run.startWeaponId }
      : null,
    weaponCount: weapons.length,
    weaponIds: weapons.filter(isObject).map(item => item.id).filter(Boolean),
    enemyCount: enemies.length,
    enemyIds: enemies.filter(isObject).map(item => item.id).filter(Boolean),
    enemyNames: enemies.filter(isObject).map(item => `${item.id}=${item.name}`),
    waveCount: waves.length,
    upgradeCount: upgrades.length,
    upgradeKinds: upgrades.filter(isObject).map(item => item.kind).filter(Boolean),
    hasUi: isObject(data.ui),
    hasFx: isObject(data.fx),
  }
}

export function validateSurvivorContent(data) {
  const errors = []
  const V = makeCollector(errors)
  if (!V.checkObject(data, '$', ROOT_ALL_KEYS, ROOT_KEYS)) {
    return { valid: false, errors, summary: null }
  }

  if (has(data, 'schemaVersion')) {
    if (V.checkInt(data.schemaVersion, '$.schemaVersion', { min: SURVIVOR_SCHEMA_VERSION, max: SURVIVOR_SCHEMA_VERSION })) {
      // 只支持 1；checkInt 已对类型与范围报错
    }
  }
  if (has(data, 'id')) V.checkId(data.id, '$.id')
  if (has(data, 'title')) V.checkText(data.title, '$.title', 1, 60)

  if (has(data, 'arena') && V.checkObject(data.arena, '$.arena', ARENA_KEYS)) {
    if (has(data.arena, 'width')) V.checkFloat(data.arena.width, '$.arena.width', SURVIVOR_LIMITS.arena)
    if (has(data.arena, 'height')) V.checkFloat(data.arena.height, '$.arena.height', SURVIVOR_LIMITS.arena)
  }

  if (has(data, 'player') && V.checkObject(data.player, '$.player', PLAYER_KEYS)) {
    if (has(data.player, 'maxHp')) V.checkFloat(data.player.maxHp, '$.player.maxHp', SURVIVOR_LIMITS.playerMaxHp)
    if (has(data.player, 'moveSpeed')) V.checkFloat(data.player.moveSpeed, '$.player.moveSpeed', SURVIVOR_LIMITS.playerMoveSpeed)
    if (has(data.player, 'pickupRadius')) V.checkFloat(data.player.pickupRadius, '$.player.pickupRadius', SURVIVOR_LIMITS.playerPickupRadius)
    if (has(data.player, 'radius')) V.checkFloat(data.player.radius, '$.player.radius', SURVIVOR_LIMITS.playerRadius)
  }

  let durationSeconds = null
  let startWeaponId = null
  if (has(data, 'run') && V.checkObject(data.run, '$.run', RUN_KEYS)) {
    if (has(data.run, 'durationSeconds') && V.checkInt(data.run.durationSeconds, '$.run.durationSeconds', SURVIVOR_LIMITS.durationSeconds)) {
      durationSeconds = data.run.durationSeconds
    }
    if (has(data.run, 'maxEnemies')) V.checkInt(data.run.maxEnemies, '$.run.maxEnemies', SURVIVOR_LIMITS.maxEnemies)
    if (has(data.run, 'startWeaponId')) {
      if (V.checkText(data.run.startWeaponId, '$.run.startWeaponId', 1, 40)) startWeaponId = data.run.startWeaponId
    }
  }

  const weaponIds = new Set()
  if (has(data, 'weapons') && V.checkArray(data.weapons, '$.weapons', SURVIVOR_LIMITS.weapons)) {
    data.weapons.forEach((weapon, index) => {
      const p = `$.weapons[${index}]`
      if (!V.checkObject(weapon, p, WEAPON_KEYS)) return
      if (has(weapon, 'id') && V.checkId(weapon.id, `${p}.id`)) {
        if (weaponIds.has(weapon.id)) V.error(`${p}.id`, `重复的武器 id：${weapon.id}`)
        else weaponIds.add(weapon.id)
      }
      if (has(weapon, 'name')) V.checkText(weapon.name, `${p}.name`, 1, 24)
      if (has(weapon, 'damage')) V.checkFloat(weapon.damage, `${p}.damage`, SURVIVOR_LIMITS.weaponDamage)
      if (has(weapon, 'cooldown')) V.checkFloat(weapon.cooldown, `${p}.cooldown`, SURVIVOR_LIMITS.weaponCooldown)
      if (has(weapon, 'range')) V.checkFloat(weapon.range, `${p}.range`, SURVIVOR_LIMITS.weaponRange)
      if (has(weapon, 'projectileSpeed')) V.checkFloat(weapon.projectileSpeed, `${p}.projectileSpeed`, SURVIVOR_LIMITS.weaponProjectileSpeed)
      if (has(weapon, 'pierce')) V.checkInt(weapon.pierce, `${p}.pierce`, SURVIVOR_LIMITS.weaponPierce)
      if (has(weapon, 'count')) V.checkInt(weapon.count, `${p}.count`, SURVIVOR_LIMITS.weaponCount)
      if (has(weapon, 'spreadDegrees')) V.checkFloat(weapon.spreadDegrees, `${p}.spreadDegrees`, SURVIVOR_LIMITS.weaponSpreadDegrees)
      if (has(weapon, 'aoeRadius')) V.checkFloat(weapon.aoeRadius, `${p}.aoeRadius`, SURVIVOR_LIMITS.weaponAoeRadius)
      if (has(weapon, 'projectileRadius')) V.checkFloat(weapon.projectileRadius, `${p}.projectileRadius`, SURVIVOR_LIMITS.weaponProjectileRadius)
      if (has(weapon, 'color')) V.checkColor(weapon.color, `${p}.color`)
    })
  }

  const enemyIds = new Set()
  if (has(data, 'enemies') && V.checkArray(data.enemies, '$.enemies', SURVIVOR_LIMITS.enemies)) {
    data.enemies.forEach((enemy, index) => {
      const p = `$.enemies[${index}]`
      if (!V.checkObject(enemy, p, ENEMY_KEYS)) return
      if (has(enemy, 'id') && V.checkId(enemy.id, `${p}.id`)) {
        if (enemyIds.has(enemy.id)) V.error(`${p}.id`, `重复的敌人 id：${enemy.id}`)
        else enemyIds.add(enemy.id)
      }
      if (has(enemy, 'name')) V.checkText(enemy.name, `${p}.name`, 1, 24)
      if (has(enemy, 'hp')) V.checkFloat(enemy.hp, `${p}.hp`, SURVIVOR_LIMITS.enemyHp)
      if (has(enemy, 'speed')) V.checkFloat(enemy.speed, `${p}.speed`, SURVIVOR_LIMITS.enemySpeed)
      if (has(enemy, 'damage')) V.checkFloat(enemy.damage, `${p}.damage`, SURVIVOR_LIMITS.enemyDamage)
      if (has(enemy, 'radius')) V.checkFloat(enemy.radius, `${p}.radius`, SURVIVOR_LIMITS.enemyRadius)
      if (has(enemy, 'xp')) V.checkInt(enemy.xp, `${p}.xp`, SURVIVOR_LIMITS.enemyXp)
      if (has(enemy, 'color')) V.checkColor(enemy.color, `${p}.color`)
    })
  }

  if (has(data, 'waves') && V.checkArray(data.waves, '$.waves', SURVIVOR_LIMITS.waves)) {
    const upper = durationSeconds !== null ? durationSeconds : SURVIVOR_LIMITS.durationSeconds.max
    let hasOpeningWave = false
    data.waves.forEach((wave, index) => {
      const p = `$.waves[${index}]`
      if (!V.checkObject(wave, p, WAVE_KEYS)) return
      let start = null
      let end = null
      if (has(wave, 'startSecond') && V.checkFloat(wave.startSecond, `${p}.startSecond`, { min: 0, max: upper })) {
        start = wave.startSecond
        if (start <= 0) hasOpeningWave = true
      }
      if (has(wave, 'endSecond') && V.checkFloat(wave.endSecond, `${p}.endSecond`, { min: 0, max: upper })) {
        end = wave.endSecond
      }
      if (start !== null && end !== null && end <= start) {
        V.error(`${p}.endSecond`, `必须大于 startSecond（当前 ${start} -> ${end}）`)
      }
      if (has(wave, 'spawnInterval')) V.checkFloat(wave.spawnInterval, `${p}.spawnInterval`, SURVIVOR_LIMITS.waveSpawnInterval)
      if (has(wave, 'enemyId')) {
        if (V.checkText(wave.enemyId, `${p}.enemyId`, 1, 40)) {
          if (!enemyIds.has(wave.enemyId)) V.error(`${p}.enemyId`, `引用了未定义的敌人：${wave.enemyId}`)
        }
      }
      if (has(wave, 'count')) V.checkInt(wave.count, `${p}.count`, SURVIVOR_LIMITS.waveCount)
      if (has(wave, 'hpScale')) V.checkFloat(wave.hpScale, `${p}.hpScale`, SURVIVOR_LIMITS.waveHpScale)
    })
    if (!hasOpeningWave) V.error('$.waves', '至少要有一波从第 0 秒开始（startSecond = 0）')
  }

  const upgradeIds = new Set()
  if (has(data, 'upgrades') && V.checkArray(data.upgrades, '$.upgrades', SURVIVOR_LIMITS.upgrades)) {
    data.upgrades.forEach((upgrade, index) => {
      const p = `$.upgrades[${index}]`
      if (!V.checkObject(upgrade, p, UPGRADE_KEYS)) return
      if (has(upgrade, 'id') && V.checkId(upgrade.id, `${p}.id`)) {
        if (upgradeIds.has(upgrade.id)) V.error(`${p}.id`, `重复的升级 id：${upgrade.id}`)
        else upgradeIds.add(upgrade.id)
      }
      if (has(upgrade, 'name')) V.checkText(upgrade.name, `${p}.name`, 1, 24)
      if (has(upgrade, 'description')) V.checkText(upgrade.description, `${p}.description`, 1, 60)
      if (has(upgrade, 'kind')) {
        const kindOk = V.checkText(upgrade.kind, `${p}.kind`, 1, 40)
        if (kindOk && !SURVIVOR_UPGRADE_KINDS.includes(upgrade.kind)) {
          V.error(`${p}.kind`, `不支持：${upgrade.kind}（可选 ${SURVIVOR_UPGRADE_KINDS.join(' / ')}）`)
          return
        }
      }
      const weaponIdOk = has(upgrade, 'weaponId') ? V.checkOptionalText(upgrade.weaponId, `${p}.weaponId`, 40) : false
      const weaponId = typeof upgrade.weaponId === 'string' ? upgrade.weaponId : ''
      if (weaponIdOk && weaponId.length > 0 && !weaponIds.has(weaponId)) {
        V.error(`${p}.weaponId`, `引用了未定义的武器：${weaponId}`)
      }
      if (!has(upgrade, 'value') || !V.checkNumber(upgrade.value, `${p}.value`)) return
      const value = upgrade.value
      const kind = upgrade.kind
      if (!SURVIVOR_UPGRADE_KINDS.includes(kind)) return
      if (kind === 'weapon') {
        if (Math.abs(value) > 0.0001) V.error(`${p}.value`, `对 weapon 必须是 0（当前 ${value}）`)
        if (!weaponId) V.error(`${p}.weaponId`, '对 weapon 升级不能为空')
        else if (!weaponIds.has(weaponId)) V.error(`${p}.weaponId`, `引用了未定义的武器：${weaponId}`)
        return
      }
      if (kind === 'weapon_count') {
        if (value < 1 || value > 5 || Math.abs(value - Math.round(value)) > 0.0001) {
          V.error(`${p}.value`, `对 weapon_count 必须是 1..5 的整数（当前 ${value}）`)
        }
        if (!weaponId) V.error(`${p}.weaponId`, '对 weapon_count 升级不能为空')
        else if (!weaponIds.has(weaponId)) V.error(`${p}.weaponId`, `引用了未定义的武器：${weaponId}`)
        return
      }
      if (kind in SURVIVOR_LIMITS.upgradeValue) {
        V.checkFloat(value, `${p}.value`, SURVIVOR_LIMITS.upgradeValue[kind])
        // 其它 kind 的 weaponId 允许为空；非空时上面已经检查过引用
      }
    })
  }

  if (has(data, 'ui') && V.checkObject(data.ui, '$.ui', SURVIVOR_UI_KEYS, [])) {
    const limits = SURVIVOR_UI_LIMITS
    for (const key of ['title', 'startHint', 'winTitle', 'winHint', 'loseTitle', 'loseHint', 'restartLabel']) {
      if (has(data.ui, key)) V.checkText(data.ui[key], `$.ui.${key}`, 1, limits[key])
    }
    if (has(data.ui, 'tips')) {
      if (Array.isArray(data.ui.tips)) {
        if (data.ui.tips.length > limits.tipsMax) V.error('$.ui.tips', `元素数量必须在 0..${limits.tipsMax} 之间（当前 ${data.ui.tips.length}）`)
        data.ui.tips.forEach((tip, index) => V.checkText(tip, `$.ui.tips[${index}]`, 1, limits.tip))
      } else {
        V.error('$.ui.tips', `必须是数组（当前 ${typeName(data.ui.tips)}）`)
      }
    }
  }

  if (has(data, 'fx') && V.checkObject(data.fx, '$.fx', SURVIVOR_FX_KEYS, [])) {
    for (const key of ['hitFlash', 'shake', 'volume']) {
      if (has(data.fx, key)) V.checkFloat(data.fx[key], `$.fx.${key}`, { min: 0, max: 1 })
    }
    if (has(data.fx, 'sound') && typeof data.fx.sound !== 'boolean') {
      V.error('$.fx.sound', `必须是 true 或 false（当前 ${typeName(data.fx.sound)}）`)
    }
  }

  if (startWeaponId !== null && !weaponIds.has(startWeaponId)) {
    V.error('$.run.startWeaponId', `引用了未定义的武器：${startWeaponId}`)
  }

  return { valid: errors.length === 0, errors, summary: summarizeSurvivorContent(data) }
}

/** 扫出重复键（JSON.parse 会静默保留最后一个，这里按 C# MiniJson 的严格口径拒绝）。 */
function scanDuplicateKeys(text) {
  const source = String(text)
  const errors = []
  let pos = 0
  const len = source.length
  const skipWs = () => { while (pos < len && /[\s]/.test(source[pos])) pos += 1 }
  const syntax = (message) => { throw new SyntaxError(message) }
  const parseString = () => {
    const start = pos
    if (source[pos] !== '"') syntax('期望字符串')
    pos += 1
    while (pos < len) {
      const ch = source[pos++]
      if (ch === '"') return JSON.parse(source.slice(start, pos))
      if (ch === '\\') { if (pos >= len) syntax('转义不完整'); pos += source[pos] === 'u' ? 5 : 1 }
    }
    return syntax('字符串没有闭合')
  }
  const parseValue = (p) => {
    skipWs()
    if (pos >= len) syntax('期望一个值，但已到结尾')
    const ch = source[pos]
    if (ch === '{') return parseObject(p)
    if (ch === '[') return parseArray(p)
    if (ch === '"') { parseString(); return }
    while (pos < len && !/[\s,\]}]/.test(source[pos])) pos += 1
  }
  const parseObject = (p) => {
    pos += 1
    skipWs()
    if (source[pos] === '}') { pos += 1; return }
    const seen = new Set()
    while (true) {
      skipWs()
      const key = parseString()
      if (seen.has(key)) errors.push({ path: `${p}.${key}`, message: `对象字段 "${key}" 重复` })
      seen.add(key)
      skipWs()
      if (source[pos] !== ':') syntax(`字段 "${key}" 后缺少 ':'`)
      pos += 1
      parseValue(`${p}.${key}`)
      skipWs()
      if (source[pos] === '}') { pos += 1; return }
      if (source[pos] !== ',') syntax('对象缺少 \',\' 或 \'}\'')
      pos += 1
    }
  }
  const parseArray = (p) => {
    pos += 1
    skipWs()
    const list = []
    if (source[pos] === ']') { pos += 1; return }
    while (true) {
      list.push(parseValue(`${p}[${list.length}]`))
      skipWs()
      if (source[pos] === ']') { pos += 1; return }
      if (source[pos] !== ',') syntax('数组缺少 \',\' 或 \']\'')
      pos += 1
    }
  }
  parseValue('$')
  return errors
}

export function parseSurvivorContent(text) {
  let data
  try {
    data = JSON.parse(text)
  } catch (error) {
    return { valid: false, errors: [{ path: '$', message: `JSON 语法错误：${error.message}` }], summary: null, data: null }
  }
  let dupErrors = []
  try {
    dupErrors = scanDuplicateKeys(text)
  } catch { /* JSON.parse 已经确认语法合法，扫描器出错就跳过 */ }
  if (dupErrors.length > 0) {
    return { valid: false, errors: dupErrors, summary: null, data: null }
  }
  return { ...validateSurvivorContent(data), data }
}

export function resolveSurvivorContentPath(workspace, options = {}) {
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
  return path.resolve(ws, unityProject, SURVIVOR_CONTENT_REL)
}

export function resolveSurvivorContentSchemaPath(workspace, options = {}) {
  const ws = path.resolve(workspace || process.cwd())
  if (typeof options.schema_path === 'string' && options.schema_path.trim()) {
    const p = options.schema_path.trim()
    return path.isAbsolute(p) ? p : path.resolve(ws, p)
  }
  return path.join(path.dirname(resolveSurvivorContentPath(ws, options)), 'survivor-content.schema.json')
}

export function validateSurvivorContentFile(filePath) {
  let text
  try {
    text = fs.readFileSync(filePath, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') throw new GameHarnessError(`内容文件不存在：${filePath}`, 'CONTENT_FILE_MISSING')
    throw new GameHarnessError(`读取内容文件失败：${error.message}`, 'CONTENT_FILE_READ_FAILED')
  }
  return parseSurvivorContent(text)
}

export function formatSurvivorContentValidation(result, options = {}) {
  const lines = [`内容校验：${result.valid ? '通过' : '未通过'}`]
  if (options.file) lines.push(`文件：${options.file}`)
  if (options.schema) lines.push(`Schema：${options.schema}`)
  if (result.summary) {
    const s = result.summary
    const arena = s.arena ? `${s.arena.width}x${s.arena.height}` : '未知'
    const duration = s.rules?.durationSeconds ?? '未知'
    const extras = [s.hasUi ? '菜单文案(ui)' : '', s.hasFx ? '反馈音效(fx)' : ''].filter(Boolean)
    lines.push(`摘要：id=${s.id ?? '未知'} · schemaVersion=${s.schemaVersion ?? '未知'} · 场地 ${arena} · ${s.weaponCount} 种武器 · ${s.enemyCount} 种敌人 · ${s.waveCount} 波 · ${s.upgradeCount} 个升级 · 每局 ${duration} 秒${extras.length ? ' · 含 ' + extras.join(' / ') : ''}`)
    if (s.enemyNames?.length) lines.push(`敌人：${s.enemyNames.join(', ')}`)
  }
  if (result.errors.length) {
    lines.push(`错误（${result.errors.length}）：`)
    for (const item of result.errors) lines.push(`  - ${item.path}: ${item.message}`)
  } else {
    lines.push('结论：字段、范围、引用与重复键校验全部通过；规则与模板里 SurvivorContent.Parse 一致，运行时从 Resources/survivor-content.json 读取，改 JSON 就能改玩法数值。')
  }
  return lines.join('\n')
}

/** 保持模板原有的 JSON 排版：顶层一行一个字段；小对象一行写完；数组一行一条。 */
export function stringifySurvivorContent(data) {
  const inline = (value) => {
    if (Array.isArray(value)) return `[${value.map(inline).join(', ')}]`
    if (isObject(value)) {
      return `{ ${Object.keys(value).map(key => `${JSON.stringify(key)}: ${inline(value[key])}`).join(', ')} }`
    }
    return JSON.stringify(value)
  }
  const keys = Object.keys(data)
  const lines = []
  keys.forEach((key, index) => {
    const value = data[key]
    const comma = index === keys.length - 1 ? '' : ','
    if (Array.isArray(value)) {
      if (value.length === 0) {
        lines.push(`  ${JSON.stringify(key)}: []${comma}`)
      } else {
        lines.push(`  ${JSON.stringify(key)}: [`)
        value.forEach((item, itemIndex) => {
          lines.push(`    ${inline(item)}${itemIndex === value.length - 1 ? '' : ','}`)
        })
        lines.push(`  ]${comma}`)
      }
    } else if (isObject(value)) {
      lines.push(`  ${JSON.stringify(key)}: ${inline(value)}${comma}`)
    } else {
      lines.push(`  ${JSON.stringify(key)}: ${JSON.stringify(value)}${comma}`)
    }
  })
  return `{\n${lines.join('\n')}\n}\n`
}

/**
 * 人话旋钮表：玩家说法（中文字段名）→ 数据字段 → 范围 → 默认值。
 * 默认值取自模板 templates/survivor-slice 的默认内容；AI 读工具描述、studio 展示文案都用这一份。
 */
export const SURVIVOR_KNOBS = [
  { label: '场地宽度', path: 'arena.width', range: '8..60', defaultValue: '26', note: '玩家从场地中心出生，单位是格/米' },
  { label: '场地高度', path: 'arena.height', range: '8..60', defaultValue: '16', note: '同上' },
  { label: '玩家血量', path: 'player.maxHp', range: '10..9999', defaultValue: '100', note: '血归零就输' },
  { label: '玩家跑多快', path: 'player.moveSpeed', range: '0.5..20', defaultValue: '5.4', note: 'WASD 移动速度' },
  { label: '捡经验的范围', path: 'player.pickupRadius', range: '0.5..12', defaultValue: '1.7', note: '经验球进这个圈就自动吃掉' },
  { label: '玩家体积', path: 'player.radius', range: '0.1..2', defaultValue: '0.42', note: '和怪碰撞的距离用' },
  { label: '每局时长（秒）', path: 'run.durationSeconds', range: '30..1800', defaultValue: '300', note: '撑到时间到就赢' },
  { label: '开局拿的武器', path: 'run.startWeaponId', range: '必须是 weapons 里的武器 id', defaultValue: 'bolt（追踪飞镖）', note: '' },
  { label: '同屏最多几只怪', path: 'run.maxEnemies', range: '10..400', defaultValue: '140', note: '超过就不再刷，防卡顿' },
  { label: '武器伤害', path: 'weapons[].damage', range: '1..999', defaultValue: '追踪飞镖 12 / 三向散射 7 / 穿透长矛 18 / 爆裂火球 22', note: '' },
  { label: '武器多久打一下（秒）', path: 'weapons[].cooldown', range: '0.05..10', defaultValue: '0.85 / 1.05 / 1.35 / 2.1', note: '越小打得越快' },
  { label: '武器射程', path: 'weapons[].range', range: '0.5..30', defaultValue: '8.5 / 7.5 / 9.5 / 8', note: '范围内最近的一只怪当目标' },
  { label: '子弹飞多快', path: 'weapons[].projectileSpeed', range: '2..40', defaultValue: '15 / 13 / 20 / 9.5', note: '' },
  { label: '子弹能穿几只怪', path: 'weapons[].pierce', range: '0..10', defaultValue: '0 / 0 / 3 / 0', note: '0 = 打中一只就消失' },
  { label: '一轮打几发', path: 'weapons[].count', range: '1..12', defaultValue: '1 / 3 / 1 / 1', note: '' },
  { label: '散射角度', path: 'weapons[].spreadDegrees', range: '0..180', defaultValue: '0 / 24 / 0 / 0', note: '多发时扇形散开的角度' },
  { label: '爆炸半径', path: 'weapons[].aoeRadius', range: '0..6', defaultValue: '0 / 0 / 0 / 1.9', note: '0 = 不爆炸' },
  { label: '子弹大小', path: 'weapons[].projectileRadius', range: '0.05..1', defaultValue: '0.18 / 0.14 / 0.16 / 0.26', note: '' },
  { label: '武器颜色', path: 'weapons[].color', range: '#rrggbb', defaultValue: '#ffd166 等', note: '' },
  { label: '怪物血量', path: 'enemies[].hp', range: '1..9999', defaultValue: '史莱姆 16 / 蝙蝠 10 / 重甲兽 64 / 史莱姆王 380', note: '实际血量 = hp × 这一波的 hpScale' },
  { label: '怪物跑多快', path: 'enemies[].speed', range: '0.1..12', defaultValue: '1.7 / 3.0 / 1.15 / 1.05', note: '' },
  { label: '怪物撞一下疼不疼', path: 'enemies[].damage', range: '0..999', defaultValue: '6 / 4 / 12 / 18', note: '同一只怪 0.9 秒最多撞一次' },
  { label: '怪物大小', path: 'enemies[].radius', range: '0.1..3', defaultValue: '0.42 / 0.32 / 0.62 / 0.95', note: '' },
  { label: '打死给多少经验', path: 'enemies[].xp', range: '1..999 整数', defaultValue: '3 / 4 / 10 / 60', note: '' },
  { label: '怪物颜色', path: 'enemies[].color', range: '#rrggbb', defaultValue: '#4ade80 等', note: '' },
  { label: '这一波从第几秒开始', path: 'waves[].startSecond', range: '0..durationSeconds', defaultValue: '0 / 45 / 60 / 70 / 120 / 180 / 200 / 240 / 240', note: '至少要有一波从 0 开始' },
  { label: '这一波到第几秒结束', path: 'waves[].endSecond', range: '0..durationSeconds，且大于 startSecond', defaultValue: '60 / 130 / 180 / 300 …', note: '' },
  { label: '隔几秒刷一批', path: 'waves[].spawnInterval', range: '0.05..120', defaultValue: '1.5 / 2.4 / 1.3 / 9.0 …', note: '越小刷得越密' },
  { label: '这一波刷哪种怪', path: 'waves[].enemyId', range: '必须是 enemies 里的 id', defaultValue: 'slime / bat / slime / brute …', note: '' },
  { label: '每批几只', path: 'waves[].count', range: '1..20 整数', defaultValue: '1 或 2', note: '' },
  { label: '这一波血量倍率', path: 'waves[].hpScale', range: '0.1..20', defaultValue: '1.0 / 1.15 / 1.1 / 1.3 / 1.25', note: '同一只怪后期更肉靠它' },
  { label: '升级：所有武器伤害 +X%', path: 'upgrades[] kind=damage_pct · value', range: '0.05..5（0.2 = +20%）', defaultValue: '0.2（锋利武器）', note: '' },
  { label: '升级：所有武器冷却 -X%', path: 'upgrades[] kind=cooldown_pct · value', range: '0.05..0.9', defaultValue: '0.12（手速更快）', note: '冷却最多降到 30%' },
  { label: '升级：最大生命 +V', path: 'upgrades[] kind=max_hp · value', range: '1..500', defaultValue: '25（更强壮的体格）', note: '同时回 V 点血' },
  { label: '升级：立刻回血', path: 'upgrades[] kind=heal · value', range: '1..999', defaultValue: '40（喘口气）', note: '满血时不会出现这个选项' },
  { label: '升级：移速 +X%', path: 'upgrades[] kind=speed_pct · value', range: '0.02..2', defaultValue: '0.08（跑得更快）', note: '' },
  { label: '升级：拾取范围 +X%', path: 'upgrades[] kind=pickup_pct · value', range: '0.05..5', defaultValue: '0.4（磁力护符）', note: '' },
  { label: '升级：送一把新武器', path: 'upgrades[] kind=weapon · weaponId', range: 'value 固定 0；weaponId 必须是已有武器', defaultValue: 'new-spread / new-lance / new-boom', note: '已有这把武器后不再出现' },
  { label: '升级：某把武器多射几发', path: 'upgrades[] kind=weapon_count · weaponId · value', range: 'value 1..5 整数', defaultValue: '1（飞镖加倍 → bolt）', note: '没有这把武器时不会出现' },
]

export function formatSurvivorKnobs(options = {}) {
  if (options.json) return JSON.stringify(SURVIVOR_KNOBS, null, 2)
  const lines = ['割草幸存者「人话旋钮表」（survivor-content.json）', '', '| 玩家说法 | 数据字段 | 范围 | 默认值 |', '| --- | --- | --- | --- |']
  for (const knob of SURVIVOR_KNOBS) lines.push(`| ${knob.label} | ${knob.path} | ${knob.range} | ${knob.defaultValue} |`)
  lines.push('', `共 ${SURVIVOR_KNOBS.length} 个旋钮；schema：Assets/Game/Resources/survivor-content.schema.json；校验：game-harness content-validate。`)
  return lines.join('\n')
}
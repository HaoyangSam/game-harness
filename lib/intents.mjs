/**
 * 意图动词（第 6 步）：面向 studio 与弱模型的稳定调用层，只服务新旗舰「割草幸存者」。
 *
 * 三个动词：
 *   tune_wave    改一波怪的节奏/强度（每批几只、血量倍率、这种怪的跑速）
 *   add_enemy    加一种新敌人并让它出现在某一波里
 *   add_upgrade  加一个升级选项（三选一里随机出现）
 *
 * 每个动词都是一条固定流水线：
 *   改前自动快照 → 改内容（只改 survivor-content.json）→ 内容校验 → EditMode 测试 → Windows 打包 → 尽量截图
 * 任何一步（改/校验/测试/打包）失败都会自动回滚到改前快照；截图失败不算这一版失败（只记「跳过」）。
 * grid 夹具没有动词，回归对照走 scripts/golden-path.mjs（第 0 步基线）。
 */
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { resolveWorkspace, readProject, GameHarnessError } from './harness.mjs'
import { unityProjectPath, buildPresetCommand } from './engines.mjs'
import { startJob, waitForJob } from './jobs.mjs'
import { createSnapshot, restoreSnapshot, latestSnapshot } from './snapshots.mjs'
import { latestVersion } from './playtests.mjs'
import { captureSurvivorShot, captureTowerShot, recordPreview } from './previews.mjs'
import {
  SURVIVOR_CONTENT_REL,
  SURVIVOR_LIMITS,
  SURVIVOR_UPGRADE_KINDS,
  validateSurvivorContentFile,
  stringifySurvivorContent,
} from './survivor-content.mjs'
import {
  TOWER_CONTENT_REL,
  TOWER_LIMITS,
  validateTowerContentFile,
  stringifyTowerContent,
} from './tower-content.mjs'

function invalid(message) {
  return new GameHarnessError(message, 'INVALID_INPUT')
}

function errText(error) {
  return error && error.message ? error.message : String(error)
}

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

function checkArgs(args, allowed) {
  if (args === null || typeof args !== 'object' || Array.isArray(args)) {
    throw invalid('参数必须是一个 JSON 对象，例如 {"enemy":"slime","at_second":10,"count":2}')
  }
  for (const key of Object.keys(args)) {
    if (!allowed.includes(key)) throw invalid(`不认识的参数：${key}（这个动词只接受 ${allowed.join(' / ')}）`)
  }
}

function argNumber(args, key, range, options = {}) {
  const value = args[key]
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'number' || !Number.isFinite(value)) throw invalid(`参数 ${key} 必须是数字（当前 ${JSON.stringify(value)}）`)
  if (options.int && !Number.isInteger(value)) throw invalid(`参数 ${key} 必须是整数（当前 ${value}）`)
  if (range && (value < range.min || value > range.max)) {
    throw invalid(`参数 ${key} 必须在 ${range.min}..${range.max} 之间（当前 ${value}）`)
  }
  return value
}

function argText(args, key, options = {}) {
  const value = args[key]
  if (value === undefined || value === null) {
    if (options.required) throw invalid(`缺少参数 ${key}${options.hint ? `：${options.hint}` : ''}`)
    return undefined
  }
  if (typeof value !== 'string') throw invalid(`参数 ${key} 必须是字符串（当前 ${JSON.stringify(value)}）`)
  const text = value.trim()
  if (!text) throw invalid(`参数 ${key} 不能为空`)
  if (options.max && value.length > options.max) throw invalid(`参数 ${key} 太长了（上限 ${options.max} 字，当前 ${value.length} 字）`)
  if (options.min && text.length < options.min) throw invalid(`参数 ${key} 太短了（至少 ${options.min} 个字）`)
  return value
}

function idTaken(list, id) {
  return Array.isArray(list) && list.some(item => item && item.id === id)
}

function nextId(list, prefix) {
  let n = list.length + 1
  while (idTaken(list, `${prefix}-${n}`)) n += 1
  return `${prefix}-${n}`
}

const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,39}$/
const COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/

function findEnemy(content, key) {
  const text = String(key === undefined || key === null ? '' : key).trim()
  if (!text) throw invalid('请告诉我哪种敌人：给 enemy（敌人 id 或中文名，比如 slime 或 史莱姆）')
  const byId = content.enemies.find(item => item.id === text)
  if (byId) return byId
  const byName = content.enemies.find(item => item.name === text)
  if (byName) return byName
  throw invalid(`没有找到敌人「${text}」。现有的敌人：${content.enemies.map(item => `${item.id}（${item.name}）`).join('、')}`)
}

function findWeapon(content, key) {
  const text = String(key === undefined || key === null ? '' : key).trim()
  if (!text) return null
  const byId = content.weapons.find(item => item.id === text)
  if (byId) return byId
  const byName = content.weapons.find(item => item.name === text)
  return byName || null
}

function waveLabel(wave, index) {
  return `第 ${index + 1} 波（${wave.startSecond}–${wave.endSecond} 秒，每 ${wave.spawnInterval} 秒 ${wave.count} 只，血量 ×${wave.hpScale}）`
}

// ---------- 动词 1：tune_wave ----------

const TUNE_WAVE = {
  name: 'tune_wave',
  label: '改一波怪',
  snapshotSummary: '改波次数值前自动存的',
  description: '改「割草幸存者」里某一波怪的数量/血量/速度（只改数据 survivor-content.json，不改代码）。怎么选波：① 给 wave_index（第几波，从 1 开始）；② 或给 enemy（敌人 id 或中文名，如 slime / 史莱姆）+ 可选 at_second（第几秒时这波正在进行，如 10）；不给 at_second 时只有这种敌人恰好一波才会自动选中，多波会报错并列出可选波次。要改的东西至少给一个：count（每批几只 1–20）、hp_scale（这一波血量倍率 0.1–20）、speed（这种怪的跑速 0.1–12，改的是整个敌人种类）。例：{"enemy":"slime","at_second":10,"count":2,"hp_scale":1.5}。改前自动存快照 → 改 → 内容校验 → EditMode 测试 → Windows 打包 → 尽量截图；校验/测试/打包失败会自动回滚到改之前。',
  inputSchema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      wave_index: { type: 'integer', minimum: 1, maximum: 32, description: '要改第几波（从 1 开始，按 waves 列表顺序）。和 enemy/at_second 二选一。' },
      enemy: { type: 'string', description: '要改哪种敌人的波：敌人 id 或中文名（slime / 史莱姆、bat / 蝙蝠…）。' },
      at_second: { type: 'number', minimum: 0, maximum: 1800, description: '第几秒时这一波正在进行（例如 10 表示开局 10 秒左右）。这种敌人有多波时必须给。' },
      count: { type: 'integer', minimum: 1, maximum: 20, description: '每批刷几只（1–20）。' },
      hp_scale: { type: 'number', minimum: 0.1, maximum: 20, description: '这一波怪物的血量倍率（0.1–20；1 = 原血量，1.5 = 血多一半）。' },
      speed: { type: 'number', minimum: 0.1, maximum: 12, description: '这种怪跑多快（0.1–12；改的是敌人种类的全局速度，这种怪所有波都受影响）。' },
    },
    required: [],
  },
  apply(content, args) {
    checkArgs(args, ['wave_index', 'enemy', 'at_second', 'count', 'hp_scale', 'speed'])
    const waveIndex = argNumber(args, 'wave_index', { min: 1, max: SURVIVOR_LIMITS.waves.max }, { int: true })
    const atSecond = argNumber(args, 'at_second', { min: 0, max: 1800 })
    const count = argNumber(args, 'count', SURVIVOR_LIMITS.waveCount, { int: true })
    const hpScale = argNumber(args, 'hp_scale', SURVIVOR_LIMITS.waveHpScale)
    const speed = argNumber(args, 'speed', SURVIVOR_LIMITS.enemySpeed)
    if (count === undefined && hpScale === undefined && speed === undefined) {
      throw invalid('至少要改一样东西：count（每批几只）、hp_scale（这一波血量倍率）或 speed（这种怪的跑速）')
    }
    const waves = content.waves
    let index = -1
    let enemy = null
    if (waveIndex !== undefined) {
      if (waveIndex > waves.length) {
        throw invalid(`wave_index 超出范围：现在只有 ${waves.length} 波（可选 1..${waves.length}）`)
      }
      index = waveIndex - 1
      enemy = findEnemy(content, waves[index].enemyId)
    } else {
      const wanted = argText(args, 'enemy', { required: true, hint: '给敌人 id（如 slime）或中文名（如 史莱姆）' })
      enemy = findEnemy(content, wanted)
      const matches = []
      waves.forEach((wave, i) => { if (wave.enemyId === enemy.id) matches.push(i) })
      if (matches.length === 0) {
        throw invalid(`波次里没有出现敌人「${enemy.name}」（${enemy.id}）。现在的波次：${waves.map((wave, i) => `第 ${i + 1} 波 ${wave.enemyId} ${wave.startSecond}–${wave.endSecond} 秒`).join('；')}`)
      }
      if (atSecond !== undefined) {
        const active = matches.filter(i => waves[i].startSecond <= atSecond && atSecond < waves[i].endSecond)
        if (active.length === 0) {
          throw invalid(`第 ${atSecond} 秒时没有「${enemy.name}」的波次。它的波次是：${matches.map(i => waveLabel(waves[i], i)).join('；')}`)
        }
        active.sort((a, b) => waves[b].startSecond - waves[a].startSecond)
        index = active[0]
      } else if (matches.length === 1) {
        index = matches[0]
      } else {
        throw invalid(`「${enemy.name}」共有 ${matches.length} 波，请加 at_second（第几秒时这波正在进行）或改用 wave_index 指定哪一波：${matches.map(i => waveLabel(waves[i], i)).join('；')}`)
      }
    }
    const wave = waves[index]
    const changes = []
    if (count !== undefined && count !== wave.count) {
      changes.push(`每批数量 ${wave.count} → ${count}`)
      wave.count = count
    }
    if (hpScale !== undefined && hpScale !== wave.hpScale) {
      changes.push(`这一波血量倍率 ${wave.hpScale} → ${hpScale}`)
      wave.hpScale = hpScale
    }
    if (speed !== undefined && speed !== enemy.speed) {
      changes.push(`${enemy.name}跑速 ${enemy.speed} → ${speed}（这种怪所有波都生效）`)
      enemy.speed = speed
    }
    if (changes.length === 0) {
      throw invalid(`这些值现在就是这样，没有需要改的：第 ${index + 1} 波（${enemy.name}）每批 ${wave.count} 只、血量倍率 ${wave.hpScale}、跑速 ${enemy.speed}`)
    }
    return { changes: [`${enemy.name}·第 ${index + 1} 波（${wave.startSecond}–${wave.endSecond} 秒）：${changes.join('；')}`] }
  },
}

// ---------- 动词 2：add_enemy ----------

const ADD_ENEMY = {
  name: 'add_enemy',
  label: '加一种新敌人',
  snapshotSummary: '加新敌人前自动存的',
  description: '给「割草幸存者」加一种新敌人，并自动排进一波让它真的出现在游戏里（只改数据 survivor-content.json）。必填 name（中文名，1–24 字）；其余不填用默认值：hp 16、speed 1.7、damage 6、radius 0.42、xp 3、color #f472b6；默认从第 0 秒到每局结束每 6 秒来 1 只（可用 start_second / end_second / spawn_interval / count / hp_scale 改）。id 可不填自动生成 enemy-N；不要和现有敌人同名。例：{"name":"蝙蝠","hp":12,"speed":3,"damage":4,"xp":5,"start_second":45,"spawn_interval":4}。改前自动存快照 → 改 → 内容校验 → EditMode 测试 → Windows 打包 → 尽量截图；失败自动回滚。',
  inputSchema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      name: { type: 'string', minLength: 1, maxLength: 24, description: '新敌人的中文名（1–24 字），例如 蝙蝠、毒蘑菇。不能和已有敌人同名。' },
      id: { type: 'string', description: '可选英文 id（小写字母/数字/短横线，如 poison-shroom）；不填自动生成 enemy-N。' },
      hp: { type: 'number', minimum: 1, maximum: 9999, description: '血量，默认 16（参考：史莱姆 16、蝙蝠 10、重甲兽 64）。' },
      speed: { type: 'number', minimum: 0.1, maximum: 12, description: '跑速，默认 1.7（参考：史莱姆 1.7、蝙蝠 3.0、重甲兽 1.15）。' },
      damage: { type: 'number', minimum: 0, maximum: 999, description: '撞到玩家扣多少血，默认 6。' },
      radius: { type: 'number', minimum: 0.1, maximum: 3, description: '体积半径，默认 0.42（史莱姆 0.42、蝙蝠 0.32、重甲兽 0.62）。' },
      xp: { type: 'integer', minimum: 1, maximum: 999, description: '打死掉多少经验，默认 3。' },
      color: { type: 'string', description: '#rrggbb 颜色，默认 #f472b6。' },
      start_second: { type: 'number', minimum: 0, maximum: 1800, description: '从第几秒开始出现，默认 0（开局就出现）。' },
      end_second: { type: 'number', minimum: 0, maximum: 1800, description: '到第几秒停止出现，默认每局时长（run.durationSeconds）。' },
      spawn_interval: { type: 'number', minimum: 0.05, maximum: 120, description: '隔几秒来一批，默认 6。' },
      count: { type: 'integer', minimum: 1, maximum: 20, description: '每批来几只，默认 1。' },
      hp_scale: { type: 'number', minimum: 0.1, maximum: 20, description: '血量倍率，默认 1.0。' },
    },
    required: ['name'],
  },
  apply(content, args) {
    checkArgs(args, ['name', 'id', 'hp', 'speed', 'damage', 'radius', 'xp', 'color', 'start_second', 'end_second', 'spawn_interval', 'count', 'hp_scale'])
    const name = argText(args, 'name', { required: true, min: 1, max: 24, hint: '新敌人的中文名，例如 蝙蝠' }).trim()
    if (content.enemies.length >= SURVIVOR_LIMITS.enemies.max) {
      throw invalid(`敌人种类已经到上限 ${SURVIVOR_LIMITS.enemies.max} 种了，先删掉或改现有的敌人再新增`)
    }
    if (content.waves.length >= SURVIVOR_LIMITS.waves.max) {
      throw invalid(`波次已经到上限 ${SURVIVOR_LIMITS.waves.max} 条了，没法再给新敌人排波次`)
    }
    if (content.enemies.some(item => item.name === name)) {
      throw invalid(`已经有叫「${name}」的敌人了，换个名字（现有的：${content.enemies.map(item => item.name).join('、')}）`)
    }
    let id
    if (args.id !== undefined && args.id !== null) {
      id = argText(args, 'id', { max: 40 })
      if (!ID_PATTERN.test(id)) throw invalid(`id 只能用小写字母、数字和短横线，且以字母或数字开头（当前 "${id}"）`)
      if (idTaken(content.enemies, id)) throw invalid(`敌人 id 已被占用：${id}`)
    } else {
      id = nextId(content.enemies, 'enemy')
    }
    const hp = argNumber(args, 'hp', SURVIVOR_LIMITS.enemyHp)
    const speed = argNumber(args, 'speed', SURVIVOR_LIMITS.enemySpeed)
    const damage = argNumber(args, 'damage', SURVIVOR_LIMITS.enemyDamage)
    const radius = argNumber(args, 'radius', SURVIVOR_LIMITS.enemyRadius)
    const xp = argNumber(args, 'xp', SURVIVOR_LIMITS.enemyXp, { int: true })
    const color = argText(args, 'color', { max: 9 })
    if (color !== undefined && !COLOR_PATTERN.test(color)) throw invalid(`color 必须是 #rrggbb 颜色（当前 "${color}"）`)
    const startSecond = argNumber(args, 'start_second', { min: 0, max: 1800 })
    const endSecond = argNumber(args, 'end_second', { min: 0, max: 1800 })
    const spawnInterval = argNumber(args, 'spawn_interval', SURVIVOR_LIMITS.waveSpawnInterval)
    const count = argNumber(args, 'count', SURVIVOR_LIMITS.waveCount, { int: true })
    const hpScale = argNumber(args, 'hp_scale', SURVIVOR_LIMITS.waveHpScale)

    const duration = content.run.durationSeconds
    const enemy = {
      id,
      name,
      hp: hp === undefined ? 16 : hp,
      speed: speed === undefined ? 1.7 : speed,
      damage: damage === undefined ? 6 : damage,
      radius: radius === undefined ? 0.42 : radius,
      xp: xp === undefined ? 3 : xp,
      color: color === undefined ? '#f472b6' : color,
    }
    const wave = {
      startSecond: startSecond === undefined ? 0 : startSecond,
      endSecond: endSecond === undefined ? duration : endSecond,
      spawnInterval: spawnInterval === undefined ? 6 : spawnInterval,
      enemyId: id,
      count: count === undefined ? 1 : count,
      hpScale: hpScale === undefined ? 1.0 : hpScale,
    }
    if (wave.startSecond > duration) throw invalid(`start_second 不能超过每局时长 ${duration} 秒（当前 ${wave.startSecond}）`)
    if (wave.endSecond > duration) throw invalid(`end_second 不能超过每局时长 ${duration} 秒（当前 ${wave.endSecond}）；想改时长请改 run.durationSeconds`)
    if (wave.endSecond <= wave.startSecond) throw invalid(`end_second（${wave.endSecond}）必须大于 start_second（${wave.startSecond}）`)
    content.enemies.push(enemy)
    content.waves.push(wave)
    return {
      changes: [
        `新敌人「${name}」（${id}）：血量 ${enemy.hp}、跑速 ${enemy.speed}、撞一下 ${enemy.damage} 点、${enemy.xp} 经验`,
        `排进新波次：第 ${wave.startSecond}–${wave.endSecond} 秒，每 ${wave.spawnInterval} 秒来 ${wave.count} 只（血量 ×${wave.hpScale}）`,
      ],
    }
  },
}

// ---------- 动词 3：add_upgrade ----------

const UPGRADE_KIND_HINTS = {
  damage_pct: '所有武器伤害 +X%（value 0.05..5，0.2 = +20%）',
  cooldown_pct: '所有武器冷却 -X%（value 0.05..0.9）',
  max_hp: '最大生命 +V 并回复 V（value 1..500）',
  heal: '立刻回复 V 点生命（value 1..999）',
  speed_pct: '移动速度 +X%（value 0.02..2）',
  pickup_pct: '拾取范围 +X%（value 0.05..5）',
  weapon: '送一把新武器（value 固定 0，weapon_id 必填）',
  weapon_count: '某把武器每次多射 V 枚（value 1..5 整数，weapon_id 必填）',
}

function percentText(value) {
  return `${Math.round(value * 1000) / 10}%`
}

function autoUpgradeDescription(kind, value, weapon) {
  switch (kind) {
    case 'damage_pct': return `所有武器伤害 +${percentText(value)}`
    case 'cooldown_pct': return `所有武器冷却 -${percentText(value)}`
    case 'max_hp': return `最大生命 +${value}，并回复 ${value}`
    case 'heal': return `立刻回复 ${value} 点生命`
    case 'speed_pct': return `移动速度 +${percentText(value)}`
    case 'pickup_pct': return `拾取范围 +${percentText(value)}`
    case 'weapon': return `新武器：${weapon.name}`
    case 'weapon_count': return `${weapon.name}每次多射 ${value} 枚`
    default: return ''
  }
}

const ADD_UPGRADE = {
  name: 'add_upgrade',
  label: '加一个升级',
  snapshotSummary: '加新升级前自动存的',
  description: '给「割草幸存者」的升级三选一池子里加一个新升级（只改数据 survivor-content.json）。必填 name（中文名 1–24 字）、kind（8 种之一：damage_pct 伤害 / cooldown_pct 冷却 / max_hp 最大生命 / heal 回血 / speed_pct 移速 / pickup_pct 拾取范围 / weapon 新武器 / weapon_count 某武器多射几枚）、value（效果数值，范围见 kind 说明；weapon 固定 0）。kind=weapon 或 weapon_count 时还要给 weapon_id（武器 id 或中文名，如 bolt / 追踪飞镖）。description 可不填，会按 kind 和 value 自动写一句人话。例：{"name":"狂怒","kind":"damage_pct","value":0.3} 或 {"name":"双发飞镖","kind":"weapon_count","value":1,"weapon_id":"bolt"}。改前自动存快照 → 改 → 内容校验 → EditMode 测试 → Windows 打包 → 尽量截图；失败自动回滚。',
  inputSchema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      name: { type: 'string', minLength: 1, maxLength: 24, description: '升级名字（1–24 字），例如 狂怒、双发飞镖。不能和已有升级同名。' },
      kind: { type: 'string', enum: SURVIVOR_UPGRADE_KINDS, description: `升级类型：${SURVIVOR_UPGRADE_KINDS.map(k => `${k}（${UPGRADE_KIND_HINTS[k]}）`).join('；')}。` },
      value: { type: 'number', description: '效果数值：damage_pct 0.05..5（0.2 = +20%）、cooldown_pct 0.05..0.9、max_hp 1..500、heal 1..999、speed_pct 0.02..2、pickup_pct 0.05..5、weapon 固定 0、weapon_count 1..5 整数。' },
      description: { type: 'string', maxLength: 60, description: '玩家看到的说明（≤60 字）；不填按 kind 和 value 自动写。' },
      weapon_id: { type: 'string', description: 'kind=weapon 或 weapon_count 时必填：武器 id 或中文名（bolt / 追踪飞镖、spread / 三向散射、lance / 穿透长矛、boom / 爆裂火球）。' },
      id: { type: 'string', description: '可选英文 id；不填自动生成 upgrade-N。' },
    },
    required: ['name', 'kind'],
  },
  apply(content, args) {
    checkArgs(args, ['name', 'kind', 'value', 'description', 'weapon_id', 'id'])
    const name = argText(args, 'name', { required: true, min: 1, max: 24, hint: '升级名字，例如 狂怒' }).trim()
    const kind = argText(args, 'kind', { required: true })
    if (!SURVIVOR_UPGRADE_KINDS.includes(kind)) {
      throw invalid(`kind 不认识：「${kind}」。可选：${SURVIVOR_UPGRADE_KINDS.map(k => `${k}（${UPGRADE_KIND_HINTS[k]}）`).join('；')}`)
    }
    if (content.upgrades.length >= SURVIVOR_LIMITS.upgrades.max) {
      throw invalid(`升级池已经到上限 ${SURVIVOR_LIMITS.upgrades.max} 个了，先删掉或改现有的升级`)
    }
    if (content.upgrades.some(item => item.name === name)) {
      throw invalid(`升级池里已经有叫「${name}」的升级了，换个名字`)
    }
    let id
    if (args.id !== undefined && args.id !== null) {
      id = argText(args, 'id', { max: 40 })
      if (!ID_PATTERN.test(id)) throw invalid(`id 只能用小写字母、数字和短横线，且以字母或数字开头（当前 "${id}"）`)
      if (idTaken(content.upgrades, id)) throw invalid(`升级 id 已被占用：${id}`)
    } else {
      id = nextId(content.upgrades, 'upgrade')
    }

    let weapon = null
    if (kind === 'weapon' || kind === 'weapon_count') {
      const weaponKey = argText(args, 'weapon_id', { required: true, hint: `kind=${kind} 时必须给 weapon_id（武器 id 或中文名，现有：${content.weapons.map(item => `${item.id}/${item.name}`).join('、')}）` })
      weapon = findWeapon(content, weaponKey)
      if (!weapon) throw invalid(`没有找到武器「${weaponKey}」。现有的武器：${content.weapons.map(item => `${item.id}（${item.name}）`).join('、')}`)
    } else if (args.weapon_id !== undefined && args.weapon_id !== null && args.weapon_id !== '') {
      const weaponKey = argText(args, 'weapon_id', { max: 40 })
      weapon = findWeapon(content, weaponKey)
      if (!weapon) throw invalid(`没有找到武器「${weaponKey}」。现有的武器：${content.weapons.map(item => `${item.id}（${item.name}）`).join('、')}`)
    }

    let rawValue = args.value
    if (rawValue === undefined || rawValue === null) {
      if (kind === 'weapon') rawValue = 0
      else throw invalid(`缺少参数 value：${UPGRADE_KIND_HINTS[kind]}`)
    }
    if (typeof rawValue !== 'number' || !Number.isFinite(rawValue)) throw invalid(`参数 value 必须是数字（当前 ${JSON.stringify(rawValue)}）`)
    const value = rawValue
    if (kind === 'weapon') {
      if (Math.abs(value) > 0.0001) throw invalid(`kind=weapon 时 value 必须固定为 0（当前 ${value}）`)
    } else if (kind === 'weapon_count') {
      if (value < 1 || value > 5 || !Number.isInteger(value)) throw invalid(`kind=weapon_count 时 value 必须是 1..5 的整数（当前 ${value}）`)
    } else {
      const range = SURVIVOR_LIMITS.upgradeValue[kind]
      if (value < range.min || value > range.max) throw invalid(`kind=${kind} 时 value 必须在 ${range.min}..${range.max} 之间（当前 ${value}）`)
    }

    let description = argText(args, 'description', { max: 60 })
    if (description === undefined) description = autoUpgradeDescription(kind, value, weapon)
    if (!description.trim()) throw invalid('description 不能为空')
    if (description.length > 60) throw invalid(`description 太长（上限 60 字，当前 ${description.length} 字）`)

    const upgrade = {
      id,
      name,
      description,
      kind,
      value,
      weaponId: weapon ? weapon.id : '',
    }
    content.upgrades.push(upgrade)
    return { changes: [`新升级「${name}」（${id}）：${description} · 升级三选一里随机出现`] }
  },
}

export const INTENT_VERBS = { tune_wave: TUNE_WAVE, add_enemy: ADD_ENEMY, add_upgrade: ADD_UPGRADE }
export const INTENT_VERB_NAMES = Object.keys(INTENT_VERBS)

// ---------- 塔防（tower）意图动词 ----------

function towerEnemyName(content, enemyId) {
  const enemy = content.enemies.find(item => item.id === enemyId)
  return enemy ? enemy.name : enemyId
}

function towerWaveGroupsText(content, wave) {
  return wave.groups.map(group => `${towerEnemyName(content, group.enemyId)} ×${group.count}`).join('、')
}

const TOWER_TUNE_WAVE = {
  name: 'tune_wave',
  label: '改一波敌人',
  snapshotSummary: '改塔防波次前自动存的',
  description: '改「塔防切片」里某一波敌人的数量/血量倍率（只改数据 tower-content.json，不改代码）。必填 wave_index（第几波，从 1 开始）；可选 enemy（敌人 id 或中文名，如 brute / 石巨人）只改这一波里该敌人的组（这一波没有该敌人会报错并列出这一波的组）；count（1–50，把选中的组——没给 enemy 就是这一波所有组——数量都改成该数）；hp_scale（0.1–20，改整波血量倍率）。至少给 count 或 hp_scale 之一。塔防底板的 tune_wave 只接受 wave_index / enemy / count / hp_scale。例：{"wave_index":5,"enemy":"石巨人","count":1}。改前自动存快照 → 改 → 内容校验 → EditMode 测试 → Windows 打包 → 尽量截图；校验/测试/打包失败会自动回滚到改之前。',
  inputSchema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      wave_index: { type: 'integer', minimum: 1, maximum: 20, description: '要改第几波（从 1 开始，按 waves 列表顺序；必填）。' },
      enemy: { type: 'string', description: '可选：只改这一波里哪种敌人（敌人 id 或中文名，如 brute / 石巨人）；不给就改这一波所有组。' },
      count: { type: 'integer', minimum: 1, maximum: 50, description: '把选中的组数量改成几（1–50）。' },
      hp_scale: { type: 'number', minimum: 0.1, maximum: 20, description: '这一波的血量倍率（0.1–20；1 = 原血量，1.5 = 血多一半）。' },
    },
    required: ['wave_index'],
  },
  apply(content, args) {
    if (args && typeof args === 'object' && !Array.isArray(args)
      && (Object.prototype.hasOwnProperty.call(args, 'at_second') || Object.prototype.hasOwnProperty.call(args, 'speed'))) {
      throw invalid('塔防底板的 tune_wave 只接受 wave_index / enemy / count / hp_scale')
    }
    checkArgs(args, ['wave_index', 'enemy', 'count', 'hp_scale'])
    if (args.wave_index === undefined || args.wave_index === null) {
      throw invalid(`缺少参数 wave_index：要改第几波（1..${content.waves.length}）`)
    }
    const waveIndex = argNumber(args, 'wave_index', { min: 1, max: content.waves.length }, { int: true })
    const count = argNumber(args, 'count', TOWER_LIMITS.groupCount, { int: true })
    const hpScale = argNumber(args, 'hp_scale', TOWER_LIMITS.hpScale)
    if (count === undefined && hpScale === undefined) {
      throw invalid('至少要改一样东西：count 或 hp_scale')
    }
    let enemy = null
    if (args.enemy !== undefined && args.enemy !== null) {
      const wanted = argText(args, 'enemy', { max: 40 })
      enemy = content.enemies.find(item => item.id === wanted) || content.enemies.find(item => item.name === wanted)
      if (!enemy) {
        throw invalid(`没有找到敌人「${wanted}」。现有的敌人：${content.enemies.map(item => `${item.id}（${item.name}）`).join('、')}`)
      }
    }
    const wave = content.waves[waveIndex - 1]
    const groupsText = towerWaveGroupsText(content, wave)
    const selected = enemy ? wave.groups.filter(group => group.enemyId === enemy.id) : wave.groups
    if (enemy && selected.length === 0) {
      throw invalid(`第 ${wave.index} 波里没有敌人「${enemy.name}」（${enemy.id}）。这一波的组：${groupsText}`)
    }
    const countChanges = []
    if (count !== undefined) {
      for (const group of selected) {
        if (group.count === count) continue
        countChanges.push(`${towerEnemyName(content, group.enemyId)}数量 ${group.count} → ${count}`)
        group.count = count
      }
    }
    const hpChanged = hpScale !== undefined && hpScale !== wave.hpScale
    const parts = [...countChanges]
    if (hpChanged) {
      parts.push(`血量倍率 ${wave.hpScale} → ${hpScale}`)
      wave.hpScale = hpScale
    }
    if (parts.length === 0) {
      throw invalid(`这些值现在就是这样，没有需要改的：第 ${wave.index} 波（${groupsText}；血量倍率 ${wave.hpScale}）`)
    }
    const prefix = countChanges.length > 0 ? `第 ${wave.index} 波（${groupsText}）` : `第 ${wave.index} 波`
    return { changes: [`${prefix}：${parts.join('；')}`] }
  },
}

const ADD_TOWER = {
  name: 'add_tower',
  label: '加一座新塔',
  snapshotSummary: '加新塔前自动存的',
  description: '给「塔防切片」加一座新塔（只改数据 tower-content.json）。必填 name（中文名 1–8 字，不能与现有塔重名）；其余不填用默认值：cost 60（整数 10–500）、damage 14（整数 1–999）、range 3.0（数字 1–12）、cooldown 0.7（数字 0.1–5）、slow_factor 1（0.1–1）、slow_seconds 0（0–5）、color #f59e0b；id 不填自动生成 tower-N（或给小写字母/数字/短横线，且不能重复）。减速塔（slow_factor < 1）必须同时给 slow_seconds（0.5–5）。最多 8 种塔。例：{"name":"激光塔"} 或 {"name":"冰霜塔","damage":10,"range":3.5,"cost":80,"slow_factor":0.6,"slow_seconds":2}。改前自动存快照 → 改 → 内容校验 → EditMode 测试 → Windows 打包 → 尽量截图；失败自动回滚。',
  inputSchema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      name: { type: 'string', minLength: 1, maxLength: 8, description: '新塔的中文名（1–8 字），例如 激光塔。不能和已有塔重名。' },
      id: { type: 'string', description: '可选英文 id（小写字母/数字/短横线，如 laser-tower）；不填自动生成 tower-N。' },
      cost: { type: 'integer', minimum: 10, maximum: 500, description: '造价（金币 10–500），默认 60。' },
      damage: { type: 'integer', minimum: 1, maximum: 999, description: '单发伤害（1–999），默认 14。' },
      range: { type: 'number', minimum: 1, maximum: 12, description: '射程（格，1–12），默认 3.0。' },
      cooldown: { type: 'number', minimum: 0.1, maximum: 5, description: '开火冷却（秒，0.1–5），默认 0.7。' },
      slow_factor: { type: 'number', minimum: 0.1, maximum: 1, description: '减速倍率（0.1–1），默认 1（不减速）；小于 1 时必须同时给 slow_seconds。' },
      slow_seconds: { type: 'number', minimum: 0, maximum: 5, description: '减速持续秒数（0–5），默认 0。' },
      color: { type: 'string', description: '#rrggbb 颜色，默认 #f59e0b。' },
    },
    required: ['name'],
  },
  apply(content, args) {
    checkArgs(args, ['name', 'id', 'cost', 'damage', 'range', 'cooldown', 'slow_factor', 'slow_seconds', 'color'])
    const name = argText(args, 'name', { required: true, min: 1, max: 8, hint: '新塔的名字（1–8 字），例如 激光塔' }).trim()
    if (content.towers.some(item => item.name === name)) {
      throw invalid(`已经有叫「${name}」的塔了，换个名字（现有的：${content.towers.map(item => item.name).join('、')}）`)
    }
    if (content.towers.length >= TOWER_LIMITS.towers.max) {
      throw invalid(`塔已经到上限 ${TOWER_LIMITS.towers.max} 座（tower-content.json 的 towers 最多 ${TOWER_LIMITS.towers.max} 种）`)
    }
    let id
    if (args.id !== undefined && args.id !== null) {
      id = argText(args, 'id', { max: 40 })
      if (!ID_PATTERN.test(id)) throw invalid(`id 只能用小写字母、数字和短横线，且以字母或数字开头（当前 "${id}"）`)
      if (idTaken(content.towers, id)) throw invalid(`塔 id 已被占用：${id}`)
    } else {
      id = nextId(content.towers, 'tower')
    }
    const cost = argNumber(args, 'cost', TOWER_LIMITS.towerCost, { int: true })
    const damage = argNumber(args, 'damage', TOWER_LIMITS.towerDamage, { int: true })
    const range = argNumber(args, 'range', TOWER_LIMITS.towerRange)
    const cooldown = argNumber(args, 'cooldown', TOWER_LIMITS.towerCooldown)
    const slowFactor = argNumber(args, 'slow_factor', TOWER_LIMITS.slowFactor)
    const slowSeconds = argNumber(args, 'slow_seconds', TOWER_LIMITS.slowSeconds)
    const color = argText(args, 'color', { max: 9 })
    if (color !== undefined && !COLOR_PATTERN.test(color)) throw invalid(`color 必须是 #rrggbb 颜色（当前 "${color}"）`)
    const finalSlowFactor = slowFactor === undefined ? 1 : slowFactor
    const finalSlowSeconds = slowSeconds === undefined ? 0 : slowSeconds
    if (finalSlowFactor < 1 && finalSlowSeconds < 0.5) {
      throw invalid('减速塔要同时给 slow_seconds（0.5–5）')
    }
    const tower = {
      id,
      name,
      cost: cost === undefined ? 60 : cost,
      damage: damage === undefined ? 14 : damage,
      range: range === undefined ? 3.0 : range,
      cooldown: cooldown === undefined ? 0.7 : cooldown,
      slowFactor: finalSlowFactor,
      slowSeconds: finalSlowSeconds,
      color: color === undefined ? '#f59e0b' : color,
    }
    content.towers.push(tower)
    const slowText = tower.slowFactor < 1 ? ` · 减速 ×${tower.slowFactor}（${tower.slowSeconds} 秒）` : ''
    return {
      changes: [`新塔「${name}」（${id}）：伤害 ${tower.damage} · 射程 ${tower.range} · 冷却 ${tower.cooldown} 秒 · 造价 ${tower.cost} 金币${slowText}`],
    }
  },
}

export const TOWER_INTENT_VERBS = { tune_wave: TOWER_TUNE_WAVE, add_tower: ADD_TOWER }
export const TOWER_INTENT_VERB_NAMES = Object.keys(TOWER_INTENT_VERBS)

// ---------- 流水线 ----------

const STEP_LABELS = {
  read: '读内容',
  snapshot: '改前快照',
  apply: '改内容',
  validate: '内容校验',
  tests: 'EditMode 测试',
  build: 'Windows 打包',
  screenshot: '截图',
  rollback: '自动回退',
}

function formatStepDetail(step) {
  if (step.skipped) return `（跳过）${step.detail}`
  return step.detail
}

export function formatIntentReport(report) {
  const lines = [`${report.ok ? '完成' : '没改成'} · ${report.verb}（${report.label}）`]
  if (report.changes && report.changes.length && report.steps.some(step => step.step === 'apply' && step.ok)) {
    for (const line of report.changes) lines.push(`  · ${line}`)
  }
  for (const step of report.steps) {
    const mark = step.ok ? (step.skipped ? '-' : 'OK') : '失败'
    lines.push(`  [${mark}] ${STEP_LABELS[step.step] || step.step}：${formatStepDetail(step)}`)
  }
  if (report.ok && report.skipped_unity) {
    lines.push('  只改了内容并校验通过（按参数跳过了 Unity 测试/打包）；重新打开游戏前先自己跑一次测试和打包。')
  } else if (report.ok) {
    lines.push('这一版已经写进内容文件；重新打包/重开游戏就能看到。')
  } else if (report.rolled_back) {
    lines.push(`已经自动回到改之前（第 ${report.before_seq} 版快照），当前内容没有变化。`)
  } else {
    lines.push('当前内容没有变化（还没写文件，或已经停在出错这一步）。')
  }
  return lines.join('\n')
}

function defaultRunPreset(ws, project, preset, timeoutMs) {
  const spec = buildPresetCommand(project, ws, preset)
  spec.timeout_ms = timeoutMs
  const job = startJob(ws, spec)
  return waitForJob(ws, job.id, { timeoutMs: timeoutMs + 15000, intervalMs: 250 }).then((finished) => {
    const tests = finished.tests || null
    if (preset === 'unity_editmode_tests') {
      const ok = finished.status === 'passed' && !!tests && tests.total > 0 && tests.failed === 0 && tests.passed === tests.total
      const detail = `${finished.id} ${finished.status}${tests ? ` · ${tests.passed}/${tests.total} 通过，失败 ${tests.failed}` : ' · 没有测试汇总'}`
      return { ok, detail }
    }
    if (preset === 'unity_build_windows') {
      const exe = path.join(unityProjectPath(project, ws), 'Builds', 'Windows', 'GameHarness.exe')
      const ok = finished.status === 'passed' && fs.existsSync(exe)
      const detail = `${finished.id} ${finished.status}${fs.existsSync(exe) ? ' · 已生成 GameHarness.exe' : ' · 没找到 GameHarness.exe'}`
      return { ok, detail }
    }
    return { ok: finished.status === 'passed', detail: `${finished.id} ${finished.status}` }
  })
}

/**
 * 默认截图：直接跑刚打包出来的 GameHarness.exe `-gh-shot <png>`（模板 SurvivorGameApp 支持）。
 * 固定种子绕场跑 15 秒（升级总选第 1 个）后截当前画面并退出，不依赖 Unity 编辑器、不依赖桌面状态。
 */
async function defaultCaptureShot(ws, project, relOutput, options = {}) {
  return captureSurvivorShot(ws, project, relOutput, options)
}

/**
 * 跑一个意图动词。
 * options: { skipUnity?: boolean, skipScreenshot?: boolean, deps?: { runPreset?, captureShot? }, test_timeout_ms?, build_timeout_ms? }
 * 返回 report（不会因为内容/测试/打包失败而 throw；参数错误也是失败 report 的 apply 步骤）。
 */
export async function runIntent(workspace, verbName, args = {}, options = {}) {
  const ws = resolveWorkspace(workspace)
  let project = null
  let projectError = null
  try {
    project = readProject(ws)
  } catch (error) {
    projectError = error
  }
  let unityProject = null
  let towerFile = null
  let survivorFile = null
  if (project) {
    unityProject = unityProjectPath(project, ws)
    towerFile = path.join(unityProject, TOWER_CONTENT_REL)
    survivorFile = path.join(unityProject, SURVIVOR_CONTENT_REL)
  }
  const isTower = !!towerFile && fs.existsSync(towerFile)
  const isSurvivor = !isTower && !!survivorFile && fs.existsSync(survivorFile)
  const verbTable = isTower ? TOWER_INTENT_VERBS : INTENT_VERBS
  const otherTable = isTower ? INTENT_VERBS : TOWER_INTENT_VERBS
  const verb = verbTable[verbName]
  if (!verb) {
    const bottom = isTower ? '塔防底板' : (isSurvivor ? '割草幸存者底板' : '当前底板')
    if (otherTable[verbName]) {
      throw invalid(`${bottom}不能跑 ${verbName}；可用：${Object.keys(verbTable).join(' / ')}`)
    }
    throw invalid(`未知意图动词：${verbName}（${bottom}可用：${Object.keys(verbTable).join(' / ')}）`)
  }
  const started = Date.now()
  const steps = []
  let skippedUnity = false
  const report = {
    ok: false,
    verb: verbName,
    label: verb.label,
    template: isTower ? 'tower' : (isSurvivor ? 'survivor' : null),
    workspace: ws,
    content_file: '',
    before_seq: null,
    changes: [],
    steps,
    rolled_back: false,
    skipped_unity: false,
    rollback_kept_seq: null,
    duration_ms: 0,
    text: '',
  }
  const push = (step, stepOk, detail, extra = {}) => {
    steps.push({ step, ok: stepOk, detail, ms: 0, ...extra })
  }
  const finish = (okValue) => {
    report.ok = okValue === true
    report.skipped_unity = skippedUnity
    report.duration_ms = Date.now() - started
    report.text = formatIntentReport(report)
    return report
  }
  const rollback = (failedStep) => {
    const t = Date.now()
    try {
      const result = restoreSnapshot(ws, report.before_seq)
      report.rolled_back = true
      report.rollback_kept_seq = result.before ? result.before.seq : null
      steps.push({ step: 'rollback', ok: true, ms: Date.now() - t, detail: `已回到改之前（第 ${report.before_seq} 版快照）；改坏的这一版也留了一份（第 ${report.rollback_kept_seq} 版），没丢东西` })
    } catch (error) {
      steps.push({ step: 'rollback', ok: false, ms: Date.now() - t, detail: `自动回退失败：${errText(error)}。请手动运行 game-harness snapshot restore ${report.before_seq}` })
    }
    return finish(false)
  }

  if (!project) {
    push('read', false, `这个目录不是 Game Harness 项目：${errText(projectError)}`)
    return finish(false)
  }
  const file = isTower ? towerFile : survivorFile
  report.content_file = file
  if (!isTower && !isSurvivor) {
    push('read', false, '这个工程里没有 survivor-content.json 或 tower-content.json：意图动词只支持割草幸存者底板（survivor）和塔防底板（tower）。')
    return finish(false)
  }
  let before
  try {
    before = isTower ? validateTowerContentFile(file) : validateSurvivorContentFile(file)
  } catch (error) {
    push('read', false, `读内容文件失败：${errText(error)}`)
    return finish(false)
  }
  if (!before.valid) {
    push('read', false, `现在的内容文件本身就有错，先修好再来改：${before.errors.slice(0, 3).map(item => `${item.path} ${item.message}`).join('；')}`)
    return finish(false)
  }
  push('read', true, isTower
    ? `读到 ${before.summary.towerCount} 座塔、${before.summary.enemyCount} 种敌人、${before.summary.waveCount} 波、${before.summary.totalEnemies} 个敌人`
    : `读到 ${before.summary.weaponCount} 种武器、${before.summary.enemyCount} 种敌人、${before.summary.waveCount} 波、${before.summary.upgradeCount} 个升级`)

  // 1. 改前自动快照
  let t = Date.now()
  try {
    const record = createSnapshot(ws, { reason: `改前：${verbName}`, summary: verb.snapshotSummary || `意图动词 ${verbName} 改动前的自动快照` })
    report.before_seq = record.seq
    push('snapshot', true, `已存为第 ${record.seq} 版快照（${record.file_count} 个文件）`)
    steps[steps.length - 1].ms = Date.now() - t
  } catch (error) {
    push('snapshot', false, `存快照失败，没敢动内容：${errText(error)}`)
    return finish(false)
  }

  // 2. 改内容
  t = Date.now()
  let applied
  try {
    const data = clone(before.data)
    const result = verb.apply(data, args || {})
    applied = { data, changes: (result && result.changes) || [] }
    report.changes = applied.changes
  } catch (error) {
    const ms = Date.now() - t
    steps.push({ step: 'apply', ok: false, detail: errText(error), ms })
    return finish(false)
  }
  steps.push({ step: 'apply', ok: true, detail: report.changes.join('；') || '内容已改', ms: Date.now() - t })

  // 3. 写文件 + 内容校验
  t = Date.now()
  fs.writeFileSync(file, isTower ? stringifyTowerContent(applied.data) : stringifySurvivorContent(applied.data), 'utf8')
  const check = isTower ? validateTowerContentFile(file) : validateSurvivorContentFile(file)
  if (!check.valid) {
    steps.push({ step: 'validate', ok: false, ms: Date.now() - t, detail: `内容校验没通过：${check.errors.slice(0, 3).map(item => `${item.path} ${item.message}`).join('；')}` })
    return rollback('validate')
  }
  steps.push({ step: 'validate', ok: true, ms: Date.now() - t, detail: isTower
    ? `内容校验通过（${check.summary.towerCount} 塔 / ${check.summary.enemyCount} 敌人 / ${check.summary.waveCount} 波 / ${check.summary.totalEnemies} 个敌人）`
    : `内容校验通过（${check.summary.weaponCount} 武器 / ${check.summary.enemyCount} 敌人 / ${check.summary.waveCount} 波 / ${check.summary.upgradeCount} 升级）` })

  if (options.skipUnity === true) {
    skippedUnity = true
    push('tests', true, '按参数跳过了 Unity 测试与打包（只改内容并校验通过）', { skipped: true })
    push('build', true, '按参数跳过', { skipped: true })
    push('screenshot', true, '按参数跳过截图', { skipped: true })
    return finish(true)
  }

  const deps = options.deps || {}
  const runPreset = deps.runPreset || ((preset, timeoutMs) => defaultRunPreset(ws, project, preset, timeoutMs))
  const captureShot = deps.captureShot || (isTower
    ? ((relOutput) => captureTowerShot(ws, project, relOutput, { ...options, mode: 'battle' }))
    : ((relOutput) => defaultCaptureShot(ws, project, relOutput, options)))

  // 4. EditMode 测试
  t = Date.now()
  let testsRes
  try {
    testsRes = await runPreset('unity_editmode_tests', options.test_timeout_ms || 10 * 60 * 1000)
  } catch (error) {
    testsRes = { ok: false, detail: errText(error) }
  }
  if (!testsRes || testsRes.ok !== true) {
    steps.push({ step: 'tests', ok: false, ms: Date.now() - t, detail: (testsRes && testsRes.detail) || 'EditMode 测试没通过' })
    return rollback('tests')
  }
  steps.push({ step: 'tests', ok: true, ms: Date.now() - t, detail: testsRes.detail || 'EditMode 测试通过' })

  // 5. Windows 打包
  t = Date.now()
  let buildRes
  try {
    buildRes = await runPreset('unity_build_windows', options.build_timeout_ms || 15 * 60 * 1000)
  } catch (error) {
    buildRes = { ok: false, detail: errText(error) }
  }
  if (!buildRes || buildRes.ok !== true) {
    steps.push({ step: 'build', ok: false, ms: Date.now() - t, detail: (buildRes && buildRes.detail) || 'Windows 打包没成功' })
    return rollback('build')
  }
  steps.push({ step: 'build', ok: true, ms: Date.now() - t, detail: buildRes.detail || 'Windows 打包成功' })

  // 6. 截图（尽力而为，不算失败）
  t = Date.now()
  if (options.skipScreenshot === true) {
    steps.push({ step: 'screenshot', ok: true, skipped: true, ms: 0, detail: '按参数跳过截图' })
  } else {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const relOutput = `.game-harness/previews/${isTower ? 'tower' : 'survivor'}-${verbName}-${stamp}.png`
    let shotRes
    try {
      shotRes = await captureShot(relOutput)
    } catch (error) {
      shotRes = { ok: false, detail: errText(error) }
    }
    if (shotRes && shotRes.ok === true) {
      const absShot = path.resolve(ws, ...relOutput.split('/'))
      if (shotRes.recorded !== false && fs.existsSync(absShot)) {
        recordPreview(ws, {
          file: relOutput,
          version_seq: latestVersion(ws) ? latestVersion(ws).seq : null,
          snapshot_seq: latestSnapshot(ws) ? latestSnapshot(ws).seq : null,
        })
      }
      steps.push({ step: 'screenshot', ok: true, ms: Date.now() - t, detail: shotRes.detail || `截图已存到 ${relOutput}` })
    } else {
      steps.push({ step: 'screenshot', ok: true, skipped: true, ms: Date.now() - t, detail: `没截到图（不影响这一版）：${(shotRes && shotRes.detail) || '未知原因'}` })
    }
  }

  return finish(true)
}

export function listIntentVerbsText() {
  const lines = ['意图动词（按底板自动分派：有 tower-content.json 用塔防，有 survivor-content.json 用割草幸存者）：']
  lines.push('割草幸存者（survivor）：')
  for (const name of INTENT_VERB_NAMES) lines.push(`  ${name} — ${INTENT_VERBS[name].label}：${INTENT_VERBS[name].description.split('。')[0]}。`)
  lines.push('塔防（tower）：')
  for (const name of TOWER_INTENT_VERB_NAMES) lines.push(`  ${name} — ${TOWER_INTENT_VERBS[name].label}：${TOWER_INTENT_VERBS[name].description.split('。')[0]}。`)
  lines.push('用法：game-harness intent <动词> --json \'<参数JSON>\' [--workspace <dir>] [--no-unity] [--no-shot]')
  lines.push('每个动词：改前自动快照 → 改内容 → 内容校验 → EditMode 测试 → Windows 打包 → 尽量截图；失败自动回滚。')
  return lines.join('\n')
}
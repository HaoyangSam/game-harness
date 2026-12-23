import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { parseSurvivorContent } from '../../../lib/survivor-content.mjs'

const workspace = process.env.GH_MODULE_WORKSPACE
const contentFile = process.env.GH_MODULE_CONTENT || path.join(workspace || '.', 'UnityProject', 'Assets', 'Game', 'Resources', 'survivor-content.json')
const params = JSON.parse(process.env.GH_MODULE_PARAMS || '{}')
const content = JSON.parse(fs.readFileSync(contentFile, 'utf8'))

test('poison-shroom: content is still valid after installing the module', () => {
  const result = parseSurvivorContent(fs.readFileSync(contentFile, 'utf8'))
  assert.equal(result.valid, true, JSON.stringify(result.errors))
})

test('poison-shroom: 新敌人「毒蘑菇」按参数写进了 enemies', () => {
  const enemy = content.enemies.find(e => e.id === 'poison-shroom')
  assert.ok(enemy, '缺少敌人 poison-shroom')
  assert.equal(enemy.name, '毒蘑菇')
  assert.equal(enemy.hp, params.hp)
  assert.equal(enemy.speed, params.speed)
  assert.equal(enemy.xp, 5)
  assert.match(enemy.color, /^#[0-9a-fA-F]{6}$/)
})

test('poison-shroom: 新增一波毒蘑菇，时间落在 1:30–3:30 且在总时长内', () => {
  const duration = content.run.durationSeconds
  const waves = content.waves.filter(w => w.enemyId === 'poison-shroom')
  assert.equal(waves.length, 1, '应该正好有一波毒蘑菇')
  const wave = waves[0]
  assert.equal(wave.startSecond, 90)
  assert.equal(wave.endSecond, 210)
  assert.ok(wave.endSecond <= duration)
  assert.ok(wave.spawnInterval > 0 && wave.spawnInterval <= 10)
  assert.ok(wave.count >= 1 && wave.count <= 20)
})
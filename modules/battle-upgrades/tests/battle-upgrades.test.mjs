import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { parseSurvivorContent } from '../../../lib/survivor-content.mjs'

const workspace = process.env.GH_MODULE_WORKSPACE
const contentFile = process.env.GH_MODULE_CONTENT || path.join(workspace || '.', 'UnityProject', 'Assets', 'Game', 'Resources', 'survivor-content.json')
const params = JSON.parse(process.env.GH_MODULE_PARAMS || '{}')
const content = JSON.parse(fs.readFileSync(contentFile, 'utf8'))
const pct = value => `${Math.round(value * 100)}%`

test('battle-upgrades: content is still valid after installing the module', () => {
  const result = parseSurvivorContent(fs.readFileSync(contentFile, 'utf8'))
  assert.equal(result.valid, true, JSON.stringify(result.errors))
})

test('battle-upgrades: 「越战越勇」按参数写成所有武器伤害加成', () => {
  const upgrade = content.upgrades.find(u => u.id === 'rage')
  assert.ok(upgrade, '缺少升级 rage')
  assert.equal(upgrade.name, '越战越勇')
  assert.equal(upgrade.kind, 'damage_pct')
  assert.equal(upgrade.value, params.damage_pct)
  assert.equal(upgrade.description, `所有武器伤害 +${pct(params.damage_pct)}`)
})

test('battle-upgrades: 「疾风步」按参数写成移速加成', () => {
  const upgrade = content.upgrades.find(u => u.id === 'wind-step')
  assert.ok(upgrade, '缺少升级 wind-step')
  assert.equal(upgrade.name, '疾风步')
  assert.equal(upgrade.kind, 'speed_pct')
  assert.equal(upgrade.value, params.speed_pct)
  assert.equal(upgrade.description, `移动速度 +${pct(params.speed_pct)}`)
})
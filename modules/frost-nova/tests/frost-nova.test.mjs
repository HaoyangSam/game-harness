import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { parseSurvivorContent } from '../../../lib/survivor-content.mjs'

const workspace = process.env.GH_MODULE_WORKSPACE
const contentFile = process.env.GH_MODULE_CONTENT || path.join(workspace || '.', 'UnityProject', 'Assets', 'Game', 'Resources', 'survivor-content.json')
const params = JSON.parse(process.env.GH_MODULE_PARAMS || '{}')
const content = JSON.parse(fs.readFileSync(contentFile, 'utf8'))

test('frost-nova: content is still valid after installing the module', () => {
  const result = parseSurvivorContent(fs.readFileSync(contentFile, 'utf8'))
  assert.equal(result.valid, true, JSON.stringify(result.errors))
})

test('frost-nova: 新武器「霜冻新星」按参数写进了 weapons', () => {
  const weapon = content.weapons.find(w => w.id === 'frost-nova')
  assert.ok(weapon, '缺少武器 frost-nova')
  assert.equal(weapon.name, '霜冻新星')
  assert.equal(weapon.damage, params.damage)
  assert.equal(weapon.count, params.count)
  assert.equal(weapon.pierce, params.pierce)
  assert.equal(weapon.spreadDegrees, 46)
  assert.ok(weapon.count >= 2, '霜冻新星应该是多发扇形武器')
})

test('frost-nova: 升级三选一里有解锁它的选项，文案和参数一致', () => {
  const upgrade = content.upgrades.find(u => u.id === 'unlock-frost-nova')
  assert.ok(upgrade, '缺少解锁升级 unlock-frost-nova')
  assert.equal(upgrade.kind, 'weapon')
  assert.equal(upgrade.value, 0)
  assert.equal(upgrade.weaponId, 'frost-nova')
  assert.ok(upgrade.description.includes(`${params.count} 发`), upgrade.description)
  assert.ok(upgrade.description.includes(`${params.pierce} 只怪`), upgrade.description)
})
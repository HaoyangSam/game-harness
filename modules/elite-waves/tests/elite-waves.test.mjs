import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { parseSurvivorContent } from '../../../lib/survivor-content.mjs'

const workspace = process.env.GH_MODULE_WORKSPACE
const contentFile = process.env.GH_MODULE_CONTENT || path.join(workspace || '.', 'UnityProject', 'Assets', 'Game', 'Resources', 'survivor-content.json')
const params = JSON.parse(process.env.GH_MODULE_PARAMS || '{}')
const content = JSON.parse(fs.readFileSync(contentFile, 'utf8'))

test('elite-waves: content is still valid after installing the module', () => {
  const result = parseSurvivorContent(fs.readFileSync(contentFile, 'utf8'))
  assert.equal(result.valid, true, JSON.stringify(result.errors))
})

test('elite-waves: 追加了三波 2:30 之后开始、总时长内结束的精英波', () => {
  const duration = content.run.durationSeconds
  const elite = [150, 185, 225].map(start => content.waves.find(w => w.startSecond === start && w.enemyId !== undefined && [185, 225, 299].includes(w.endSecond)))
  assert.ok(elite.every(Boolean), '缺少追加的三波精英波：' + JSON.stringify(elite))
  const [first, second, third] = elite
  assert.equal(first.startSecond, 150)
  assert.equal(first.endSecond, 185)
  assert.equal(first.enemyId, 'brute')
  assert.equal(first.hpScale, params.hp_scale)
  assert.equal(second.enemyId, 'bat')
  assert.equal(second.count, 2)
  assert.equal(third.enemyId, 'brute')
  for (const wave of elite) {
    assert.ok(wave.endSecond > wave.startSecond)
    assert.ok(wave.endSecond <= duration)
    assert.ok(content.enemies.some(e => e.id === wave.enemyId), '波次引用了不存在的敌人：' + wave.enemyId)
  }
})
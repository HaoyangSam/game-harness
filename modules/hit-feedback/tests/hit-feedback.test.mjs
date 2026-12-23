import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { parseSurvivorContent } from '../../../lib/survivor-content.mjs'

const workspace = process.env.GH_MODULE_WORKSPACE
const contentFile = process.env.GH_MODULE_CONTENT || path.join(workspace || '.', 'UnityProject', 'Assets', 'Game', 'Resources', 'survivor-content.json')
const params = JSON.parse(process.env.GH_MODULE_PARAMS || '{}')
const content = JSON.parse(fs.readFileSync(contentFile, 'utf8'))

test('hit-feedback: content is still valid after installing the module', () => {
  const result = parseSurvivorContent(fs.readFileSync(contentFile, 'utf8'))
  assert.equal(result.valid, true, JSON.stringify(result.errors))
})

test('hit-feedback: 受击红屏与震屏按参数写进 fx', () => {
  assert.ok(content.fx && typeof content.fx === 'object', '缺少可选 fx 段')
  assert.equal(content.fx.hitFlash, params.hit_flash)
  assert.equal(content.fx.shake, params.shake)
  assert.ok(content.fx.hitFlash > 0 && content.fx.hitFlash <= 1)
  assert.ok(content.fx.shake > 0 && content.fx.shake <= 1)
})

test('hit-feedback: 提示音开关和音量按参数写进 fx', () => {
  assert.equal(content.fx.sound, params.sound)
  assert.equal(content.fx.volume, params.volume)
  assert.equal(typeof content.fx.sound, 'boolean')
  assert.ok(content.fx.volume >= 0 && content.fx.volume <= 1)
})
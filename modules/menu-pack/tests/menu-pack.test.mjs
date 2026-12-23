import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { parseSurvivorContent } from '../../../lib/survivor-content.mjs'

const workspace = process.env.GH_MODULE_WORKSPACE
const contentFile = process.env.GH_MODULE_CONTENT || path.join(workspace || '.', 'UnityProject', 'Assets', 'Game', 'Resources', 'survivor-content.json')
const params = JSON.parse(process.env.GH_MODULE_PARAMS || '{}')
const content = JSON.parse(fs.readFileSync(contentFile, 'utf8'))

test('menu-pack: content is still valid after installing the module', () => {
  const result = parseSurvivorContent(fs.readFileSync(contentFile, 'utf8'))
  assert.equal(result.valid, true, JSON.stringify(result.errors))
})

test('menu-pack: 开始界面标题和提示按参数写进 ui', () => {
  assert.ok(content.ui && typeof content.ui === 'object', '缺少可选 ui 段')
  assert.equal(content.ui.title, params.game_title)
  assert.ok(content.ui.startHint.includes('开始'), content.ui.startHint)
  assert.ok(Array.isArray(content.ui.tips) && content.ui.tips.length === 3)
  for (const tip of content.ui.tips) assert.ok(typeof tip === 'string' && tip.trim().length > 0)
})

test('menu-pack: 胜利/失败界面和再来一局按钮文案齐全', () => {
  assert.equal(content.ui.winTitle, '守住了！')
  assert.equal(content.ui.loseTitle, '倒下了')
  assert.ok(content.ui.winHint.includes('再来一局'))
  assert.ok(content.ui.loseHint.includes('再战一局'))
  assert.equal(content.ui.restartLabel, '再来一局')
})
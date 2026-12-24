import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const moduleDir = path.resolve(here, '..')
const manifest = JSON.parse(fs.readFileSync(path.join(moduleDir, 'module.json'), 'utf8'))
const workspace = process.env.GH_MODULE_WORKSPACE
const params = JSON.parse(process.env.GH_MODULE_PARAMS || '{}')
const n = params.n ?? manifest.paramsSchema.properties.n.default
const effect = manifest.effects.find(item => item.op === 'patch_text')
const renderedFind = effect.find
const renderedReplace = effect.replace.replace(/\{\{n\}\}/g, String(n))

function countOccurrences(haystack, needle) {
  let count = 0
  let index = 0
  while ((index = haystack.indexOf(needle, index)) !== -1) {
    count += 1
    index += needle.length
  }
  return count
}

test('survivor-kill-heal: module contract is code/patch_text with n 10-100 default 25', () => {
  assert.equal(manifest.kind, 'code')
  assert.equal(manifest.applies_to.template, 'survivor')
  assert.equal(effect.op, 'patch_text')
  assert.equal(effect.file, 'UnityProject/Assets/Game/Runtime/SurvivorRun.cs')
  assert.equal(manifest.paramsSchema.properties.n.type, 'integer')
  assert.equal(manifest.paramsSchema.properties.n.minimum, 10)
  assert.equal(manifest.paramsSchema.properties.n.maximum, 100)
  assert.equal(manifest.paramsSchema.properties.n.default, 25)
  assert.ok(Number.isInteger(n) && n >= 10 && n <= 100, `渲染用的 n 不合法：${n}`)
  assert.equal(effect.replace.includes('{{n}}'), true, 'patch_text.replace 应带 {{n}} 占位符，卸载时才能按实际参数反向替换')
})

test('survivor-kill-heal: anchor hits exactly once in the template source copy', () => {
  const templateFile = path.resolve(moduleDir, '..', '..', 'templates', 'survivor-slice', 'Assets', 'Game', 'Runtime', 'SurvivorRun.cs')
  assert.ok(fs.existsSync(templateFile), `找不到模板源码：${templateFile}`)
  const templateCopy = fs.readFileSync(templateFile, 'utf8')
  assert.equal(countOccurrences(templateCopy, renderedFind), 1, '锚点在模板副本里必须恰好出现 1 次')
  const patchedCopy = templateCopy.replace(renderedFind, renderedReplace)
  assert.notEqual(patchedCopy, templateCopy)
  assert.equal(countOccurrences(patchedCopy, renderedReplace), 1, '替换后在模板副本里应命中 1 次')
  assert.ok(patchedCopy.includes(`if (Kills % ${n} == 0)`), 'patch_text 应把 n 渲染进 C# 条件')
  assert.ok(patchedCopy.includes('Hp = Math.Min(MaxHp, Hp + 1);'), 'patch_text 应插入回血结算')
  assert.equal(patchedCopy.includes('{{n}}'), false)
})

test('survivor-kill-heal: installed workspace source contains rendered n and no leftover placeholder', () => {
  assert.ok(workspace, '缺少 GH_MODULE_WORKSPACE')
  const installedFile = path.join(workspace, 'UnityProject', 'Assets', 'Game', 'Runtime', 'SurvivorRun.cs')
  const installed = fs.readFileSync(installedFile, 'utf8')
  assert.equal(countOccurrences(installed, renderedReplace), 1, '安装后的源码应包含恰好 1 次渲染后的补丁')
  assert.equal(installed.includes('{{n}}'), false, '安装后的源码不应残留占位符')
  assert.ok(installed.includes(`if (Kills % ${n} == 0)`))
})
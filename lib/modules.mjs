/**
 * 第 7 步：模块化（面向小白：底板 = 游戏版本，模块 = 模组，整合包 = 底板 + 模块清单，快照 = 存档）。
 *
 * 契约：仓库 modules/<id>/module.json，字段 {id, name, description, kind, applies_to, version,
 *   requires:{harness, template}, paramsSchema, conflicts, provides, uninstall} + effects + tests。
 * 首批 6 个模组都作用在新旗舰「割草幸存者」底板上，只改数据（Assets/Game/Resources/survivor-content.json）：
 *   - content 类：append 新武器/新敌人/新升级/新波次，并可带一条解锁升级；
 *   - look 类：merge 可选 ui（开始/结算菜单文案）或 fx（受击红屏/震屏/提示音）。
 *
 * CLI：game-harness module list|info|add|remove|configure|enable|disable
 * add 固定流水线：备份存档 → 检查能不能装 → 装进游戏 → 检查内容 → 跑模组自带检查 → 跑全套检查和打包
 *   → 记到模组清单 → 写版本摘要；任何一步失败都自动回到操作前的存档。
 * 账本：.game-harness/modules.json 记录每个已装模组的参数、追加的内容与还原所需的 undo 记录。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { GameHarnessError, readProject, resolveWorkspace } from './harness.mjs'
import { unityProjectPath, buildPresetCommand } from './engines.mjs'
import { startJob, waitForJob } from './jobs.mjs'
import { createSnapshot, restoreSnapshot, latestSnapshot } from './snapshots.mjs'
import { addVersion } from './playtests.mjs'
import { captureSurvivorShot, recordPreview } from './previews.mjs'
import { SCAFFOLD_TEMPLATES } from './scaffold.mjs'
import { SURVIVOR_CONTENT_REL, validateSurvivorContent, stringifySurvivorContent } from './survivor-content.mjs'

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const MODULES_DIR = path.join(PACKAGE_ROOT, 'modules')
export const MODULE_KINDS = ['rule', 'content', 'look', 'code']
export const MODULE_LEDGER_REL = path.join('.game-harness', 'modules.json')
export const MODULE_LEDGER_SCHEMA = 1
const MODULE_REQUIRED_FIELDS = ['id', 'name', 'description', 'kind', 'applies_to', 'version', 'requires', 'paramsSchema', 'conflicts', 'provides', 'uninstall']
const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,39}$/
const KIND_LABELS = { rule: '规则', content: '内容', look: '外观/反馈', code: '代码' }
const CODE_EFFECT_OPS = ['write_file', 'patch_text']
const CODE_TARGET_PREFIX = 'UnityProject/Assets/Game/'
const CODE_ALLOWED_EXTS = new Set(['.cs', '.json', '.txt'])
const TEMPLATE_LABELS = {
  survivor: '割草幸存者',
  tower: '塔防切片（tower）',
  grid: '格子肉鸽（grid）',
  rollball: '3D 物理跑球（rollball）',
}

function templateLabel(template) {
  return TEMPLATE_LABELS[template] || template
}

function invalid(message) {
  return new GameHarnessError(message, 'INVALID_INPUT')
}

function errText(error) {
  return error && error.message ? error.message : String(error)
}

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function has(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key)
}

function nowIso() {
  return new Date().toISOString()
}

// ---------- 版本号比较 ----------

export function compareSemver(a, b) {
  const pa = String(a || '0').split('.').map(part => Number.parseInt(part, 10) || 0)
  const pb = String(b || '0').split('.').map(part => Number.parseInt(part, 10) || 0)
  const len = Math.max(pa.length, pb.length, 3)
  for (let i = 0; i < len; i += 1) {
    const x = pa[i] || 0
    const y = pb[i] || 0
    if (x !== y) return x > y ? 1 : -1
  }
  return 0
}

/** 解析 ">=0.7.23" 这种最低版本写法；也接受裸版本号（等价 >=）。 */
function parseMinVersion(spec) {
  if (typeof spec !== 'string' || !spec.trim()) return null
  const m = /^\s*(>=)?\s*(\d+(?:\.\d+)*)\s*$/.exec(spec)
  if (!m) return null
  return m[2]
}

// ---------- 代码型模组路径与效果 ----------

function normalizeRelPath(value) {
  return String(value || '').replace(/\\/g, '/').replace(/^\.\//, '')
}

function relativePathError(value) {
  if (typeof value !== 'string' || !value.trim()) return '不能为空'
  const norm = normalizeRelPath(value)
  if (path.posix.isAbsolute(norm) || /^[a-zA-Z]:/.test(norm)) return '必须是相对路径（不能是绝对路径）'
  if (/[:*?"<>|]/.test(norm)) return '包含非法字符'
  for (const seg of norm.split('/')) {
    if (!seg || seg === '.' || seg === '..') return '不能包含空路径段、. 或 ..'
  }
  return null
}

function codeTargetPathError(value, label) {
  const relErr = relativePathError(value)
  if (relErr) return `${label} ${relErr}`
  const norm = normalizeRelPath(value)
  if (!norm.startsWith(CODE_TARGET_PREFIX) || norm.length <= CODE_TARGET_PREFIX.length) return `${label} 只能指向 ${CODE_TARGET_PREFIX} 下（当前 ${value}）`
  const ext = path.posix.extname(norm).toLowerCase()
  if (!CODE_ALLOWED_EXTS.has(ext)) return `${label} 扩展名只能是 .cs / .json / .txt（当前 ${value}）`
  return null
}

function isCodeEffect(effect) {
  return isObject(effect) && CODE_EFFECT_OPS.includes(effect.op)
}

function codeEffectTarget(effect) {
  if (!isObject(effect)) return ''
  return normalizeRelPath(effect.op === 'write_file' ? effect.to : effect.file)
}

function workspaceRelPath(ws, rel) {
  const norm = normalizeRelPath(rel)
  const err = relativePathError(norm)
  if (err) throw invalid(`路径无效：${rel}（${err}）`)
  const abs = path.resolve(ws, ...norm.split('/'))
  const root = path.resolve(ws)
  if (abs !== root && !abs.startsWith(root + path.sep)) throw invalid(`路径越出工作区：${rel}`)
  return abs
}

// ---------- 模组清单（仓库 modules/） ----------

export function validateModuleManifest(manifest, dirName = '') {
  const errors = []
  if (!isObject(manifest)) return ['module.json 必须是 JSON 对象']
  for (const field of MODULE_REQUIRED_FIELDS) {
    if (!has(manifest, field)) errors.push(`缺少必填字段：${field}`)
  }
  if (has(manifest, 'id')) {
    if (typeof manifest.id !== 'string' || !ID_PATTERN.test(manifest.id)) errors.push(`id 必须匹配 ^[a-z0-9][a-z0-9-]{0,39}$（当前 ${JSON.stringify(manifest.id)}）`)
    else if (dirName && manifest.id !== dirName) errors.push(`id 必须和目录名一致（目录 ${dirName}，声明 ${manifest.id}）`)
  }
  if (has(manifest, 'name') && (typeof manifest.name !== 'string' || !manifest.name.trim() || manifest.name.length > 30)) errors.push('name 必须是 1–30 字的字符串')
  if (has(manifest, 'description') && (typeof manifest.description !== 'string' || !manifest.description.trim() || manifest.description.length > 120)) errors.push('description 必须是 1–120 字的字符串')
  if (has(manifest, 'kind') && !MODULE_KINDS.includes(manifest.kind)) errors.push(`kind 只能是 ${MODULE_KINDS.join(' / ')}（当前 ${JSON.stringify(manifest.kind)}）`)
  if (has(manifest, 'version') && (typeof manifest.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(manifest.version))) errors.push('version 必须是 x.y.z（当前 ' + JSON.stringify(manifest.version) + '）')
  if (has(manifest, 'applies_to')) {
    const at = manifest.applies_to
    if (!isObject(at) || !(typeof at.template === 'string' || (Array.isArray(at.template) && at.template.every(t => typeof t === 'string')))) {
      errors.push('applies_to 必须是 { template: "底板id" } 或 { template: ["底板id", ...] }')
    }
  }
  if (has(manifest, 'requires')) {
    const req = manifest.requires
    if (!isObject(req) || typeof req.harness !== 'string' || typeof req.template !== 'string') errors.push('requires 必须包含字符串字段 harness 与 template（如 ">=0.7.23"）')
    else {
      if (!parseMinVersion(req.harness)) errors.push(`requires.harness 写法无效：${req.harness}（示例 ">=0.7.23"）`)
      if (!parseMinVersion(req.template)) errors.push(`requires.template 写法无效：${req.template}（示例 ">=1.0.0"）`)
    }
  }
  if (has(manifest, 'paramsSchema') && !isObject(manifest.paramsSchema)) errors.push('paramsSchema 必须是对象')
  if (has(manifest, 'conflicts') && !Array.isArray(manifest.conflicts)) errors.push('conflicts 必须是数组')
  if (has(manifest, 'provides') && (!Array.isArray(manifest.provides) || manifest.provides.some(item => typeof item !== 'string' || !item.trim()))) errors.push('provides 必须是字符串数组')
  if (has(manifest, 'uninstall') && (!isObject(manifest.uninstall) || typeof manifest.uninstall.strategy !== 'string')) errors.push('uninstall 必须是 { strategy: "reverse-effects", note: "..." }')
  if (has(manifest, 'effects')) {
    if (!Array.isArray(manifest.effects)) errors.push('effects 必须是数组')
    else {
      manifest.effects.forEach((effect, index) => {
        if (!isObject(effect) || typeof effect.op !== 'string') {
          errors.push(`effects[${index}] 必须是带 op 的对象`)
          return
        }
        if (effect.op === 'append' || effect.op === 'merge') {
          if (typeof effect.path !== 'string') errors.push(`effects[${index}]（${effect.op}）缺少字符串 path`)
          else if (!has(effect, 'value')) errors.push(`effects[${index}] 缺少 value`)
          return
        }
        if (effect.op === 'write_file') {
          const fromErr = relativePathError(effect.from)
          if (fromErr) errors.push(`effects[${index}].from ${fromErr}`)
          const toErr = codeTargetPathError(effect.to, `effects[${index}].to`)
          if (toErr) errors.push(toErr)
          return
        }
        if (effect.op === 'patch_text') {
          const fileErr = codeTargetPathError(effect.file, `effects[${index}].file`)
          if (fileErr) errors.push(fileErr)
          if (typeof effect.find !== 'string' || effect.find.length === 0) errors.push(`effects[${index}].find 必须是非空字符串`)
          if (typeof effect.replace !== 'string' || effect.replace.length === 0) errors.push(`effects[${index}].replace 必须是非空字符串`)
          else if (effect.find === effect.replace) errors.push(`effects[${index}] replace 和 find 相同，替换后内容不会变化`)
          return
        }
        errors.push(`effects[${index}].op 不支持：${effect.op}（支持 append / merge / write_file / patch_text）`)
      })
      const hasCodeEffect = manifest.effects.some(isCodeEffect)
      if (hasCodeEffect && manifest.kind !== 'code') errors.push('write_file / patch_text 只能用于 kind 为 "code" 的模组')
    }
  }
  if (has(manifest, 'tests') && (!Array.isArray(manifest.tests) || manifest.tests.some(item => typeof item !== 'string' || !item.trim()))) errors.push('tests 必须是相对路径字符串数组')
  if (has(manifest, 'versionSummary')) {
    if (!Array.isArray(manifest.versionSummary) || manifest.versionSummary.length < 1 || manifest.versionSummary.length > 3 || manifest.versionSummary.some(item => typeof item !== 'string' || !item.trim())) {
      errors.push('versionSummary 必须是 1–3 条人话字符串')
    }
  }
  return errors
}

/** 读取仓库 modules/ 下所有模组（按 id 排序）；返回 Map<id, {id, dir, manifest}>。 */
export function loadModuleCatalog(root = MODULES_DIR) {
  const catalog = new Map()
  if (!fs.existsSync(root)) return catalog
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const dir = path.join(root, entry.name)
    const file = path.join(dir, 'module.json')
    if (!fs.existsSync(file)) continue
    let manifest
    try {
      manifest = JSON.parse(fs.readFileSync(file, 'utf8'))
    } catch (error) {
      throw new GameHarnessError(`模组清单损坏：${file}（${error.message}）`, 'CORRUPT')
    }
    const errors = validateModuleManifest(manifest, entry.name)
    if (errors.length) throw new GameHarnessError(`模组 ${entry.name} 的 module.json 不合法：${errors.join('；')}`, 'MODULE_MANIFEST_INVALID')
    catalog.set(manifest.id, { id: manifest.id, dir, manifest })
  }
  return catalog
}

export function getModule(catalog, id) {
  const mod = catalog.get(id)
  if (!mod) {
    throw new GameHarnessError(`找不到模组：${id || '（没写 id）'}。可选：${[...catalog.keys()].join(' / ')}（运行 game-harness module list 看全部）`, 'MODULE_NOT_FOUND')
  }
  return mod
}

function moduleTemplates(manifest) {
  const tpl = manifest.applies_to?.template
  if (Array.isArray(tpl)) return tpl
  return typeof tpl === 'string' ? [tpl] : []
}

// ---------- 项目底账：账本 modules.json ----------

export function moduleLedgerFile(workspace) {
  return path.join(resolveWorkspace(workspace), MODULE_LEDGER_REL)
}

export function readModuleLedger(workspace) {
  const file = moduleLedgerFile(workspace)
  if (!fs.existsSync(file)) return { schema: MODULE_LEDGER_SCHEMA, updated_at: null, modules: [] }
  let data
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (error) {
    throw new GameHarnessError(`模组清单损坏：${file}（${error.message}）`, 'CORRUPT')
  }
  if (!isObject(data) || !Array.isArray(data.modules)) throw new GameHarnessError('modules.json 格式无效', 'CORRUPT')
  data.schema = MODULE_LEDGER_SCHEMA
  return data
}

function writeModuleLedger(workspace, ledger) {
  const file = moduleLedgerFile(workspace)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  ledger.schema = MODULE_LEDGER_SCHEMA
  ledger.updated_at = nowIso()
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`
  fs.writeFileSync(tmp, `${JSON.stringify(ledger, null, 2)}\n`, 'utf8')
  fs.renameSync(tmp, file)
}

function findLedgerEntry(ledger, id) {
  return ledger.modules.find(item => item.id === id) || null
}

// ---------- 底板识别 ----------

/** 看 UnityProject 里存在哪个模板的 marker 文件，返回模板 id（survivor / grid / rollball）或 null。 */
export function detectWorkspaceTemplate(workspace, project = null) {
  const ws = resolveWorkspace(workspace)
  const proj = project || readProject(ws)
  const unityProject = unityProjectPath(proj, ws)
  for (const [key, tpl] of Object.entries(SCAFFOLD_TEMPLATES)) {
    if (fs.existsSync(path.join(unityProject, tpl.marker))) return key
  }
  return null
}

function readRuntimeManifest() {
  try {
    return JSON.parse(fs.readFileSync(path.join(PACKAGE_ROOT, 'runtime', 'manifest.json'), 'utf8'))
  } catch {
    return null
  }
}

function templateVersionFromManifest(manifest, templateId) {
  const item = manifest?.templates?.items?.find(t => t.id === templateId)
  return item?.version || null
}

// ---------- 参数校验与占位符 ----------

export function validateModuleParams(manifest, rawParams = {}) {
  const schema = manifest.paramsSchema || { type: 'object', properties: {} }
  const props = schema.properties || {}
  const params = isObject(rawParams) ? rawParams : null
  if (!params) throw invalid('模组参数必须是一个 JSON 对象，例如 {"damage": 12}')
  const additional = schema.additionalProperties !== false
  for (const key of Object.keys(params)) {
    if (!has(props, key)) {
      if (!additional) throw invalid(`不认识的参数：${key}（这个模组可调的参数：${Object.keys(props).join(' / ') || '无'}）`)
    }
  }
  const required = Array.isArray(schema.required) ? schema.required : []
  for (const key of required) {
    if (!has(params, key) && !has(props[key] || {}, 'default')) throw invalid(`缺少必填参数：${key}`)
  }
  const out = {}
  for (const [key, prop] of Object.entries(props)) {
    const provided = has(params, key)
    const value = provided ? params[key] : prop.default
    if (value === undefined) continue
    if (!checkParamValue(value, prop, `参数 ${key}`)) throw invalid(`参数 ${key} 不符合要求`)
    out[key] = value
  }
  return out
}

function checkParamValue(value, prop, label) {
  const type = prop.type || 'string'
  if (type === 'integer' || type === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) throw invalid(`${label} 必须是数字（当前 ${JSON.stringify(value)}）`)
    if (type === 'integer' && !Number.isInteger(value)) throw invalid(`${label} 必须是整数（当前 ${value}）`)
    if (typeof prop.minimum === 'number' && value < prop.minimum) throw invalid(`${label} 不能小于 ${prop.minimum}（当前 ${value}）`)
    if (typeof prop.maximum === 'number' && value > prop.maximum) throw invalid(`${label} 不能大于 ${prop.maximum}（当前 ${value}）`)
  } else if (type === 'string') {
    if (typeof value !== 'string') throw invalid(`${label} 必须是字符串（当前 ${JSON.stringify(value)}）`)
    if (value.trim().length < 1) throw invalid(`${label} 不能为空`)
    if (typeof prop.maxLength === 'number' && value.length > prop.maxLength) throw invalid(`${label} 过长（上限 ${prop.maxLength} 字符）`)
  } else if (type === 'boolean') {
    if (typeof value !== 'boolean') throw invalid(`${label} 必须是 true 或 false（当前 ${JSON.stringify(value)}）`)
  } else {
    throw invalid(`不支持的参数类型：${type}`)
  }
  if (Array.isArray(prop.enum) && !prop.enum.includes(value)) throw invalid(`${label} 只能是 ${prop.enum.join(' / ')} 之一（当前 ${JSON.stringify(value)}）`)
  return true
}

function substituteText(text, params) {
  return text.replace(/\{\{(\w+)\}\}/g, (_, name) => {
    if (!has(params, name)) throw invalid(`模组文案引用了不存在的参数：${name}`)
    const value = params[name]
    if (name.endsWith('_pct') && typeof value === 'number') return `${Math.round(value * 100)}%`
    return String(value)
  })
}

export function resolveModuleValue(value, params) {
  if (Array.isArray(value)) return value.map(item => resolveModuleValue(item, params))
  if (isObject(value)) {
    if (typeof value.$param === 'string') {
      if (!has(params, value.$param)) throw invalid(`模组效果引用了不存在的参数：${value.$param}`)
      return clone(params[value.$param])
    }
    const out = {}
    for (const [key, item] of Object.entries(value)) out[key] = resolveModuleValue(item, params)
    return out
  }
  if (typeof value === 'string') return substituteText(value, params)
  return value
}

// ---------- 效果应用与还原 ----------

/**
 * 把模组 effects 应用到内容对象（不写盘）。返回 { content, undo, changes }。
 * undo 记录足以把内容精确还原：追加的条目按 id 或整条相等删除；merge 的段保留合并前的原值。
 */
export function applyModuleEffects(content, manifest, params) {
  const next = clone(content)
  const undo = []
  const changes = []
  const effects = Array.isArray(manifest.effects) ? manifest.effects : []
  for (const effect of effects) {
    if (isCodeEffect(effect)) continue
    if (effect.op === 'append') {
      const p = effect.path
      if (!Array.isArray(next[p])) throw new GameHarnessError(`模组效果无效：${p} 不是数组，不能追加`, 'MODULE_EFFECT_INVALID')
      const raw = Array.isArray(effect.value) ? effect.value : [effect.value]
      const values = raw.map(item => resolveModuleValue(item, params))
      for (const item of values) {
        if (isObject(item) && typeof item.id === 'string' && next[p].some(x => isObject(x) && x.id === item.id)) {
          throw new GameHarnessError(`模组冲突：${p} 里已经有 id ${item.id}`, 'MODULE_CONFLICT')
        }
        next[p].push(item)
      }
      const ids = values.filter(item => isObject(item) && typeof item.id === 'string').map(item => item.id)
      undo.push({ op: 'remove-values', path: p, ids, values })
      changes.push(`${p} +${values.length}${ids.length ? `（${ids.join(', ')}）` : ''}`)
    } else if (effect.op === 'merge') {
      const p = effect.path
      const resolved = resolveModuleValue(effect.value, params)
      if (!isObject(resolved)) throw new GameHarnessError(`模组效果无效：merge 的 value 必须是对象（${p}）`, 'MODULE_EFFECT_INVALID')
      const existed = isObject(next[p])
      const before = existed ? clone(next[p]) : null
      next[p] = { ...(existed ? next[p] : {}), ...resolved }
      undo.push({ op: 'restore', path: [p], existed, before })
      changes.push(`${p} 写入 ${Object.keys(resolved).join(' / ')}`)
    } else {
      throw new GameHarnessError(`模组效果无效：不支持 ${effect.op}`, 'MODULE_EFFECT_INVALID')
    }
  }
  return { content: next, undo, changes }
}

/** 按账本里的 undo 记录把内容还原；返回 { content, notes }。 */
export function undoModuleEffects(content, undoList) {
  const next = clone(content)
  const notes = []
  for (const item of [...(undoList || [])].reverse()) {
    if (item.op === 'remove-values') {
      const arr = next[item.path]
      if (!Array.isArray(arr)) {
        notes.push(`${item.path} 不存在，跳过还原`)
        continue
      }
      const values = Array.isArray(item.values) ? item.values : []
      const loose = new Set()
      for (const id of item.ids || []) {
        const index = next[item.path].findIndex(x => isObject(x) && x.id === id)
        if (index >= 0) next[item.path].splice(index, 1)
        else notes.push(`${item.path} 里没找到 id ${id}（可能已被手动改掉）`)
      }
      for (let i = 0; i < values.length; i += 1) {
        if (isObject(values[i]) && typeof values[i].id === 'string') continue
        const target = JSON.stringify(values[i])
        const index = next[item.path].findIndex(x => JSON.stringify(x) === target)
        if (index >= 0) next[item.path].splice(index, 1)
        else if (!loose.has(target)) {
          loose.add(target)
          notes.push(`${item.path} 里没找到要还回去的那一条（可能已被手动改掉）`)
        }
      }
    } else if (item.op === 'restore') {
      const segs = Array.isArray(item.path) ? item.path : String(item.path).split('.')
      let parent = next
      for (let i = 0; i < segs.length - 1; i += 1) parent = parent[segs[i]]
      const last = segs[segs.length - 1]
      if (item.existed) parent[last] = clone(item.before)
      else delete parent[last]
    }
  }
  return { content: next, notes }
}

function countOccurrences(haystack, needle) {
  if (!needle) return 0
  let count = 0
  let index = 0
  while ((index = haystack.indexOf(needle, index)) !== -1) {
    count += 1
    index += needle.length
  }
  return count
}

/** 把账本 undo 拆成内容类（append/merge）和代码类（delete-file/reverse-patch）两条流。 */
export function splitModuleUndo(undoList = []) {
  const contentUndo = []
  const codeUndo = []
  for (const item of undoList || []) {
    if (isObject(item) && (item.op === 'delete-file' || item.op === 'reverse-patch')) codeUndo.push(item)
    else contentUndo.push(item)
  }
  return { contentUndo, codeUndo }
}

/**
 * 应用代码型模组的效果（write_file / patch_text）到工作区文件。
 * 先全部预检（目标存在、锚点次数、替换是否有变化），再一次性写盘。
 * 返回 { undo, changes, files }；任何检查失败 throw GameHarnessError。
 */
export function applyCodeEffects(workspace, mod, params = {}) {
  const ws = resolveWorkspace(workspace)
  const manifest = mod?.manifest || mod
  const modDir = mod?.dir || null
  const effects = (Array.isArray(manifest?.effects) ? manifest.effects : []).filter(isCodeEffect)
  if (!effects.length) return { undo: [], changes: [], files: [] }
  if (manifest.kind !== 'code') throw new GameHarnessError('write_file / patch_text 只能用于 kind 为 "code" 的模组', 'MODULE_MANIFEST_INVALID')
  if (!modDir) throw invalid('缺少模组目录，无法读取 write_file 的 from 文件')
  const modRoot = path.resolve(modDir)
  const pending = new Map()
  const files = []
  const undo = []
  const changes = []

  for (const effect of effects) {
    if (effect.op === 'write_file') {
      const fromRel = normalizeRelPath(substituteText(effect.from, params))
      const toRel = normalizeRelPath(substituteText(effect.to, params))
      const fromErr = relativePathError(fromRel)
      if (fromErr) throw new GameHarnessError(`模组效果无效：write_file.from ${fromErr}`, 'MODULE_EFFECT_INVALID')
      const toErr = codeTargetPathError(toRel, 'write_file.to')
      if (toErr) throw new GameHarnessError(`模组效果无效：${toErr}`, 'MODULE_EFFECT_INVALID')
      if (pending.has(toRel)) throw new GameHarnessError(`模组冲突：同一个模组重复写入 ${toRel}`, 'MODULE_CONFLICT')
      const targetAbs = workspaceRelPath(ws, toRel)
      if (fs.existsSync(targetAbs)) throw new GameHarnessError(`目标文件已存在，write_file 不能覆盖：${toRel}`, 'MODULE_TARGET_EXISTS')
      const sourceAbs = path.resolve(modRoot, ...fromRel.split('/'))
      if (sourceAbs !== modRoot && !sourceAbs.startsWith(modRoot + path.sep)) throw new GameHarnessError(`模组效果无效：write_file.from 越出模组目录（${fromRel}）`, 'MODULE_EFFECT_INVALID')
      if (!fs.existsSync(sourceAbs) || !fs.statSync(sourceAbs).isFile()) throw new GameHarnessError(`找不到 write_file 的源文件：${fromRel}`, 'MODULE_EFFECT_INVALID')
      const content = substituteText(fs.readFileSync(sourceAbs, 'utf8'), params)
      pending.set(toRel, content)
      files.push(toRel)
      undo.push({ op: 'delete-file', file: toRel, module_id: manifest.id })
      changes.push(`写入 ${toRel}`)
    } else if (effect.op === 'patch_text') {
      const fileRel = normalizeRelPath(substituteText(effect.file, params))
      const fileErr = codeTargetPathError(fileRel, 'patch_text.file')
      if (fileErr) throw new GameHarnessError(`模组效果无效：${fileErr}`, 'MODULE_EFFECT_INVALID')
      const find = substituteText(effect.find, params)
      const replace = substituteText(effect.replace, params)
      if (!find) throw new GameHarnessError(`模组效果无效：patch_text.find 不能为空（${fileRel}）`, 'MODULE_EFFECT_INVALID')
      if (!replace || find === replace) throw new GameHarnessError(`模组效果无效：patch_text.replace 不能为空且必须和 find 不同（${fileRel}）`, 'MODULE_EFFECT_INVALID')
      const abs = workspaceRelPath(ws, fileRel)
      let current
      if (pending.has(fileRel)) {
        current = pending.get(fileRel)
      } else {
        if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) throw new GameHarnessError(`找不到要修改的文件：${fileRel}`, 'MODULE_EFFECT_INVALID')
        current = fs.readFileSync(abs, 'utf8')
      }
      const count = countOccurrences(current, find)
      if (count !== 1) throw new GameHarnessError(`模组效果失败：「${fileRel}」里的锚点必须恰好出现 1 次（实际 ${count} 次），没有改动文件`, 'MODULE_PATCH_ANCHOR')
      const index = current.indexOf(find)
      const next = current.slice(0, index) + replace + current.slice(index + find.length)
      if (next === current) throw new GameHarnessError(`模组效果失败：「${fileRel}」替换后内容没有变化`, 'MODULE_PATCH_NO_CHANGE')
      if (!pending.has(fileRel)) files.push(fileRel)
      pending.set(fileRel, next)
      undo.push({ op: 'reverse-patch', file: fileRel, find, replace, module_id: manifest.id })
      changes.push(`修改 ${fileRel}`)
    }
  }

  for (const rel of files) {
    const abs = workspaceRelPath(ws, rel)
    fs.mkdirSync(path.dirname(abs), { recursive: true })
    fs.writeFileSync(abs, pending.get(rel), 'utf8')
  }
  return { undo, changes, files }
}

/**
 * 逆效果卸载：删掉 write_file 写的文件；patch_text 做 replace→find 反向替换。
 * 反向串找不到（或出现多次）就报人话并回滚本次已做的撤销改动，不静默破坏文件。
 */
export function undoCodeEffects(workspace, undoList = []) {
  const ws = resolveWorkspace(workspace)
  const records = [...(undoList || [])].filter(item => isObject(item) && (item.op === 'delete-file' || item.op === 'reverse-patch'))
  if (!records.length) return []
  const backups = new Map()
  const virtual = new Map()
  const backup = (abs) => {
    if (!backups.has(abs)) backups.set(abs, fs.existsSync(abs) && fs.statSync(abs).isFile() ? fs.readFileSync(abs) : null)
  }
  try {
    for (const item of records.reverse()) {
      const rel = normalizeRelPath(item.file)
      const relErr = relativePathError(rel)
      if (relErr) throw new GameHarnessError(`卸载失败：账本里的路径无效 ${item.file}`, 'MODULE_REVERSE_PATCH_MISSING')
      const abs = workspaceRelPath(ws, rel)
      if (item.op === 'delete-file') {
        if (virtual.has(abs)) {
          backup(abs)
          if (virtual.get(abs) !== null) virtual.set(abs, null)
          continue
        }
        if (!fs.existsSync(abs)) continue
        if (!fs.statSync(abs).isFile()) throw new GameHarnessError(`卸载失败：「${rel}」不是文件，没法删除`, 'MODULE_REVERSE_PATCH_MISSING')
        backup(abs)
        virtual.set(abs, null)
      } else if (item.op === 'reverse-patch') {
        if (!fs.existsSync(abs) && !virtual.has(abs)) throw new GameHarnessError(`卸载失败：找不到文件「${rel}」（可能被外部删除或移动），没有改任何文件；请检查后手动还原。`, 'MODULE_REVERSE_PATCH_MISSING')
        if (fs.existsSync(abs) && !fs.statSync(abs).isFile()) throw new GameHarnessError(`卸载失败：「${rel}」不是普通文件，没法还原`, 'MODULE_REVERSE_PATCH_MISSING')
        backup(abs)
        const current = virtual.has(abs) ? virtual.get(abs) : fs.readFileSync(abs, 'utf8')
        if (current === null || typeof current !== 'string') throw new GameHarnessError(`卸载失败：「${rel}」已经被删掉，没法反向替换；请检查后手动还原。`, 'MODULE_REVERSE_PATCH_MISSING')
        const count = countOccurrences(current, item.replace)
        if (count !== 1) {
          const why = count === 0 ? '找不到当初替换进去的内容' : `当初替换进去的内容出现了 ${count} 次`
          throw new GameHarnessError(`卸载失败：「${rel}」里${why}（可能被外部改动过），没有改这个文件；请检查后手动还原。`, 'MODULE_REVERSE_PATCH_MISSING')
        }
        const index = current.indexOf(item.replace)
        virtual.set(abs, current.slice(0, index) + item.find + current.slice(index + item.replace.length))
      }
    }
    for (const [abs, content] of virtual) {
      if (content === null) {
        if (fs.existsSync(abs)) fs.unlinkSync(abs)
      } else {
        fs.writeFileSync(abs, content, 'utf8')
      }
    }
    return []
  } catch (error) {
    for (const [abs, data] of backups) {
      try {
        if (data === null) { if (fs.existsSync(abs)) fs.unlinkSync(abs) }
        else {
          fs.mkdirSync(path.dirname(abs), { recursive: true })
          fs.writeFileSync(abs, data)
        }
      } catch { /* 回滚尽力而为 */ }
    }
    throw error
  }
}

// ---------- 内容文件读写 ----------

function contentFilePath(ws, project) {
  return path.join(unityProjectPath(project, ws), SURVIVOR_CONTENT_REL)
}

function readContentFile(file) {
  if (!fs.existsSync(file)) throw new GameHarnessError(`找不到内容文件：${file}`, 'CONTENT_FILE_MISSING')
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (error) {
    throw new GameHarnessError(`内容文件不是有效 JSON：${error.message}`, 'CORRUPT')
  }
}

function writeContentFile(file, data) {
  fs.writeFileSync(file, stringifySurvivorContent(data), 'utf8')
}

function assertContentValid(content) {
  const result = validateSurvivorContent(content)
  if (!result.valid) {
    const detail = result.errors.slice(0, 4).map(item => `${item.path} ${item.message}`).join('；')
    throw new GameHarnessError(`内容校验没通过：${detail}`, 'CONTENT_INVALID')
  }
  return result
}

// ---------- 兼容性检查 ----------

function checkCompatible({ ws, project, template, ledger, mod, manifest, params, runtime, action }) {
  const id = manifest.id
  const templates = moduleTemplates(manifest)
  if (!template) throw new GameHarnessError('还没套用任何底板（Unity 模板），先点启动器一键准备或运行 game-harness scaffold', 'MODULE_TEMPLATE_MISSING')
  if (!templates.includes(template)) {
    throw new GameHarnessError(`这个模组只适用于${templates.map(templateLabel).join(' / ')}底板，当前底板是${templateLabel(template)}`, 'MODULE_TEMPLATE_MISMATCH')
  }
  const harnessVersion = runtime?.harness?.version || null
  const needHarness = parseMinVersion(manifest.requires.harness)
  if (harnessVersion && needHarness && compareSemver(harnessVersion, needHarness) < 0) {
    throw new GameHarnessError(`这个模组需要 Game Harness ≥ ${needHarness}，当前是 ${harnessVersion}`, 'MODULE_HARNESS_TOO_OLD')
  }
  const tplVersion = templateVersionFromManifest(runtime, template)
  const needTpl = parseMinVersion(manifest.requires.template)
  if (tplVersion && needTpl && compareSemver(tplVersion, needTpl) < 0) {
    throw new GameHarnessError(`这个模组需要底板 ≥ ${needTpl} 版本，当前底板是 ${tplVersion}`, 'MODULE_TEMPLATE_TOO_OLD')
  }
  const others = ledger.modules.filter(item => item.id !== id && item.enabled !== false)
  for (const conflictId of manifest.conflicts || []) {
    if (others.some(item => item.id === conflictId)) {
      throw new GameHarnessError(`模组冲突：这个模组和已装的「${conflictId}」不能同时使用`, 'MODULE_CONFLICT')
    }
  }
  const myCodeFiles = [...new Set((manifest.effects || []).filter(isCodeEffect).map(codeEffectTarget).filter(Boolean))]
  const catalog = loadModuleCatalog()
  for (const other of others) {
    const otherCatalog = catalog.get(other.id)
    const otherProvides = new Set([...(other.provides || []), ...((otherCatalog?.manifest?.provides) || [])])
    for (const token of manifest.provides || []) {
      if (otherProvides.has(token)) {
        throw new GameHarnessError(`模组冲突：${token} 已经由已装的「${other.id}」提供`, 'MODULE_CONFLICT')
      }
    }
    if (Array.isArray(otherCatalog?.manifest?.conflicts) && otherCatalog.manifest.conflicts.includes(id)) {
      throw new GameHarnessError(`模组冲突：已装的「${other.id}」声明和这个模组不能同时使用`, 'MODULE_CONFLICT')
    }
    if (myCodeFiles.length) {
      const otherFiles = new Set(Array.isArray(other.code_files) ? other.code_files : [])
      for (const effect of otherCatalog?.manifest?.effects || []) {
        if (isCodeEffect(effect)) otherFiles.add(codeEffectTarget(effect))
      }
      const overlap = myCodeFiles.filter(file => otherFiles.has(file))
      if (overlap.length) {
        throw new GameHarnessError(`模组冲突：文件 ${overlap.join('、')} 已经被已装的「${other.id}」占用`, 'MODULE_CONFLICT')
      }
    }
  }
  if (action !== 'add') {
    const entry = findLedgerEntry(ledger, id)
    if (!entry) throw new GameHarnessError(`模组「${id}」还没装，不能${action === 'remove' ? '卸下' : action === 'configure' ? '调参数' : action === 'enable' ? '打开' : '关掉'}`, 'MODULE_NOT_INSTALLED')
    if (action === 'enable' && entry.enabled !== false) throw new GameHarnessError(`模组「${id}」已经是打开状态`, 'MODULE_ALREADY_ENABLED')
    if (action === 'disable' && entry.enabled === false) throw new GameHarnessError(`模组「${id}」已经关掉了`, 'MODULE_ALREADY_DISABLED')
    if (action === 'configure' && entry.enabled === false) throw new GameHarnessError(`模组「${id}」现在是关掉的，先打开再调参数`, 'MODULE_DISABLED')
  } else if (findLedgerEntry(ledger, id)) {
    throw new GameHarnessError(`模组「${id}」已经装过了（要改参数用 configure，要重装先 remove）`, 'MODULE_ALREADY_INSTALLED')
  }
  if (action === 'remove' || action === 'disable') return {}
  return validateModuleParams(manifest, params)
}

// ---------- 测试与全量回归 ----------

function defaultRunModuleTests(ws, contentFile, mod, params, timeoutMs) {
  const files = Array.isArray(mod.manifest.tests) ? mod.manifest.tests : []
  if (!files.length) return { ok: true, detail: '这个模组没有自带检查（跳过）' }
  const absFiles = files.map(rel => path.resolve(mod.dir, rel))
  const missing = absFiles.filter(file => !fs.existsSync(file))
  if (missing.length) return { ok: false, detail: `找不到模组自带的检查文件：${missing.map(f => path.basename(f)).join(', ')}` }
  const started = Date.now()
  const result = spawnSync(process.execPath, ['--test', ...absFiles], {
    cwd: mod.dir,
    encoding: 'utf8',
    timeout: timeoutMs,
    windowsHide: true,
    env: {
      ...process.env,
      GH_MODULE_WORKSPACE: ws,
      GH_MODULE_CONTENT: contentFile,
      GH_MODULE_PARAMS: JSON.stringify(params || {}),
    },
  })
  const ms = Date.now() - started
  const output = `${result.stdout || ''}\n${result.stderr || ''}`
  const pass = /# pass (\d+)/.exec(output)
  const fail = /# fail (\d+)/.exec(output)
  const summary = pass ? `${pass[1]} 个通过${fail && fail[1] !== '0' ? `，${fail[1]} 个失败` : ''}` : ''
  if (result.error) return { ok: false, ms, detail: `跑模组检查出错：${result.error.message}` }
  if (result.status === 0) return { ok: true, ms, detail: `${files.length} 个检查文件全部通过${summary ? `（${summary}）` : ''}` }
  const tail = output.split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.startsWith('#')) .slice(-3).join(' | ')
  return { ok: false, ms, detail: `模组检查没通过${summary ? `（${summary}）` : ''}${tail ? `：${tail.slice(0, 300)}` : ''}` }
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

async function runFullRegression(ws, project, options, steps, timings) {
  const runPreset = options.deps?.runPreset || defaultRunPreset
  const testTimeout = options.test_timeout_ms || 240000
  const buildTimeout = options.build_timeout_ms || 300000
  let t = Date.now()
  const tests = await runPreset(ws, project, 'unity_editmode_tests', testTimeout)
  if (!tests.ok) {
    steps.push({ step: 'regression', ok: false, ms: Date.now() - t, detail: `EditMode 测试没通过：${tests.detail}` })
    return false
  }
  const build = await runPreset(ws, project, 'unity_build_windows', buildTimeout)
  if (!build.ok) {
    steps.push({ step: 'regression', ok: false, ms: Date.now() - t, detail: `打包没通过：${build.detail}` })
    return false
  }
  steps.push({ step: 'regression', ok: true, ms: Date.now() - t, detail: `EditMode 测试（${tests.detail}） + 打包（${build.detail}）都通过` })
  timings.push({ tests: tests.detail, build: build.detail })
  return true
}

// ---------- 报告与格式化 ----------

const STEP_LABELS = {
  snapshot: '备份存档',
  compat: '检查能不能装',
  install: '装进游戏',
  validate: '检查内容是否合法',
  module_tests: '跑这个模组自带的检查',
  regression: '跑全套检查和打包',
  ledger: '记到模组清单',
  version: '写版本摘要',
  rollback: '自动回退',
}

function formatModuleReport(report) {
  const verb = { add: '装模组', remove: '卸模组', configure: '调模组参数', enable: '打开模组', disable: '关掉模组' }[report.action] || report.action
  const lines = [`${verb}：${report.ok ? '成功' : '没成功'}${report.module_id ? ` · ${report.module_name || report.module_id}（${report.module_id}）` : ''}`]
  for (const step of report.steps) {
    const mark = step.skipped ? '–' : (step.ok ? '✓' : '✗')
    lines.push(`  ${mark} ${STEP_LABELS[step.step] || step.step}：${step.detail}`)
  }
  if (report.ok) {
    if (report.screenshot && report.screenshot.ok) {
      lines.push(`截图：${report.screenshot.detail}`)
    } else if (report.screenshot && report.screenshot.skipped) {
      lines.push(`截图：跳过（${report.screenshot.detail}）`)
    }
    lines.push(`已经生效。这是第 ${report.version_seq} 版；随时可以回上一版（game-harness snapshot restore ${report.before_seq}）。`)
  } else if (report.rolled_back) {
    lines.push(`已经自动回到操作前（第 ${report.before_seq} 版存档），当前内容没有变化。`)
  } else {
    lines.push('当前内容没有变化。')
  }
  return lines.join('\n')
}

// ---------- list / info ----------

function listModuleStates(ws) {
  const ledger = readModuleLedger(ws)
  const catalog = loadModuleCatalog()
  let template = null
  try { template = detectWorkspaceTemplate(ws) } catch { /* 非项目目录时只列仓库清单 */ }
  const ids = [...catalog.keys()]
  return ids.map((id) => {
    const mod = catalog.get(id)
    const entry = findLedgerEntry(ledger, id)
    return {
      id,
      name: mod.manifest.name,
      description: mod.manifest.description,
      kind: mod.manifest.kind,
      version: mod.manifest.version,
      applies_to: mod.manifest.applies_to,
      installed: !!entry,
      enabled: entry ? entry.enabled !== false : false,
      params: entry?.params || null,
      fits_template: template ? moduleTemplates(mod.manifest).includes(template) : null,
    }
  })
}

export function formatModuleList(rows) {
  const lines = ['可用模组（仓库 modules/）：', '']
  if (!rows.length) lines.push('  （还没有模组）')
  for (const row of rows) {
    const state = row.installed ? (row.enabled ? '已装' : '已停用') : '未装'
    const params = row.params && Object.keys(row.params).length ? ` · 参数 ${JSON.stringify(row.params)}` : ''
    lines.push(`  [${state}] ${row.id} · ${row.name}（${KIND_LABELS[row.kind] || row.kind} · v${row.version}）${params}`)
    lines.push(`        ${row.description}`)
  }
  lines.push('', `共 ${rows.length} 个模组。装/卸：game-harness module add|remove <id>；调参数：game-harness module configure <id> --json '<参数>'`)
  return lines.join('\n')
}

export function formatModuleInfo(mod, entry, template) {
  const m = mod.manifest
  const lines = [`模组：${m.name}（${m.id}）`, `说明：${m.description}`, `类型：${m.kind}（${KIND_LABELS[m.kind] || m.kind}） · 版本 ${m.version}`]
  const tpls = moduleTemplates(m).join(' / ')
  lines.push(`适用底板：${tpls}${template ? `（当前底板：${template}${moduleTemplates(m).includes(template) ? '，能用' : '，不匹配'}）` : ''}`)
  lines.push(`需要：Game Harness ${m.requires.harness} · 底板 ${m.requires.template}`)
  const props = m.paramsSchema?.properties || {}
  const propKeys = Object.keys(props)
  if (propKeys.length) {
    lines.push('可调参数：')
    for (const key of propKeys) {
      const p = props[key]
      const range = [typeof p.minimum === 'number' ? `≥${p.minimum}` : '', typeof p.maximum === 'number' ? `≤${p.maximum}` : ''].filter(Boolean).join(' ')
      lines.push(`  · ${key}（${p.type || 'string'}${range ? '，' + range : ''}${has(p, 'default') ? '，默认 ' + JSON.stringify(p.default) : ''}）${p.description ? ' — ' + p.description : ''}`)
    }
  } else {
    lines.push('可调参数：无')
  }
  lines.push(`提供：${(m.provides || []).join(', ') || '无'} · 冲突：${(m.conflicts || []).join(', ') || '无'}`)
  if (Array.isArray(m.effects)) lines.push(`内容改动：${m.effects.map(e => `${e.op} ${e.path || e.to || e.file}`).join('；')}`)
  lines.push(`卸载方式：${m.uninstall.strategy}${m.uninstall.note ? '（' + m.uninstall.note + '）' : ''}`)
  lines.push(`自带检查：${(m.tests || []).join(', ') || '无'}`)
  lines.push(`当前状态：${entry ? (entry.enabled === false ? '已装但停用' : '已装') + (entry.params && Object.keys(entry.params).length ? ' · 参数 ' + JSON.stringify(entry.params) : '') : '未装'}`)
  return lines.join('\n')
}

function infoSnapshot(ws, id) {
  const catalog = loadModuleCatalog()
  const mod = getModule(catalog, id)
  const ledger = readModuleLedger(ws)
  let template = null
  try { template = detectWorkspaceTemplate(ws) } catch { /* ignore */ }
  const entry = findLedgerEntry(ledger, id)
  return { template, mod, entry }
}

// ---------- 主入口 ----------

/**
 * runModule(workspace, action, args = { id, params }, options = { skipUnity, deps: { runPreset?, runModuleTests? }, test_timeout_ms?, build_timeout_ms?, version_title? })
 * 返回 report（add/remove/configure/enable/disable 失败不 throw；list/info 找不到模组会 throw）。
 */
export async function runModule(workspace, action, args = {}, options = {}) {
  const ws = resolveWorkspace(workspace)
  const catalog = loadModuleCatalog()

  if (action === 'list') {
    const rows = listModuleStates(ws)
    return { ok: true, action: 'list', modules: rows, text: formatModuleList(rows) }
  }
  if (action === 'info') {
    const { template, mod, entry } = infoSnapshot(ws, args.id)
    return {
      ok: true,
      action: 'info',
      module_id: mod.id,
      module: { ...mod.manifest, dir: mod.dir, installed: !!entry, enabled: entry ? entry.enabled !== false : false, params: entry?.params || null },
      text: formatModuleInfo(mod, entry, template),
    }
  }
  if (!['add', 'remove', 'configure', 'enable', 'disable'].includes(action)) {
    throw invalid(`不认识的模组命令：${action}。可选：list / info / add / remove / configure / enable / disable`)
  }

  const started = Date.now()
  const steps = []
  let ok = false
  let skippedUnity = false
  let rolledBack = false
  let rollbackKeptSeq = null
  const project = readProject(ws)
  const template = detectWorkspaceTemplate(ws, project)
  const mod = args.id ? getModule(catalog, args.id) : null
  if (!mod) throw invalid('没写模组 id，例如：game-harness module ' + action + ' frost-nova')
  const manifest = mod.manifest
  const report = {
    ok: false,
    action,
    module_id: mod.id,
    module_name: manifest.name,
    workspace: ws,
    before_seq: null,
    rollback_kept_seq: null,
    rolled_back: false,
    skipped_unity: false,
    version_seq: null,
    params: null,
    screenshot: null,
    steps,
    duration_ms: 0,
    text: '',
  }
  const push = (step, stepOk, detail, extra = {}) => {
    steps.push({ step, ok: stepOk, detail, ms: 0, ...extra })
  }
  const finish = (value) => {
    report.ok = value === true
    report.skipped_unity = skippedUnity
    report.duration_ms = Date.now() - started
    report.text = formatModuleReport(report)
    return report
  }
  const rollback = () => {
    const t = Date.now()
    try {
      const result = restoreSnapshot(ws, report.before_seq)
      rolledBack = true
      report.rolled_back = true
      rollbackKeptSeq = result.before ? result.before.seq : null
      report.rollback_kept_seq = rollbackKeptSeq
      steps.push({ step: 'rollback', ok: true, ms: Date.now() - t, detail: `已回到操作前（第 ${report.before_seq} 版存档）；改到一半的这一版也留了一份（第 ${rollbackKeptSeq} 版），没丢东西` })
    } catch (error) {
      steps.push({ step: 'rollback', ok: false, ms: Date.now() - t, detail: `自动回退失败：${errText(error)}。请手动运行 game-harness snapshot restore ${report.before_seq}` })
    }
    return finish(false)
  }

  const ledger = readModuleLedger(ws)
  const runtime = readRuntimeManifest()
  const contentFile = contentFilePath(ws, project)
  const isUnixLike = action === 'add' || action === 'enable' || action === 'configure'
  const verbLabel = { add: '装模组', remove: '卸模组', configure: '调参数', enable: '打开模组', disable: '关掉模组' }[action]

  // 1) 备份存档
  {
    const t = Date.now()
    const snap = createSnapshot(ws, { reason: `module:${action}:${mod.id}`, summary: `${verbLabel}：${manifest.name}` })
    report.before_seq = snap.seq
    steps.push({ step: 'snapshot', ok: true, ms: Date.now() - t, detail: `已存一份第 ${snap.seq} 版存档（${snap.file_count} 个文件）` })
  }

  // 2) 检查能不能装 + 参数
  let params
  try {
    const t = Date.now()
    const rawParams = (action === 'configure' || action === 'enable')
      ? { ...(findLedgerEntry(ledger, mod.id)?.params || {}), ...(args.params || {}) }
      : (args.params || {})
    params = checkCompatible({ ws, project, template, ledger, mod, manifest, params: rawParams, runtime, action })
    report.params = params
    const paramsNote = Object.keys(params).length ? ` · 参数 ${JSON.stringify(params)}` : ''
    steps.push({ step: 'compat', ok: true, ms: Date.now() - t, detail: `底板 ${template}、版本、冲突与参数都符合${paramsNote}` })
  } catch (error) {
    steps.push({ step: 'compat', ok: false, ms: 0, detail: errText(error) })
    return rollback()
  }

  // 3) 安装 / 卸载 / 调整 / 开关
  let content
  let undo = []
  let changes = []
  let extraNotes = []
  let codeFiles = []
  let shouldWriteContent = false
  let entry
  try {
    const t = Date.now()
    content = readContentFile(contentFile)
    const existing = findLedgerEntry(ledger, mod.id)
    const existingUndo = splitModuleUndo(existing?.undo || [])
    const hasManifestContentEffects = (manifest.effects || []).some(e => isObject(e) && (e.op === 'append' || e.op === 'merge'))
    if (isUnixLike) {
      if (action === 'configure' && existing) {
        const undone = undoModuleEffects(content, existingUndo.contentUndo)
        content = undone.content
        extraNotes.push(...undone.notes)
        if (existingUndo.codeUndo.length) extraNotes.push(...undoCodeEffects(ws, existingUndo.codeUndo))
      }
      const applied = applyModuleEffects(content, manifest, params)
      content = applied.content
      const codeApplied = applyCodeEffects(ws, mod, params)
      undo = [...applied.undo, ...codeApplied.undo]
      changes = [...applied.changes, ...codeApplied.changes]
      codeFiles = codeApplied.files
      shouldWriteContent = applied.undo.length > 0 || hasManifestContentEffects
    } else {
      if (!existing) throw new GameHarnessError(`模组「${mod.id}」还没装`, 'MODULE_NOT_INSTALLED')
      const undone = undoModuleEffects(content, existingUndo.contentUndo)
      content = undone.content
      extraNotes.push(...undone.notes)
      if (existingUndo.codeUndo.length) extraNotes.push(...undoCodeEffects(ws, existingUndo.codeUndo))
      shouldWriteContent = existingUndo.contentUndo.length > 0
    }
    const label = { add: '追加', enable: '重新装上', configure: '按新参数重写', remove: '还回', disable: '先卸下' }[action]
    push('install', true, `${label}：${changes.length ? changes.join('；') : (action === 'remove' || action === 'disable' ? `去掉「${manifest.name}」加过的内容` : '无内容变化')}${extraNotes.length ? `（注意：${extraNotes.join('；')}）` : ''}`, { ms: Date.now() - t })
  } catch (error) {
    push('install', false, errText(error))
    return rollback()
  }

  // 4) 内容校验
  if (isUnixLike) {
    const t = Date.now()
    try {
      const result = assertContentValid(content)
      const s = result.summary
      push('validate', true, `通过：${s.weaponCount} 种武器 · ${s.enemyCount} 种敌人 · ${s.waveCount} 波 · ${s.upgradeCount} 个升级${s.hasUi ? ' · 含菜单文案' : ''}${s.hasFx ? ' · 含反馈音效' : ''}`, { ms: Date.now() - t })
    } catch (error) {
      push('validate', false, errText(error))
      return rollback()
    }
  } else {
    const t = Date.now()
    try {
      const result = assertContentValid(content)
      push('validate', true, `通过：${result.summary.weaponCount} 种武器 · ${result.summary.enemyCount} 种敌人 · ${result.summary.waveCount} 波 · ${result.summary.upgradeCount} 个升级`, { ms: Date.now() - t })
    } catch (error) {
      push('validate', false, errText(error))
      return rollback()
    }
  }
  if (shouldWriteContent) {
    try {
      writeContentFile(contentFile, content)
    } catch (error) {
      push('install', false, `写内容文件失败：${errText(error)}`)
      return rollback()
    }
  }

  // 5) 模组自带检查
  if (isUnixLike) {
    const t = Date.now()
    const runTests = options.deps?.runModuleTests || defaultRunModuleTests
    let tested
    try {
      tested = runTests(ws, contentFile, mod, params, options.test_timeout_ms || 60000)
    } catch (error) {
      tested = { ok: false, detail: `跑模组检查出错：${errText(error)}` }
    }
    if (!tested.ok) {
      push('module_tests', false, tested.detail, { ms: Date.now() - t })
      return rollback()
    }
    push('module_tests', true, tested.detail, { ms: Date.now() - t })
  }

  // 6) 全量回归（EditMode + 打包）
  if (options.skipUnity === true) {
    skippedUnity = true
    push('regression', true, '按参数跳过了 Unity 检查和打包（只做了内容校验和模组自带检查）', { skipped: true })
  } else {
    const regOk = await runFullRegression(ws, project, options, steps, [])
    if (!regOk) return rollback()
  }

  // 7) 记到模组清单
  try {
    const t = Date.now()
    const nextLedger = clone(ledger)
    const index = nextLedger.modules.findIndex(item => item.id === mod.id)
    const at = nowIso()
    if (action === 'remove') {
      if (index >= 0) nextLedger.modules.splice(index, 1)
    } else if (action === 'disable') {
      nextLedger.modules[index].enabled = false
      nextLedger.modules[index].updated_at = at
    } else {
      entry = index >= 0 ? nextLedger.modules[index] : { installed_at: at }
      Object.assign(entry, {
        id: mod.id,
        version: manifest.version,
        name: manifest.name,
        kind: manifest.kind,
        enabled: true,
        params: clone(params),
        provides: [...(manifest.provides || [])],
        undo: clone(undo),
        changed: clone(changes),
        snapshot_before: report.before_seq,
        updated_at: at,
      })
      if (codeFiles.length || manifest.kind === 'code') entry.code_files = clone(codeFiles)
      if (index >= 0) nextLedger.modules[index] = entry
      else nextLedger.modules.push(entry)
    }
    writeModuleLedger(ws, nextLedger)
    const stateNote = action === 'remove' ? `已从清单去掉，还剩 ${nextLedger.modules.length} 个模组` : (action === 'disable' ? '标记为已停用（参数和还原记录保留）' : `已记入清单，现在共 ${nextLedger.modules.length} 个模组`)
    push('ledger', true, stateNote, { ms: Date.now() - t })
  } catch (error) {
    push('ledger', false, `写模组清单失败：${errText(error)}`)
    return rollback()
  }

  // 8) 写版本摘要（自动连带一份装好之后的存档）
  try {
    const t = Date.now()
    const title = options.version_title || {
      add: `装上模组：${manifest.name}`,
      enable: `打开模组：${manifest.name}`,
      configure: `调整模组：${manifest.name}`,
      remove: `卸下模组：${manifest.name}`,
      disable: `关掉模组：${manifest.name}`,
    }[action]
    const summary = action === 'add' || action === 'enable'
      ? (Array.isArray(manifest.versionSummary) && manifest.versionSummary.length ? manifest.versionSummary : [manifest.description]).map(line => substituteText(line, params))
      : action === 'configure'
        ? [`「${manifest.name}」的可调参数改成了：${Object.keys(params).length ? Object.entries(params).map(([k, v]) => `${k}=${JSON.stringify(v)}`).join('，') : '无'}`]
        : action === 'disable'
          ? [`暂时关掉了「${manifest.name}」，它加过的内容已经撤回（参数还留着，随时能再打开）`]
          : [`去掉了模组「${manifest.name}」加过的内容，其余不变`]
    const version = await addVersion(ws, { title, summary })
    report.version_seq = version.seq
    push('version', true, `第 ${version.seq} 版「${title}」已写入版本摘要（连带一份第 ${version.snapshot_id} 版存档）`, { ms: Date.now() - t })
  } catch (error) {
    push('version', false, `写版本摘要失败：${errText(error)}`)
    return rollback()
  }

  // 9) 尽量截图（并写进截图归属索引；失败不算这一版失败）
  if (options.skipUnity !== true && options.skipScreenshot !== true) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const relOutput = `.game-harness/previews/survivor-module-${mod.id}-${stamp}.png`
    let shotRes
    try {
      shotRes = await (options.deps && typeof options.deps.captureShot === 'function' ? options.deps.captureShot(relOutput) : captureSurvivorShot(ws, project, relOutput, options))
    } catch (error) {
      shotRes = { ok: false, detail: errText(error) }
    }
    if (shotRes && shotRes.ok === true) {
      const absShot = path.resolve(ws, ...relOutput.split('/'))
      if (fs.existsSync(absShot)) {
        recordPreview(ws, { file: relOutput, version_seq: report.version_seq, snapshot_seq: latestSnapshot(ws)?.seq ?? null })
      }
      report.screenshot = { ok: true, file: relOutput, detail: shotRes.detail || `截图已存到 ${relOutput}` }
    } else {
      report.screenshot = { ok: false, skipped: true, detail: (shotRes && shotRes.detail) || '未知原因' }
    }
  }

  return finish(true)
}
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn, spawnSync } from 'node:child_process'
import zlib from 'node:zlib'
import { createHash } from 'node:crypto'

const CLI_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'game-harness.mjs')

import {
  GameHarnessError,
  initProject,
  readProject,
  updateProject,
  setGate,
  createTask,
  updateTask,
  listTasks,
  addPlaytest,
} from '../lib/harness.mjs'
import { detectEngines, buildPresetCommand, buildEditorBridgeCommand, formatEngineStatus } from '../lib/engines.mjs'
import { inspectUnityProject, formatInspection, ensureUnityBridge, ensureUnityBuildScript, buildRequestPayload, formatEditorResult, PROCEDURAL_MESH_SHAPES, MATERIAL_PROPERTY_TYPES, MESH_TOPOLOGIES, MESH_ATTRIBUTE_NAMES, PREFAB_STEP_OPS, ANIMATION_PROPERTY_TYPES, ANIMATION_INTERPOLATIONS, assertBridgeActionSupport, MIN_BRIDGE_VERSION } from '../lib/unity.mjs'
import { parseUnityLog, parseNUnitXml, diagnoseUnityJob, formatDiagnosis } from '../lib/unity-diagnostics.mjs'
import { detectReferenceKind, scanUnitySource, studyReference } from '../lib/reference.mjs'
import { parseAndroidManifest } from '../lib/apk.mjs'
import { inspectArtAssets, formatArtInspection, imageDimensions } from '../lib/assets.mjs'
import { detectSculta, getScultaStatus, generateWithSculta, formatScultaStatus, formatScultaResult, listScultaRecipes, getScultaRecipe, formatScultaRecipes, SCULTA_NPM_PACKAGE } from '../lib/sculta.mjs'
import { startJob, cancelJob, waitForJob, readJob, readJobLog, listJobs } from '../lib/jobs.mjs'
import { verifyEvidence } from '../lib/evidence.mjs'
import { signJobRecord } from '../lib/ledger.mjs'
import { handleMcpMessage } from '../lib/mcp.mjs'
import { scaffoldUnityProject } from '../lib/scaffold.mjs'
import { analyzeJsReference, summarizeReaEvidence, REA_PACKAGE } from '../lib/rea.mjs'
import { parseGridContent, validateGridContent, validateGridContentFile } from '../lib/content.mjs'
import { buildProjectContext, exportProjectContext, CONTEXT_JSON_FILE, CONTEXT_MD_FILE } from '../lib/context.mjs'
import { createSnapshot, listSnapshots, restoreSnapshot, latestSnapshot, hashTree, lastRestoreAt } from '../lib/snapshots.mjs'
import { recordPlaytest, readPlaytests, addVersion, listVersions, diffVersions, latestVersion } from '../lib/playtests.mjs'
import { startStudio, computeRestoreTarget, buildStudioState, serviceRebuild, selectStudioShots } from '../lib/studio.mjs'
import { readPreviewIndex, recordPreview } from '../lib/previews.mjs'
import { listInbox, listPendingInbox, appendInboxEntry, markInboxDone } from '../lib/inbox.mjs'
import { buildRoundBrief, formatRoundBrief } from '../lib/round.mjs'
import { buildRoundPrompt } from '../lib/round-run.mjs'
import { renderStudioPage } from '../lib/studio-page.mjs'
import { captureTowerShot } from '../lib/previews.mjs'
import { buildZip, crc32, safeGameName, exportBuild } from '../lib/export.mjs'
import { doctorFix } from '../lib/doctor.mjs'
import { loadManifest, verifySha256, applyMcpConfigs, ensureBoard, readLauncherState, REPO_ROOT, bootstrapNode, nodeBootstrapPlan } from '../launcher/launcher-core.mjs'
import { validateSurvivorContent, parseSurvivorContent, validateSurvivorContentFile, stringifySurvivorContent, formatSurvivorContentValidation, formatSurvivorKnobs, SURVIVOR_KNOBS, SURVIVOR_UPGRADE_KINDS } from '../lib/survivor-content.mjs'
import { validateTowerContent, validateTowerContentFile, parseTowerContent, pathCellsFromMap, stringifyTowerContent } from '../lib/tower-content.mjs'
import { INTENT_VERBS, INTENT_VERB_NAMES, TOWER_INTENT_VERBS, TOWER_INTENT_VERB_NAMES, runIntent, listIntentVerbsText } from '../lib/intents.mjs'
import { detectWorkspaceTemplate } from '../lib/templates.mjs'
import { callTool } from '../lib/tools.mjs'
import { apply, tools, skill } from '../index.mjs'

export {
  test, assert, fs, os, path, fileURLToPath, spawn, spawnSync, zlib, createHash, CLI_PATH, REPO_ROOT,
  GameHarnessError, initProject, readProject, updateProject, setGate, createTask, updateTask, listTasks, addPlaytest,
  detectEngines, buildPresetCommand, buildEditorBridgeCommand, formatEngineStatus,
  inspectUnityProject, formatInspection, ensureUnityBridge, ensureUnityBuildScript, buildRequestPayload, formatEditorResult, PROCEDURAL_MESH_SHAPES, MATERIAL_PROPERTY_TYPES, MESH_TOPOLOGIES, MESH_ATTRIBUTE_NAMES, PREFAB_STEP_OPS, ANIMATION_PROPERTY_TYPES, ANIMATION_INTERPOLATIONS, assertBridgeActionSupport, MIN_BRIDGE_VERSION,
  parseUnityLog, parseNUnitXml, diagnoseUnityJob, formatDiagnosis,
  detectReferenceKind, scanUnitySource, studyReference, parseAndroidManifest,
  inspectArtAssets, formatArtInspection, imageDimensions,
  detectSculta, getScultaStatus, generateWithSculta, formatScultaStatus, formatScultaResult, listScultaRecipes, getScultaRecipe, formatScultaRecipes, SCULTA_NPM_PACKAGE,
  startJob, cancelJob, waitForJob, readJob, readJobLog, listJobs, verifyEvidence, signJobRecord, handleMcpMessage, scaffoldUnityProject,
  analyzeJsReference, summarizeReaEvidence, REA_PACKAGE,
  parseGridContent, validateGridContent, validateGridContentFile, buildProjectContext, exportProjectContext, CONTEXT_JSON_FILE, CONTEXT_MD_FILE,
  createSnapshot, listSnapshots, restoreSnapshot, latestSnapshot, hashTree, lastRestoreAt,
  recordPlaytest, readPlaytests, addVersion, listVersions, diffVersions, latestVersion,
  startStudio, computeRestoreTarget, buildStudioState, serviceRebuild, selectStudioShots,
  readPreviewIndex, recordPreview, listInbox, listPendingInbox, appendInboxEntry, markInboxDone,
  buildRoundBrief, formatRoundBrief, buildRoundPrompt, renderStudioPage, captureTowerShot,
  buildZip, crc32, safeGameName, exportBuild, doctorFix,
  loadManifest, verifySha256, applyMcpConfigs, ensureBoard, readLauncherState, bootstrapNode, nodeBootstrapPlan,
  validateSurvivorContent, parseSurvivorContent, validateSurvivorContentFile, stringifySurvivorContent, formatSurvivorContentValidation, formatSurvivorKnobs, SURVIVOR_KNOBS, SURVIVOR_UPGRADE_KINDS,
  validateTowerContent, validateTowerContentFile, parseTowerContent, pathCellsFromMap, stringifyTowerContent,
  INTENT_VERBS, INTENT_VERB_NAMES, TOWER_INTENT_VERBS, TOWER_INTENT_VERB_NAMES, runIntent, listIntentVerbsText,
  detectWorkspaceTemplate, callTool, apply, tools, skill,
}

export {
  tempDir, initDemo, sampleTestXml, quickJob, passedJob, reaSampleEvidence,
  buildStoredZip, buildDeflatedZip, buildTestManifest, writeFakeSculta,
  STUDIO_BANNED, fetchJson, writeFakeJob, LAUNCHER_PATH, makeSurvivorWorkspace,
  writePreviewPng, writeStudioExe, parseZipEntries, waitUntil, quoteCliToken,
  writeFakeAiCli, fakeAiEnv, makeTowerWorkspace, intentErr,
}

function tempDir(prefix = 'game-harness-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix))
}

function initDemo(ws) {
  return initProject(ws, {
    name: '占位肉鸽',
    engine: 'unity',
    genre: '格子肉鸽',
    core_loop: '走格子、选升级、打下一层',
    target_slice_minutes: 12,
  })
}

function sampleTestXml({ total = 7, passed = 7, failed = 0, skipped = 0, inconclusive = 0, result, platform = '' } = {}) {
  const finalResult = result || (failed > 0 ? 'Failed' : 'Passed')
  const failedCase = failed > 0
    ? `<test-case name="Fails" fullname="Tests.Fails" result="Failed"><failure><message>boom</message><stack-trace>at Tests.Fails</stack-trace></failure></test-case>`
    : ''
  const platformBlock = platform ? `<properties><property name="platform" value="${platform}" /></properties>` : ''
  return `<test-run total="${total}" passed="${passed}" failed="${failed}" skipped="${skipped}" inconclusive="${inconclusive}" result="${finalResult}">${platformBlock}${failedCase}</test-run>`
}

async function quickJob(ws, spec) {
  const job = startJob(ws, spec)
  return waitForJob(ws, job.id, { timeoutMs: 15000 })
}

async function passedJob(ws, { preset = 'unity_compile', log = 'job ok', xml = null } = {}) {
  const resultsPrefix = preset === 'unity_playmode_tests' ? 'playmode' : 'editmode'
  const xmlTemplate = xml ? path.join(ws, '.game-harness', 'test-results', `${resultsPrefix}-{{jobId}}.xml`) : ''
  const script = xml
    ? `const fs=require('fs'),path=require('path'); console.log(${JSON.stringify(log)}); const p=process.argv[1]; fs.mkdirSync(path.dirname(p),{recursive:true}); fs.writeFileSync(p, ${JSON.stringify(xml)});`
    : `console.log(${JSON.stringify(log)})`
  const job = await quickJob(ws, {
    preset,
    label: 'evidence job',
    command: process.execPath,
    args: ['-e', script, ...(xml ? [xmlTemplate] : [])],
    ...(xml ? { test_results_path: xmlTemplate } : {}),
  })
  assert.equal(job.status, 'passed')
  return job
}

function reaSampleEvidence() {
  return {
    evidence_id: 'ev_test',
    provider: { id: 'rea-javascript-application', name: 'REA JavaScript Application', version: '6.0.0' },
    subject: { name: 'demo-app', digest: { sha256: 'abc123' } },
    limitations: ['Static syntax observations only; no runtime execution.'],
    normalized_result: {
      statistics: { relevant_files: 2, parsed_javascript_files: 1, visited_ast_nodes: 10, parse_failures: 0, findings: 2 },
      graph: {
        coverage: { status: 'complete' },
        nodes: [
          { node_id: 'asset', kind: 'javascript-asset', observations: [{ label: 'src/game.js', properties: { path: 'src/game.js' } }] },
          { node_id: 'module', kind: 'javascript-module', observations: [{ label: 'src/game.js', properties: { path: 'src/game.js' } }] },
          { node_id: 'external', kind: 'javascript-module', observations: [{ label: 'node:fs', properties: {} }] },
          { node_id: 'export', kind: 'javascript-module', observations: [{ label: 'src/game.js:startRun', properties: {} }] },
        ],
        edges: [
          { source_node_id: 'module', target_node_id: 'external', relation: 'imports', properties: { specifier: 'node:fs', imported_name: 'readFileSync', resolved_path: null } },
          { source_node_id: 'module', target_node_id: 'export', relation: 'exposes', properties: { exported_name: 'startRun' } },
        ],
      },
      semantic_graph: {
        coverage: { status: 'partial' },
        nodes: [
          { node_id: 'f1', kind: 'function', properties: { name: 'startRun' }, evidence: { location: { value: { source: 'src/game.js', start: { line: 1 }, end: { line: 9 } } } } },
          { node_id: 'f2', kind: 'function', properties: { name: 'tick' }, evidence: { location: { value: { source: 'src/game.js', start: { line: 11 }, end: { line: 15 } } } } },
          { node_id: 'anon', kind: 'function', properties: { name: null }, evidence: { location: { value: { source: 'src/game.js', start: { line: 17 }, end: { line: 18 } } } } },
          { node_id: 'call', kind: 'call-site', properties: {}, evidence: {} },
        ],
        relations: [],
        unknowns: [
          { family: 'call-flow', reason: 'dynamic-call' },
          { family: 'call-flow', reason: 'dynamic-call' },
          { family: 'object-flow', reason: 'ambiguous-target' },
        ],
      },
    },
  }
}


function buildStoredZip(files) {
  const localParts = []
  const centralParts = []
  let offset = 0
  for (const file of files) {
    const name = Buffer.from(file.name, 'utf8')
    const data = Buffer.isBuffer(file.data) ? file.data : Buffer.from(String(file.data), 'utf8')
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(name.length, 26)
    localParts.push(local, name, data)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0x0800, 8)
    central.writeUInt32LE(data.length, 20)
    central.writeUInt32LE(data.length, 24)
    central.writeUInt16LE(name.length, 28)
    central.writeUInt32LE(offset, 42)
    centralParts.push(central, name)
    offset += 30 + name.length + data.length
  }
  const cd = Buffer.concat(centralParts)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(files.length, 8)
  eocd.writeUInt16LE(files.length, 10)
  eocd.writeUInt32LE(cd.length, 12)
  eocd.writeUInt32LE(offset, 16)
  return Buffer.concat([...localParts, cd, eocd])
}

function buildDeflatedZip(files) {
  const localParts = []
  const centralParts = []
  let offset = 0
  for (const file of files) {
    const name = Buffer.from(file.name, 'utf8')
    const data = Buffer.isBuffer(file.data) ? file.data : Buffer.from(String(file.data), 'utf8')
    const compressed = zlib.deflateRawSync(data)
    const declaredUncomp = file.declaredUncompSize === undefined ? data.length : file.declaredUncompSize
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6)
    local.writeUInt16LE(8, 8)
    local.writeUInt32LE(compressed.length, 18)
    local.writeUInt32LE(declaredUncomp, 22)
    local.writeUInt16LE(name.length, 26)
    localParts.push(local, name, compressed)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0x0800, 8)
    central.writeUInt16LE(8, 10)
    central.writeUInt32LE(compressed.length, 20)
    central.writeUInt32LE(declaredUncomp, 24)
    central.writeUInt16LE(name.length, 28)
    central.writeUInt32LE(offset, 42)
    centralParts.push(central, name)
    offset += 30 + name.length + compressed.length
  }
  const cd = Buffer.concat(centralParts)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(files.length, 8)
  eocd.writeUInt16LE(files.length, 10)
  eocd.writeUInt32LE(cd.length, 12)
  eocd.writeUInt32LE(offset, 16)
  return Buffer.concat([...localParts, cd, eocd])
}

function buildTestManifest() {
  const events = [
    { type: 'start', name: 'manifest', attrs: [{ name: 'package', string: 'com.example.demo' }, { name: 'versionName', string: '1.2.3' }, { name: 'versionCode', int: 123 }] },
    { type: 'start', name: 'uses-sdk', attrs: [{ name: 'minSdkVersion', int: 23 }, { name: 'targetSdkVersion', int: 35 }] },
    { type: 'start', name: 'uses-permission', attrs: [{ name: 'name', string: 'android.permission.INTERNET' }] },
    { type: 'end', name: 'uses-permission' },
    { type: 'start', name: 'application', attrs: [{ name: 'label', string: 'Demo Game' }] },
    { type: 'start', name: 'activity', attrs: [{ name: 'name', string: 'com.example.demo.MainActivity' }] },
    { type: 'start', name: 'intent-filter', attrs: [] },
    { type: 'start', name: 'action', attrs: [{ name: 'name', string: 'android.intent.action.MAIN' }] },
    { type: 'end', name: 'action' },
    { type: 'start', name: 'category', attrs: [{ name: 'name', string: 'android.intent.category.LAUNCHER' }] },
    { type: 'end', name: 'category' },
    { type: 'end', name: 'intent-filter' },
    { type: 'end', name: 'activity' },
    { type: 'end', name: 'application' },
    { type: 'end', name: 'manifest' },
  ]
  const strings = []
  const indexOf = s => {
    const i = strings.indexOf(s)
    if (i >= 0) return i
    strings.push(s)
    return strings.length - 1
  }
  for (const ev of events) {
    indexOf(ev.name)
    for (const a of ev.attrs || []) {
      indexOf(a.name)
      if (a.string !== undefined) indexOf(a.string)
    }
  }
  const offsets = []
  const dataParts = []
  let cursor = 0
  for (const s of strings) {
    const bytes = Buffer.from(s, 'utf8')
    const encoded = Buffer.concat([Buffer.from([bytes.length & 0x7f, bytes.length & 0x7f]), bytes, Buffer.from([0])])
    offsets.push(cursor)
    dataParts.push(encoded)
    cursor += encoded.length
  }
  const stringsStart = 28 + offsets.length * 4
  const pool = Buffer.alloc(stringsStart + cursor)
  pool.writeUInt16LE(0x0001, 0)
  pool.writeUInt16LE(28, 2)
  pool.writeUInt32LE(pool.length, 4)
  pool.writeUInt32LE(strings.length, 8)
  pool.writeUInt32LE(0x100, 16)
  pool.writeUInt32LE(stringsStart, 20)
  offsets.forEach((off, i) => pool.writeUInt32LE(off, 28 + i * 4))
  Buffer.concat(dataParts).copy(pool, stringsStart)
  const chunks = [pool]
  for (const ev of events) {
    if (ev.type === 'start') {
      const attrs = ev.attrs || []
      const size = 16 + 20 + attrs.length * 20
      const chunk = Buffer.alloc(size)
      chunk.writeUInt16LE(0x0102, 0)
      chunk.writeUInt16LE(16, 2)
      chunk.writeUInt32LE(size, 4)
      chunk.writeUInt32LE(1, 8)
      chunk.writeUInt32LE(0xffffffff, 16)
      chunk.writeUInt32LE(indexOf(ev.name), 20)
      chunk.writeUInt16LE(20, 24)
      chunk.writeUInt16LE(20, 26)
      chunk.writeUInt16LE(attrs.length, 28)
      let p = 36
      for (const a of attrs) {
        chunk.writeUInt32LE(0xffffffff, p)
        chunk.writeUInt32LE(indexOf(a.name), p + 4)
        chunk.writeUInt32LE(0xffffffff, p + 8)
        chunk.writeUInt16LE(8, p + 12)
        if (a.string !== undefined) {
          chunk.writeUInt8(0x03, p + 15)
          chunk.writeUInt32LE(indexOf(a.string), p + 16)
        } else {
          chunk.writeUInt8(0x10, p + 15)
          chunk.writeUInt32LE(a.int, p + 16)
        }
        p += 20
      }
      chunks.push(chunk)
    } else {
      const chunk = Buffer.alloc(24)
      chunk.writeUInt16LE(0x0103, 0)
      chunk.writeUInt16LE(16, 2)
      chunk.writeUInt32LE(24, 4)
      chunk.writeUInt32LE(1, 8)
      chunk.writeUInt32LE(0xffffffff, 16)
      chunk.writeUInt32LE(indexOf(ev.name), 20)
      chunks.push(chunk)
    }
  }
  const body = Buffer.concat(chunks)
  const root = Buffer.alloc(8)
  root.writeUInt16LE(0x0003, 0)
  root.writeUInt16LE(8, 2)
  root.writeUInt32LE(8 + body.length, 4)
  return Buffer.concat([root, body])
}


function writeFakeSculta(dir, filename = 'fake-sculta.js', options = {}) {
  const file = path.join(dir, filename)
  const source = `#!/usr/bin/env node
const fs = require('node:fs')
const path = require('node:path')
const argv = process.argv.slice(2)
if (process.env.FAKE_SCULTA_LOG) {
  fs.writeFileSync(process.env.FAKE_SCULTA_LOG, JSON.stringify(argv))
}
if (argv.includes('--version')) {
  console.log('${options.version || 'sculta 0.4.7'}')
  process.exit(0)
}
if (argv[0] === '-y') argv.splice(0, 2)
if (argv[0] !== 'eval') {
  console.error('unexpected fake sculta args: ' + JSON.stringify(argv))
  process.exit(2)
}
const outs = []
let render = null
let script = null
for (let i = 1; i < argv.length; i += 1) {
  if (argv[i] === '--out') { outs.push(argv[i + 1]); i += 1 }
  else if (argv[i] === '--render') { render = argv[i + 1]; i += 1 }
  else if (argv[i] === '--strict' || argv[i] === '--no-strict' || argv[i] === '--json') { /* flag */ }
  else if (!argv[i].startsWith('--')) script = argv[i]
}
if (!script || !fs.existsSync(script)) {
  console.log(JSON.stringify({ ok: false, error: 'script not found' }))
  process.exit(1)
}
const text = fs.readFileSync(script, 'utf8')
if (text.includes('FAIL')) {
  console.log(JSON.stringify({ ok: false, error: 'simulated sculta failure' }))
  process.exit(1)
}
const obj = 'v 0 0 0\\nv 1 0 0\\nv 0 1 0\\nf 1 2 3\\n'
for (const out of outs) {
  if (out.toLowerCase().endsWith('.obj')) fs.writeFileSync(out, obj)
  else if (out.toLowerCase().endsWith('.glb')) fs.writeFileSync(out, Buffer.from('glTF-fake'))
}
if (render) fs.writeFileSync(render, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl8Z7sAAAAASUVORK5CYII=', 'base64'))
console.log(JSON.stringify({
  ok: true,
  elapsed_ms: 12.3,
  parts: { crate: {
    verts: 24, edges: 48, faces: 26, tris: 44, watertight: true,
    non_manifold_edges: 0, boundary_edges: 0, components: 1, volume: 0.781,
    bbox_min: [-0.5, -0.5, 0], bbox_max: [0.5, 0.5, 0.8], size: [1, 1, 0.8]
  } },
  warnings: []
}))
`
  fs.writeFileSync(file, source, 'utf8')
  return file
}


const STUDIO_BANNED = /\b(gate|guided|free|bridge|evidence|p0)\b|阶段门|垂直切片|试玩四问|意图动词|人话旋钮|新旗舰|底板|夹具|人话|许愿池|老板决定|第\s*[0-9N]+\s*轮|达标|门槛|能玩了|有内容了|好玩了|可以分享了|小白|玩具|模块市场|哄/i

async function fetchJson(url, options) {
  const res = await fetch(url, options)
  const data = await res.json()
  return { status: res.status, data }
}

function writeFakeJob(ws, job) {
  const dir = path.join(ws, '.game-harness', 'jobs')
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, job.id + '.json'), JSON.stringify(job))
}


const LAUNCHER_PATH = path.resolve(path.dirname(CLI_PATH), '..', 'launcher', 'launcher-core.mjs')


function makeSurvivorWorkspace() {
  const ws = tempDir('gh-intents-ws-')
  initDemo(ws)
  scaffoldUnityProject(ws, { template: 'survivor' })
  const file = path.join(ws, 'UnityProject', 'Assets', 'Game', 'Resources', 'survivor-content.json')
  return { ws, file }
}


function writePreviewPng(ws, rel, mtimeMs) {
  const abs = path.resolve(ws, ...rel.split('/'))
  fs.mkdirSync(path.dirname(abs), { recursive: true })
  fs.writeFileSync(abs, Buffer.from('fake-png-bytes'))
  if (mtimeMs) { const d = new Date(mtimeMs); fs.utimesSync(abs, d, d) }
  return abs
}

function writeStudioExe(ws) {
  const exe = path.join(ws, 'UnityProject', 'Builds', 'Windows', 'GameHarness.exe')
  fs.mkdirSync(path.dirname(exe), { recursive: true })
  fs.writeFileSync(exe, 'fake-exe')
  return exe
}


function parseZipEntries(buffer) {
  let eocd = -1
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65557); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { eocd = i; break }
  }
  assert.ok(eocd >= 0, 'zip 里应有 EOCD')
  const count = buffer.readUInt16LE(eocd + 10)
  const cdOffset = buffer.readUInt32LE(eocd + 16)
  const entries = new Map()
  let cursor = cdOffset
  for (let i = 0; i < count; i++) {
    assert.equal(buffer.readUInt32LE(cursor), 0x02014b50)
    const flags = buffer.readUInt16LE(cursor + 8)
    const method = buffer.readUInt16LE(cursor + 10)
    const crc = buffer.readUInt32LE(cursor + 16)
    const compSize = buffer.readUInt32LE(cursor + 20)
    const size = buffer.readUInt32LE(cursor + 24)
    const nameLen = buffer.readUInt16LE(cursor + 28)
    const extraLen = buffer.readUInt16LE(cursor + 30)
    const commentLen = buffer.readUInt16LE(cursor + 32)
    const localOffset = buffer.readUInt32LE(cursor + 42)
    const name = buffer.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf8')
    assert.equal(buffer.readUInt32LE(localOffset), 0x04034b50)
    const localNameLen = buffer.readUInt16LE(localOffset + 26)
    const localExtraLen = buffer.readUInt16LE(localOffset + 28)
    const start = localOffset + 30 + localNameLen + localExtraLen
    const raw = buffer.subarray(start, start + compSize)
    const data = method === 8 ? zlib.inflateRawSync(raw) : Buffer.from(raw)
    assert.equal(data.length, size)
    assert.equal(crc32(data), crc)
    entries.set(name, { data, flags, method })
    cursor += 46 + nameLen + extraLen + commentLen
  }
  return entries
}


async function waitUntil(fn, timeoutMs = 15000, intervalMs = 80) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    const value = await fn()
    if (value) return value
    await new Promise(resolve => setTimeout(resolve, intervalMs))
  }
  throw new Error(`等待超时（${timeoutMs}ms）`)
}

function quoteCliToken(token) {
  return /\s/.test(token) ? `"${token}"` : token
}

function writeFakeAiCli(dir) {
  const script = path.join(dir, 'fake-ai-cli.mjs')
  const content = [
    "import fs from 'node:fs'",
    "import path from 'node:path'",
    "import { spawnSync } from 'node:child_process'",
    `const CLI = ${JSON.stringify(CLI_PATH)}`,
    "const mode = process.argv[2] || 'success'",
    "const ws = process.cwd()",
    "let input = ''",
    "process.stdin.setEncoding('utf8')",
    "process.stdin.on('data', chunk => { input += chunk })",
    "function run(args) {",
    "  const res = spawnSync(process.execPath, [CLI, ...args], { cwd: ws, encoding: 'utf8' })",
    "  if (res.status !== 0) { console.error(res.stderr || res.stdout || 'cli failed'); process.exit(1) }",
    "  process.stdout.write(res.stdout || '')",
    "}",
    "function pendingIds() {",
    "  const file = path.join(ws, '.game-harness', 'studio', 'inbox.jsonl')",
    "  if (!fs.existsSync(file)) return []",
    "  const done = new Set()",
    "  const entries = []",
    "  for (const line of fs.readFileSync(file, 'utf8').split(/\\r?\\n/)) {",
    "    if (!line.trim()) continue",
    "    let data; try { data = JSON.parse(line) } catch { continue }",
    "    if (data && data.type === 'done') done.add(data.id)",
    "    else if (data && typeof data.text === 'string') entries.push(data.id || 'ib-line-' + (entries.length + 1))",
    "  }",
    "  return entries.filter(id => !done.has(id))",
    "}",
    "process.stdin.on('end', () => {",
    "  fs.writeFileSync(path.join(ws, 'fake-cli-stdin.txt'), input)",
    "  console.error('fake-stderr-marker')",
    "  if (mode === 'timeout') { console.log('fake-timeout-started'); setInterval(() => {}, 1000); return }",
    "  const finishSuccess = () => {",
    "    const ids = pendingIds()",
    "    run(['version', 'add', '--workspace', ws, '--title', '第2版：假 CLI 改了一轮', '--summary', '按收件箱改了一轮'])",
    "    if (ids.length) run(['round', 'done', ...ids, '--workspace', ws])",
    "    console.log('fake-cli-success')",
    "  }",
    "  if (mode === 'half') {",
    "    run(['version', 'add', '--workspace', ws, '--title', '第2版：只改了一半', '--summary', '只写版本没标收件箱'])",
    "    console.log('fake-cli-half')",
    "    return",
    "  }",
    "  if (mode === 'slow') { setTimeout(finishSuccess, 700); return }",
    "  finishSuccess()",
    "})",
  ].join('\n')
  fs.writeFileSync(script, content, 'utf8')
  return script
}

function fakeAiEnv(script, mode, dir) {
  return { ...process.env, GH_AI_CMD: `${quoteCliToken(process.execPath)} ${quoteCliToken(script)} ${mode}`, FAKE_AI_DIR: dir }
}


function makeTowerWorkspace() {
  const ws = tempDir('gh-tower-ws-')
  initDemo(ws)
  scaffoldUnityProject(ws, { template: 'tower' })
  const file = path.join(ws, 'UnityProject', 'Assets', 'Game', 'Resources', 'tower-content.json')
  return { ws, file }
}


async function intentErr(ws, verb, args, expected) {
  const report = await runIntent(ws, verb, args, { skipUnity: true })
  assert.equal(report.ok, false, `应当失败：${verb} ${JSON.stringify(args)}\n${report.text}`)
  const applyStep = report.steps.find(s => s.step === 'apply')
  assert.ok(applyStep && applyStep.ok === false, '应当在 apply 步骤失败')
  if (expected instanceof RegExp) assert.match(applyStep.detail, expected)
  else assert.equal(applyStep.detail, expected)
  return report
}


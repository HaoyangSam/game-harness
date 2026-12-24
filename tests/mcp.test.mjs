import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'
import { spawn } from 'node:child_process'

import { CLI_PATH, tempDir } from './helpers.mjs'
import { tools } from '../lib/tools.mjs'

function startServer(workspace) {
  const child = spawn(process.execPath, [CLI_PATH, 'mcp', '--workspace', workspace], {
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  })
  const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity })
  const pending = new Map()
  const stderr = []
  let seq = 0
  child.stderr.on('data', chunk => stderr.push(String(chunk)))
  rl.on('line', line => {
    if (!line.trim()) return
    let message
    try { message = JSON.parse(line) } catch { return }
    if (message && Object.prototype.hasOwnProperty.call(message, 'id') && pending.has(message.id)) {
      const { resolve, timer } = pending.get(message.id)
      pending.delete(message.id)
      clearTimeout(timer)
      resolve(message)
    }
  })
  const request = (method, params = {}, timeoutMs = 15000) => new Promise((resolve, reject) => {
    const id = ++seq
    const timer = setTimeout(() => {
      pending.delete(id)
      reject(new Error(`MCP 请求超时：${method}；stderr=${stderr.join('')}`))
    }, timeoutMs)
    pending.set(id, { resolve, timer })
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`)
  })
  const notify = (method, params = {}) => {
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`)
  }
  const close = () => new Promise(resolve => {
    rl.close()
    if (child.exitCode !== null) return resolve()
    child.once('exit', () => resolve())
    child.kill()
    setTimeout(() => { try { child.kill('SIGKILL') } catch { /* ignore */ } resolve() }, 1500)
  })
  return { request, notify, close, stderr }
}

test('MCP stdio: initialize → tools/list 40 tools matches tools.mjs → tools/call status on temp workspace', async () => {
  const workspace = tempDir('gh-mcp-proto-')
  const server = startServer(workspace)
  try {
    const init = await server.request('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'game-harness-test', version: '1.0.0' },
    })
    assert.equal(init.error, undefined)
    assert.equal(init.result.protocolVersion, '2024-11-05')
    assert.equal(init.result.serverInfo.name, 'game-harness')
    assert.ok(init.result.capabilities.tools)
    server.notify('notifications/initialized')

    const list = await server.request('tools/list')
    assert.equal(list.error, undefined)
    assert.equal(list.result.tools.length, 40)
    const listedNames = list.result.tools.map(tool => tool.name)
    const expectedNames = tools.map(tool => tool.name)
    assert.deepEqual(listedNames, expectedNames, 'tools/list 必须与 tools.mjs 的 40 个工具名集合一致')
    assert.equal(new Set(listedNames).size, 40)
    for (const listed of list.result.tools) {
      const actual = tools.find(tool => tool.name === listed.name)
      assert.equal(listed.inputSchema.type, 'object')
      assert.deepEqual(listed.inputSchema.required || [], actual.inputSchema.required || [])
    }

    // 空工作区读取项目状态：当前 40 工具集中状态工具名为 game_project_get（没有 game_status）。
    const empty = await server.request('tools/call', { name: 'game_project_get', arguments: { workspace } })
    assert.equal(empty.error, undefined)
    assert.equal(empty.result.isError, true)
    assert.match(empty.result.content[0].text, /^Game Harness error \[NOT_FOUND\]: 当前 workspace 不是 Game Harness 项目/m)

    const initProject = await server.request('tools/call', {
      name: 'game_project_init',
      arguments: { workspace, name: 'MCP 协议测试项目', genre: '测试', core_loop: '验证 stdio 协议' },
    })
    assert.equal(initProject.error, undefined)
    assert.equal(initProject.result.isError, false)
    assert.match(initProject.result.content[0].text, /已初始化 Game Harness 项目/)
    assert.match(initProject.result.content[0].text, /MCP 协议测试项目/)

    const status = await server.request('tools/call', { name: 'game_project_get', arguments: { workspace } })
    assert.equal(status.error, undefined)
    assert.equal(status.result.isError, false)
    assert.match(status.result.content[0].text, /项目：MCP 协议测试项目（unity · guided 模式）/)
    assert.match(status.result.content[0].text, /项目检查点：/)

    // 内容工具的可选 skip_unity 参数：走同一套 runIntent 流水线，只改内容并校验，不启动 Unity。
    const scaffold = await server.request('tools/call', { name: 'game_unity_scaffold', arguments: { workspace, template: 'tower' } })
    assert.equal(scaffold.error, undefined)
    assert.equal(scaffold.result.isError, false)
    const tuned = await server.request('tools/call', {
      name: 'game_tune_wave',
      arguments: { workspace, wave_index: 1, count: 4, skip_unity: true, skip_screenshot: true },
    })
    assert.equal(tuned.error, undefined)
    assert.equal(tuned.result.isError, false)
    assert.match(tuned.result.content[0].text, /完成 · tune_wave/)
    assert.match(tuned.result.content[0].text, /内容校验：内容校验通过/)
    assert.match(tuned.result.content[0].text, /跳过了 Unity 测试与打包/)
    const towerContent = JSON.parse(fs.readFileSync(path.join(workspace, 'UnityProject', 'Assets', 'Game', 'Resources', 'tower-content.json'), 'utf8'))
    assert.equal(towerContent.waves[0].groups[0].count, 4)
  } finally {
    await server.close()
    fs.rmSync(workspace, { recursive: true, force: true })
  }
})
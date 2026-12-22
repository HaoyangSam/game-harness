/**
 * Minimal zero-dependency MCP server over stdio (newline-delimited JSON-RPC 2.0).
 * Exposes the same canonical tools used by the DSH plugin and CLI so any MCP-capable
 * agent (Claude Code/Desktop, Codex, Cursor, etc.) can use Game Harness.
 */
import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'
import { callTool, listMcpTools, SKILL } from './tools.mjs'

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
let cachedVersion = '0.2.0'
try {
  cachedVersion = JSON.parse(fs.readFileSync(path.join(PACKAGE_ROOT, 'package.json'), 'utf8')).version || cachedVersion
} catch { /* keep fallback */ }

function errorText(error) {
  const code = error?.code || 'GAME_HARNESS_ERROR'
  return `Game Harness error [${code}]: ${error?.message || String(error)}`
}

function ok(id, result) {
  return { jsonrpc: '2.0', id, result }
}

function fail(id, code, message) {
  return { jsonrpc: '2.0', id: id ?? null, error: { code, message } }
}

export async function handleMcpMessage(message, ctx = {}) {
  if (!message || typeof message !== 'object' || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
    const id = message && typeof message === 'object' ? message.id : null
    return fail(id, -32600, 'Invalid Request')
  }
  const hasId = Object.prototype.hasOwnProperty.call(message, 'id')
  const id = message.id

  // Notifications (no id) never receive a response.
  if (!hasId) {
    if (message.method === 'notifications/initialized' || message.method === 'notifications/cancelled') return null
    return null
  }

  try {
    switch (message.method) {
      case 'initialize': {
        const requested = message.params && typeof message.params.protocolVersion === 'string'
          ? message.params.protocolVersion
          : '2024-11-05'
        return ok(id, {
          protocolVersion: requested,
          capabilities: { tools: { listChanged: false }, resources: {}, prompts: {} },
          serverInfo: { name: 'game-harness', version: cachedVersion },
          instructions: 'Game Harness: Unity game development tool layer + execution loop. Call game_project_get first. Treat tools as primitives: guided mode enforces gates/evidence; free mode relaxes WIP/gate limits only and can be switched only by the user via the CLI `game-harness mode guided|free` (agents cannot change it). In every mode a task marked done needs verified evidence referencing a real passed job id; missing per-job test XML means unverified/failed. Use game_unity_inspect before editing, game_unity_editor for structured scene/asset operations, game_unity_diagnose for compile/test/build errors, and game_preset_run/game_custom_run for Unity batch jobs. Read resource game-harness://skill/game-harness or prompt game-harness-workflow for the full workflow.',
        })
      }
      case 'ping':
        return ok(id, {})
      case 'tools/list':
        return ok(id, { tools: listMcpTools() })
      case 'tools/call': {
        const params = message.params || {}
        if (typeof params.name !== 'string' || !params.name) return fail(id, -32602, 'tools/call requires params.name')
        try {
          const text = await callTool(params.name, params.arguments || {}, {
            defaultWorkspace: ctx.defaultWorkspace || process.cwd(),
          })
          return ok(id, { content: [{ type: 'text', text: String(text) }], isError: false })
        } catch (error) {
          return ok(id, { content: [{ type: 'text', text: errorText(error) }], isError: true })
        }
      }
      case 'resources/list':
        return ok(id, {
          resources: [{
            uri: 'game-harness://skill/game-harness',
            name: 'game-harness',
            description: SKILL.description,
            mimeType: 'text/markdown',
          }],
        })
      case 'resources/read': {
        const uri = message.params && message.params.uri
        if (uri !== 'game-harness://skill/game-harness') return fail(id, -32602, `Unknown resource: ${uri}`)
        return ok(id, {
          contents: [{
            uri: 'game-harness://skill/game-harness',
            mimeType: 'text/markdown',
            text: SKILL.content,
          }],
        })
      }
      case 'prompts/list':
        return ok(id, {
          prompts: [{
            name: 'game-harness-workflow',
            description: 'Game Harness 工作流：读取项目状态、检查 Unity 工程、用工具层编辑/诊断并按证据推进。',
            arguments: [{ name: 'goal', description: '可选的当前目标或任务描述', required: false }],
          }],
        })
      case 'prompts/get': {
        const params = message.params || {}
        if (params.name !== 'game-harness-workflow') return fail(id, -32602, `Unknown prompt: ${params.name}`)
        const goal = params.arguments && typeof params.arguments.goal === 'string' && params.arguments.goal.trim()
          ? `\n\n当前用户目标：${params.arguments.goal.trim()}`
          : ''
        return ok(id, {
          description: 'Game Harness 工作流说明',
          messages: [{
            role: 'user',
            content: { type: 'text', text: `${SKILL.content}${goal}` },
          }],
        })
      }
      default:
        return fail(id, -32601, `Method not found: ${message.method}`)
    }
  } catch (error) {
    return fail(id, -32603, error?.message || String(error))
  }
}

export function startMcpStdio(options = {}) {
  const defaultWorkspace = path.resolve(options.defaultWorkspace || process.cwd())
  const input = options.input || process.stdin
  const output = options.output || process.stdout
  const rl = readline.createInterface({ input, crlfDelay: Infinity })
  const write = (payload) => {
    if (payload) output.write(`${JSON.stringify(payload)}\n`)
  }
  rl.on('line', async (line) => {
    const trimmed = line.trim()
    if (!trimmed) return
    let message
    try {
      message = JSON.parse(trimmed)
    } catch {
      write(fail(null, -32700, 'Parse error'))
      return
    }
    const response = await handleMcpMessage(message, { defaultWorkspace })
    write(response)
  })
  output.write('') // keep stream flowing; no banner on stdout
  return rl
}
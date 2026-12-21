/**
 * Minimal zero-dependency MCP server over stdio (newline-delimited JSON-RPC 2.0).
 * Exposes the same canonical tools used by the DSH plugin and CLI so any MCP-capable
 * agent (Claude Code/Desktop, Codex, Cursor, etc.) can use Game Harness.
 */
import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'
import { callTool, listMcpTools } from './tools.mjs'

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
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'game-harness', version: cachedVersion },
          instructions: 'Game Harness: Unity game development execution loop. Call game_project_get first. Project mode "guided" enforces gates/evidence; mode "free" (set via game_project_update) removes workflow limits for strong agents. Workspace defaults to the server cwd or --workspace.',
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
        return ok(id, { resources: [] })
      case 'prompts/list':
        return ok(id, { prompts: [] })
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
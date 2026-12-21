/**
 * dsh-game-harness — DeepSeek Harness adapter for Game Harness.
 * All behavior lives in lib/tools.mjs; the same tools are also exposed by the
 * standalone CLI/MCP software edition (bin/game-harness.mjs, lib/mcp.mjs).
 */
import { tools as catalogTools, SKILL, callTool } from './lib/tools.mjs'

export const name = 'game-harness'
export const inject = ['tools']

const TEXT_OUTPUT = {
  schema: {
    type: 'object',
    additionalProperties: false,
    properties: { text: { type: 'string' } },
    required: ['text'],
  },
  render(_args, value) {
    return [{ type: 'text', text: value.text }]
  },
}

function errorText(error) {
  const code = error?.code || 'GAME_HARNESS_ERROR'
  return `Game Harness error [${code}]: ${error?.message || String(error)}`
}

function defaultWorkspace(exec) {
  const cwd = exec?.agent?.session?.header?.cwd
  return typeof cwd === 'string' && cwd.trim() ? cwd : process.cwd()
}

export const skill = SKILL

export const tools = catalogTools.map(tool => ({
  name: tool.name,
  host: 'independent',
  description: tool.description,
  parameters: tool.inputSchema,
  output: TEXT_OUTPUT,
  async execute(args, exec) {
    try {
      const text = await callTool(tool.name, args || {}, { defaultWorkspace: defaultWorkspace(exec) })
      return { text }
    } catch (error) {
      return { text: errorText(error) }
    }
  },
}))

export function apply(ctx) {
  if (!ctx || !ctx.tools || typeof ctx.tools.register !== 'function') {
    throw new Error('game-harness requires the DSH tools service')
  }
  for (const tool of tools) ctx.tools.register(tool)

  const registerSkill = (host) => {
    if (host?.skills && typeof host.skills.register === 'function') host.skills.register(skill)
  }
  if (typeof ctx.inject === 'function') {
    try {
      ctx.inject(['skills'], registerSkill)
    } catch {
      // Skill registration is optional; tools still work without it.
    }
  }
}
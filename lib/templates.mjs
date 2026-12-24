/**
 * Workspace template detection (marker files under UnityProject).
 */
import fs from 'node:fs'
import path from 'node:path'
import { resolveWorkspace, readProject } from './harness.mjs'
import { unityProjectPath } from './engines.mjs'
import { SCAFFOLD_TEMPLATES } from './scaffold.mjs'

/** Detect which template marker exists in UnityProject; returns template id or null. */
export function detectWorkspaceTemplate(workspace, project = null) {
  const ws = resolveWorkspace(workspace)
  const proj = project || readProject(ws)
  const unityProject = unityProjectPath(proj, ws)
  for (const [key, tpl] of Object.entries(SCAFFOLD_TEMPLATES)) {
    if (fs.existsSync(path.join(unityProject, tpl.marker))) return key
  }
  return null
}
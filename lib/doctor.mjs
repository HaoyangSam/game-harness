/**
 * `game-harness doctor --fix`（启动器的「修复环境」按钮）：只做幂等、不会覆盖用户内容的修复。
 * 能修的：~/.game-harness 目录、工程缺失的 docs 目录、缺的编辑器桥文件 / 打包脚本、整个 Unity 工程缺失时套用默认起手模板。
 * 不能修的（写进 manual 让用户手动做）：没装 Unity、没登录激活、还没有选择起手模板。
 */
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { resolveWorkspace, readProject, harnessDir } from './harness.mjs'
import { detectEngines, formatEngineStatus, unityProjectPath } from './engines.mjs'
import { ensureUnityBridge, ensureUnityBuildScript } from './unity.mjs'
import { scaffoldUnityProject, DEFAULT_SCAFFOLD_TEMPLATE } from './scaffold.mjs'
import { listSnapshots } from './snapshots.mjs'

export function doctorFix(workspace, options = {}) {
  const ws = resolveWorkspace(workspace)
  const home = options.home || os.homedir()
  const lines = []
  const fixed = []
  const manual = []
  const say = (tag, text) => lines.push(`[${tag}] ${text}`)

  // 1) 引擎状态（只读展示）
  const detection = detectEngines({})
  lines.push(formatEngineStatus(detection))
  const unityOk = !!(detection.unity && detection.unity.selected)

  // 2) ~/.game-harness 目录
  const globalDir = path.join(home, '.game-harness')
  if (fs.existsSync(globalDir)) {
    say('正常', `${globalDir} 在`)
  } else {
    fs.mkdirSync(globalDir, { recursive: true })
    fixed.push(globalDir)
    say('已修复', `创建了 ${globalDir}`)
  }

  // 3) 游戏工程相关
  const projectFile = path.join(harnessDir(ws), 'project.json')
  const hasProject = fs.existsSync(projectFile)
  if (!hasProject) {
    say('提示', '这个目录还没有游戏工程：先初始化项目并选择起手模板（默认是割草幸存者）')
  } else {
    const project = readProject(ws)

    // 3a) docs 目录
    const docDirs = ['docs', 'docs/design', 'docs/qa', 'docs/evidence', 'docs/assets']
    const missingDocs = docDirs.filter(rel => !fs.existsSync(path.join(ws, rel)))
    if (missingDocs.length) {
      for (const rel of missingDocs) fs.mkdirSync(path.join(ws, rel), { recursive: true })
      fixed.push(...missingDocs)
      say('已修复', `补齐了目录：${missingDocs.join('、')}`)
    } else {
      say('正常', 'docs 目录齐全')
    }

    // 3b) Unity 工程
    const unityProject = unityProjectPath(project, ws)
    const unityProjectExists = fs.existsSync(path.join(unityProject, 'ProjectSettings', 'ProjectVersion.txt'))
    if (!unityProjectExists) {
      try {
        scaffoldUnityProject(ws, { template: DEFAULT_SCAFFOLD_TEMPLATE })
        fixed.push(`scaffold:${DEFAULT_SCAFFOLD_TEMPLATE}`)
        say('已修复', `缺少 Unity 工程，已套用默认起手模板（${DEFAULT_SCAFFOLD_TEMPLATE}）`)
      } catch (error) {
        manual.push('scaffold')
        say('需要你手动', `套用模板失败：${error && error.message ? error.message : error}`)
      }
    } else {
      try {
        const bridge = ensureUnityBridge(project, ws)
        if (bridge.installedNow) {
          fixed.push('bridge')
          say('已修复', '补齐了编辑器桥文件（Assets/GameHarness/Editor/HarnessBridge.cs）')
        } else {
          say('正常', '编辑器桥文件在')
        }
      } catch (error) {
        manual.push('bridge')
        say('需要你手动', `编辑器桥文件补不了：${error && error.message ? error.message : error}`)
      }
      try {
        const build = ensureUnityBuildScript(project, ws)
        if (build.installedNow) {
          fixed.push('build-script')
          say('已修复', '补齐了打包脚本（BuildGame.cs）')
        } else {
          say('正常', '打包脚本在')
        }
      } catch (error) {
        manual.push('build-script')
        say('需要你手动', `打包脚本补不了：${error && error.message ? error.message : error}`)
      }
    }

    // 3c) 快照索引可读
    try {
      const snaps = listSnapshots(ws)
      say('正常', `快照索引可读（${snaps.length} 份存档）`)
    } catch (error) {
      manual.push('snapshots')
      say('需要你手动', `快照索引读不了：${error && error.message ? error.message : error}`)
    }
  }

  // 4) Unity 编辑器缺失 → 只能手动装（需要账号和许可）
  if (!unityOk) {
    manual.push('unity')
    say('需要你手动', '没找到 Unity 编辑器：请安装 Unity Hub，登录 Unity 账号后安装 Unity 6000.7.1f1')
  }

  return {
    ok: manual.length === 0,
    workspace: ws,
    fixed,
    manual,
    text: lines.join('\n'),
  }
}
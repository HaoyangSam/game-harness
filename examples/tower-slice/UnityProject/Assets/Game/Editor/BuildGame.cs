using System;
using System.Collections.Generic;
using System.IO;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEngine;

namespace GameHarness.EditorTools
{
    /// <summary>
    /// Batch entry point used by `game_preset_run` (preset: unity_build_windows).
    /// Builds ONLY the enabled scenes already present in EditorBuildSettings.
    /// If no scene is enabled (or an enabled scene file is missing), the build fails
    /// explicitly: call game_unity_editor set_build_scenes first. Never auto-discovers
    /// other scenes under Assets or invents placeholder scenes.
    /// Override output directory with the GAME_HARNESS_BUILD_DIR environment variable.
    /// </summary>
    public static class BuildGame
    {
        public static void BuildWindows()
        {
            string projectRoot = Path.GetFullPath(Path.Combine(Application.dataPath, ".."));
            string outDir = Environment.GetEnvironmentVariable("GAME_HARNESS_BUILD_DIR");
            if (string.IsNullOrWhiteSpace(outDir))
            {
                outDir = Path.Combine(projectRoot, "Builds", "Windows");
            }
            Directory.CreateDirectory(outDir);

            string[] scenes = ResolveScenes(projectRoot);
            Debug.Log($"[GameHarness] Windows build scenes ({scenes.Length}): {string.Join(", ", scenes)}");
            var options = new BuildPlayerOptions
            {
                scenes = scenes,
                locationPathName = Path.Combine(outDir, "GameHarness.exe"),
                target = BuildTarget.StandaloneWindows64,
                options = BuildOptions.None,
            };

            BuildReport report = BuildPipeline.BuildPlayer(options);
            if (report.summary.result != BuildResult.Succeeded)
            {
                throw new Exception(
                    $"GameHarness Windows build failed: {report.summary.result}, errors={report.summary.totalErrors}");
            }
            Debug.Log($"[GameHarness] Windows build succeeded: {report.summary.outputPath} ({report.summary.totalSize} bytes)");
        }

        private static string[] ResolveScenes(string projectRoot)
        {
            var enabled = new List<string>();
            var missing = new List<string>();
            foreach (EditorBuildSettingsScene scene in EditorBuildSettings.scenes)
            {
                if (scene == null || !scene.enabled || string.IsNullOrEmpty(scene.path)) continue;
                if (!File.Exists(ToAbsolutePath(projectRoot, scene.path)))
                {
                    missing.Add(scene.path);
                    continue;
                }
                enabled.Add(scene.path);
            }
            if (missing.Count > 0)
            {
                throw new Exception(
                    "Enabled build scene file(s) missing on disk: " + string.Join(", ", missing)
                    + ". Fix Build Settings or call game_unity_editor set_build_scenes before building.");
            }
            if (enabled.Count == 0)
            {
                throw new Exception(
                    "No enabled scenes in Build Settings. Call game_unity_editor set_build_scenes with the intended scenes before building; BuildGame will not include every scene under Assets.");
            }
            return enabled.ToArray();
        }

        private static string ToAbsolutePath(string projectRoot, string assetPath)
        {
            return Path.Combine(projectRoot, assetPath.Replace('/', Path.DirectorySeparatorChar));
        }
    }
}
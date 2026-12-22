using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace GameHarness.EditorTools
{
    /// <summary>
    /// Batch entry point used by `game_preset_run` (preset: unity_build_windows).
    /// Prefers enabled scenes from EditorBuildSettings; falls back to all scenes under Assets,
    /// or creates a minimal placeholder scene when the project has none.
    /// Override output directory with the GAME_HARNESS_BUILD_DIR environment variable.
    /// </summary>
    public static class BuildGame
    {
        private const string PlaceholderScenePath = "Assets/Game/Scenes/Main.unity";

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
            foreach (EditorBuildSettingsScene scene in EditorBuildSettings.scenes)
            {
                if (scene != null && scene.enabled && !string.IsNullOrEmpty(scene.path)
                    && File.Exists(ToAbsolutePath(projectRoot, scene.path)))
                {
                    enabled.Add(scene.path);
                }
            }
            if (enabled.Count > 0) return enabled.ToArray();

            string[] guids = AssetDatabase.FindAssets("t:Scene", new[] { "Assets" });
            var discovered = guids
                .Select(AssetDatabase.GUIDToAssetPath)
                .Where(scenePath => !string.IsNullOrEmpty(scenePath)
                    && scenePath.EndsWith(".unity", StringComparison.OrdinalIgnoreCase)
                    && File.Exists(ToAbsolutePath(projectRoot, scenePath)))
                .Distinct()
                .OrderBy(scenePath => scenePath, StringComparer.Ordinal)
                .ToArray();
            if (discovered.Length > 0)
            {
                Debug.Log($"[GameHarness] No enabled build scenes; using {discovered.Length} scene(s) found under Assets.");
                return discovered;
            }

            EnsurePlaceholderScene(projectRoot);
            return new[] { PlaceholderScenePath };
        }

        private static string ToAbsolutePath(string projectRoot, string assetPath)
        {
            return Path.Combine(projectRoot, assetPath.Replace('/', Path.DirectorySeparatorChar));
        }

        private static void EnsurePlaceholderScene(string projectRoot)
        {
            string absoluteScenePath = ToAbsolutePath(projectRoot, PlaceholderScenePath);
            if (!File.Exists(absoluteScenePath))
            {
                string dir = Path.GetDirectoryName(absoluteScenePath);
                if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
                var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
                var marker = new GameObject("GameHarness Placeholder Scene");
                marker.transform.position = Vector3.zero;
                EditorSceneManager.SaveScene(scene, PlaceholderScenePath);
                AssetDatabase.Refresh();
            }
            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(PlaceholderScenePath, true) };
        }
    }
}
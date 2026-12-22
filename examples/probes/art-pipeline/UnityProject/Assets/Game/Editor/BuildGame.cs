using System;
using System.IO;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace GameHarness.EditorTools
{
    /// <summary>
    /// Batch entry point used by `game_preset_run` (preset: unity_build_windows).
    /// Creates a minimal scene if none exists, then builds a Windows x64 player.
    /// Override output directory with the GAME_HARNESS_BUILD_DIR environment variable.
    /// </summary>
    public static class BuildGame
    {
        private const string ScenePath = "Assets/Game/Scenes/Main.unity";

        public static void BuildWindows()
        {
            string projectRoot = Path.GetFullPath(Path.Combine(Application.dataPath, ".."));
            string outDir = Environment.GetEnvironmentVariable("GAME_HARNESS_BUILD_DIR");
            if (string.IsNullOrWhiteSpace(outDir))
            {
                outDir = Path.Combine(projectRoot, "Builds", "Windows");
            }
            Directory.CreateDirectory(outDir);

            EnsureScene();
            var options = new BuildPlayerOptions
            {
                scenes = new[] { ScenePath },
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

        private static void EnsureScene()
        {
            if (!File.Exists(ScenePath))
            {
                string dir = Path.GetDirectoryName(ScenePath);
                if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
                var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
                var marker = new GameObject("GameHarness Placeholder Scene");
                marker.transform.position = Vector3.zero;
                EditorSceneManager.SaveScene(scene, ScenePath);
                AssetDatabase.Refresh();
            }
            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(ScenePath, true) };
        }
    }
}
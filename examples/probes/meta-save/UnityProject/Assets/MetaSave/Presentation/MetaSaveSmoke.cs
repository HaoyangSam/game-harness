using System;
using System.Collections;
using System.IO;
using UnityEngine;

namespace GameHarness.MetaSave
{
    /// <summary>
    /// Runtime smoke for the standalone probe: only activates with -meta-smoke.
    /// Exercises disk persistence under Application.persistentDataPath across a reload,
    /// logs a single [GameHarness] line, then quits with 0/1.
    /// </summary>
    public sealed class MetaSaveSmoke : MonoBehaviour
    {
        private const string Flag = "-meta-smoke";

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        private static void Bootstrap()
        {
            if (Array.IndexOf(Environment.GetCommandLineArgs(), Flag) < 0) return;
            var go = new GameObject("MetaSaveSmoke");
            DontDestroyOnLoad(go);
            go.AddComponent<MetaSaveSmoke>();
        }

        private IEnumerator Start()
        {
            yield return null;
            int exitCode = 0;
            string path = "";
            try
            {
                string dir = Path.Combine(Application.persistentDataPath, "metasave-probe");
                if (Directory.Exists(dir)) Directory.Delete(dir, true);
                path = MetaProgressStore.DefaultPath(dir);
                MetaRecord first = MetaProgressStore.LoadOrCreate(path);
                first.RecordRun(false, 4, 9, 42);
                first.RecordRun(true, 10, 35, 100);
                MetaProgressStore.Save(path, first);

                MetaRecord reloaded = MetaProgressStore.LoadOrCreate(path);
                bool ok = reloaded.Runs == 2
                    && reloaded.Wins == 1
                    && reloaded.BestFloor == 10
                    && reloaded.BestKills == 35
                    && reloaded.BestWinSteps == 100
                    && reloaded.TotalKills == 44;
                Debug.Log($"[GameHarness] meta-smoke-{(ok ? "ok" : "fail")} runs={reloaded.Runs} wins={reloaded.Wins} bestFloor={reloaded.BestFloor} bestKills={reloaded.BestKills} bestWinSteps={reloaded.BestWinSteps} path={path}");
                if (!ok) exitCode = 1;
            }
            catch (Exception error)
            {
                Debug.LogError($"[GameHarness] meta-smoke-error path={path} {error}");
                exitCode = 1;
            }
            yield return null;
            Application.Quit(exitCode);
        }
    }
}
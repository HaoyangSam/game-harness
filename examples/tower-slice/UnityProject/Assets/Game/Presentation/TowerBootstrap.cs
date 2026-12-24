using UnityEngine;

namespace GameHarness.Presentation
{
    /// <summary>在任意场景自动挂载塔防 App（Main 场景保持空白，无需手工接线）。</summary>
    public static class TowerBootstrap
    {
        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        private static void AutoStart()
        {
            if (Object.FindFirstObjectByType<TowerGameApp>() != null) return;
            var go = new GameObject("TowerGameApp");
            Object.DontDestroyOnLoad(go);
            go.AddComponent<TowerGameApp>();
        }
    }
}
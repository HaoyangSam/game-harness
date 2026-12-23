using UnityEngine;

namespace GameHarness.Presentation
{
    /// <summary>在任意场景自动挂载割草幸存者 App（Main 场景保持空白，无需手工接线）。</summary>
    public static class SurvivorBootstrap
    {
        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        private static void AutoStart()
        {
            if (Object.FindFirstObjectByType<SurvivorGameApp>() != null) return;
            var go = new GameObject("SurvivorGameApp");
            Object.DontDestroyOnLoad(go);
            go.AddComponent<SurvivorGameApp>();
        }
    }
}
using UnityEngine;

namespace GameHarness.Presentation
{
    /// <summary>
    /// Auto-starts the placeholder UI app in any scene (including the minimal empty Main scene),
    /// so builds and Editor Play Mode work without hand-wired scene references.
    /// </summary>
    public static class GameBootstrap
    {
        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        private static void AutoStart()
        {
            if (Object.FindFirstObjectByType<GridGameApp>() != null) return;
            var go = new GameObject("GridGameApp");
            Object.DontDestroyOnLoad(go);
            go.AddComponent<GridGameApp>();
        }
    }
}
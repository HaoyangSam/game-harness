using System;
using System.Collections;
using System.Collections.Generic;
using UnityEngine;

namespace GameHarness.RollBall
{
    /// <summary>
    /// Auto-starts the 3D RollBall probe in any scene so the project stays scene-wiring free.
    /// </summary>
    public static class RollBallBootstrap
    {
        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        private static void AutoStart()
        {
            if (UnityEngine.Object.FindFirstObjectByType<RollBallGame>() != null) return;
            var go = new GameObject("RollBallGame");
            UnityEngine.Object.DontDestroyOnLoad(go);
            go.AddComponent<RollBallGame>();
        }
    }
}
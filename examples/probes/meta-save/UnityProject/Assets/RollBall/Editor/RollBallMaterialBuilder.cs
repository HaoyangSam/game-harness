using System.IO;
using UnityEditor;
using UnityEngine;

namespace GameHarness.RollBall.EditorTools
{
    /// <summary>
    /// One-off editor builder: produces a Resources material so the built player includes
    /// a usable built-in shader instead of stripping it (which renders magenta meshes).
    /// </summary>
    public static class RollBallMaterialBuilder
    {
        public static void EnsureRuntimeMaterial()
        {
            const string dir = "Assets/RollBall/Resources";
            const string path = dir + "/RuntimeColor.mat";
            if (!AssetDatabase.IsValidFolder(dir))
            {
                AssetDatabase.CreateFolder("Assets/RollBall", "Resources");
            }
            if (!File.Exists(path))
            {
                Shader shader = Shader.Find("Standard");
                if (shader == null) throw new System.Exception("Standard shader not found");
                var material = new Material(shader) { name = "RuntimeColor" };
                AssetDatabase.CreateAsset(material, path);
                AssetDatabase.SaveAssets();
                AssetDatabase.Refresh();
            }
            Debug.Log("[GameHarness] RollBall runtime material ready: " + path);
        }
    }
}
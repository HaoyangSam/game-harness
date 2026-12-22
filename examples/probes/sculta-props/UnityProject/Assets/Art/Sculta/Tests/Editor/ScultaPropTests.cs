using NUnit.Framework;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace GameHarness.Sculta.Tests
{
    public class ScultaPropTests
    {
        private const string Root = "Assets/Art/Sculta/";
        private const string ScenePath = "Assets/Art/ScultaShowcase.unity";

        private static void AssertMesh(string file, float sx, float sy, float sz, int tris)
        {
            Mesh mesh = AssetDatabase.LoadAssetAtPath<Mesh>(Root + file + ".obj");
            Assert.IsNotNull(mesh, "mesh asset missing: " + file + ".obj");
            Vector3 size = mesh.bounds.size;
            Assert.AreEqual(sx, size.x, 0.03f, file + " bounds.x");
            Assert.AreEqual(sy, size.y, 0.03f, file + " bounds.y");
            Assert.AreEqual(sz, size.z, 0.03f, file + " bounds.z");
            Assert.AreEqual(tris, mesh.triangles.Length / 3, file + " triangle count");
            Assert.Greater(mesh.vertexCount, 0, file + " vertex count");
        }

        [Test]
        public void ImportedPropsMatchManifestSizeAndTopology()
        {
            AssertMesh("crate", 0.98f, 0.98f, 0.80f, 172);
            AssertMesh("barrel", 0.76f, 0.76f, 0.90f, 160);
            AssertMesh("platform", 2.00f, 2.00f, 0.25f, 44);
            AssertMesh("door", 1.00f, 0.21f, 2.00f, 108);
            AssertMesh("barrier", 1.60f, 0.55f, 0.56f, 160);
            AssertMesh("wall_module", 2.00f, 0.25f, 2.00f, 228);
            AssertMesh("pipe", 0.56f, 0.56f, 0.80f, 224);
            AssertMesh("gear", 0.84f, 0.84f, 0.18f, 704);
        }

        [Test]
        public void ShowcaseSceneContainsAssembledPropsWithCollidersAndMaterials()
        {
            Scene scene = EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Additive);
            try
            {
                GameObject assembly = null;
                int meshes = 0;
                int meshColliders = 0;
                int materials = 0;
                foreach (GameObject root in scene.GetRootGameObjects())
                {
                    if (root.name == "ScultaAssembly") assembly = root;
                    foreach (Transform t in root.GetComponentsInChildren<Transform>(true))
                    {
                        MeshFilter filter = t.GetComponent<MeshFilter>();
                        if (filter == null) continue;
                        meshes += 1;
                        Assert.IsNotNull(filter.sharedMesh, t.name + " sharedMesh");
                        MeshRenderer renderer = t.GetComponent<MeshRenderer>();
                        Assert.IsNotNull(renderer, t.name + " MeshRenderer");
                        if (renderer.sharedMaterial != null) materials += 1;
                        MeshCollider collider = t.GetComponent<MeshCollider>();
                        if (collider != null && collider.sharedMesh == filter.sharedMesh) meshColliders += 1;
                    }
                }

                Assert.AreEqual(14, meshes, "mesh object count");
                Assert.AreEqual(14, meshColliders, "MeshCollider count");
                Assert.AreEqual(14, materials, "material assignment count");
                Assert.IsNotNull(assembly, "ScultaAssembly root");
                Assert.AreEqual(11, assembly.transform.childCount, "ScultaAssembly children");
                Transform deck = assembly.transform.Find("PlatformDeck");
                Assert.IsNotNull(deck, "PlatformDeck");
                Assert.AreEqual(4, deck.childCount, "PlatformDeck children");

                Transform crate = assembly.transform.Find("Crate");
                Transform crateTop = assembly.transform.Find("CrateTop");
                Assert.IsNotNull(crate, "Crate");
                Assert.IsNotNull(crateTop, "CrateTop");
                Assert.AreEqual(0.8f, crateTop.localPosition.y - crate.localPosition.y, 0.001f, "stacked crate spacing");

                Transform pipeLying = assembly.transform.Find("PipeLying");
                Assert.IsNotNull(pipeLying, "PipeLying");
                Assert.AreEqual(0.25f, pipeLying.localPosition.y - 0.28f, 0.001f, "lying pipe rests on deck top");
            }
            finally
            {
                EditorSceneManager.CloseScene(scene, true);
            }
        }
    }
}

using System.Collections.Generic;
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
        private const string ArenaScenePath = "Assets/Game/ScultaArena.unity";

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

        [Test]
        public void PlayableArenaSceneHasBatchAssembledPropsAndClearSmokePath()
        {
            Vector3[] pickupPositions =
            {
                new Vector3(-6f, 0.6f, 5f),
                new Vector3(5f, 0.6f, 6f),
                new Vector3(-5f, 0.6f, -4f),
                new Vector3(6f, 0.6f, -3f),
                new Vector3(0f, 0.6f, 7f),
                new Vector3(0f, 0.6f, -7f),
            };
            Scene scene = EditorSceneManager.OpenScene(ArenaScenePath, OpenSceneMode.Additive);
            try
            {
                GameObject arena = null;
                var meshNames = new HashSet<string>();
                int materials = 0;
                int colliders = 0;
                foreach (GameObject root in scene.GetRootGameObjects())
                {
                    if (root.name == "ScultaArena") arena = root;
                    foreach (Transform t in root.GetComponentsInChildren<Transform>(true))
                    {
                        MeshFilter filter = t.GetComponent<MeshFilter>();
                        if (filter == null) continue;
                        meshNames.Add(t.name);
                        Assert.IsNotNull(filter.sharedMesh, t.name + " sharedMesh");
                        MeshRenderer renderer = t.GetComponent<MeshRenderer>();
                        Assert.IsNotNull(renderer, t.name + " MeshRenderer");
                        if (renderer.sharedMaterial != null) materials += 1;
                        MeshCollider collider = t.GetComponent<MeshCollider>();
                        if (collider != null && collider.sharedMesh == filter.sharedMesh)
                        {
                            colliders += 1;
                            Bounds bounds = collider.bounds;
                            bool blocksSmoke = bounds.max.x > -0.5f && bounds.min.x < 4.8f
                                && bounds.max.z > -1.2f && bounds.min.z < 1.2f;
                            Assert.IsFalse(blocksSmoke, t.name + " blocks the +X RollBall smoke corridor");
                            foreach (Vector3 pickup in pickupPositions)
                            {
                                float dx = Mathf.Max(Mathf.Max(bounds.min.x - pickup.x, 0f), pickup.x - bounds.max.x);
                                float dz = Mathf.Max(Mathf.Max(bounds.min.z - pickup.z, 0f), pickup.z - bounds.max.z);
                                Assert.Greater(Mathf.Sqrt(dx * dx + dz * dz), 0.8f,
                                    t.name + " is too close to RollBall pickup at " + pickup);
                            }
                        }
                    }
                }

                Assert.IsNotNull(arena, "ScultaArena root");
                Assert.AreEqual(18, arena.transform.childCount, "ScultaArena children");
                Assert.AreEqual(18, meshNames.Count, "arena mesh object count");
                Assert.AreEqual(18, colliders, "arena MeshCollider count");
                Assert.AreEqual(18, materials, "arena material assignment count");
                Assert.IsTrue(meshNames.Contains("Crate_A_Top"), "stacked top crate");
                Assert.IsTrue(meshNames.Contains("Pipe_Lying"), "lying pipe");
                Assert.IsTrue(meshNames.Contains("NorthWall_C"), "north wall module");

                Transform crate = arena.transform.Find("Crate_A");
                Transform crateTop = arena.transform.Find("Crate_A_Top");
                Assert.IsNotNull(crate, "Crate_A");
                Assert.IsNotNull(crateTop, "Crate_A_Top");
                Assert.AreEqual(0.8f, crateTop.localPosition.y - crate.localPosition.y, 0.001f, "stacked crate spacing");
                Transform pipeLying = arena.transform.Find("Pipe_Lying");
                Assert.IsNotNull(pipeLying, "Pipe_Lying");
                Assert.AreEqual(0.28f, pipeLying.localPosition.y, 0.001f, "lying pipe rests on the floor");
            }
            finally
            {
                EditorSceneManager.CloseScene(scene, true);
            }
        }
    }
}

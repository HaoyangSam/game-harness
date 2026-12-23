using NUnit.Framework;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace GameHarness.PrefabLab.Tests
{
    public class PrefabEditTests
    {
        private const string PrefabPath = "Assets/PrefabLab/Gate.prefab";
        private const string AccentMaterialPath = "Assets/PrefabLab/Accent.mat";
        private const string DarkMaterialPath = "Assets/PrefabLab/Dark.mat";

        private static GameObject LoadPrefab()
        {
            GameObject prefab = AssetDatabase.LoadAssetAtPath<GameObject>(PrefabPath);
            Assert.IsNotNull(prefab, "Gate.prefab should load as a prefab asset");
            return prefab;
        }

        private static Transform RequireChild(Transform parent, string path)
        {
            Transform child = parent.Find(path);
            Assert.IsNotNull(child, "Expected child path: " + path);
            return child;
        }

        private static void AssertMaterialPath(Renderer renderer, string expectedPath)
        {
            Assert.IsNotNull(renderer, "Renderer should exist");
            Assert.IsNotNull(renderer.sharedMaterial, "Renderer should have a shared material");
            Assert.AreEqual(expectedPath, AssetDatabase.GetAssetPath(renderer.sharedMaterial));
        }

        private static void AssertEditedHierarchy(GameObject root)
        {
            Assert.AreEqual("Gate", root.name);
            Assert.AreEqual(5, root.GetComponentsInChildren<Transform>(true).Length, "Gate should contain 5 transforms after the batch edit");
            Assert.IsNull(root.transform.Find("Trim"), "Trim should have been renamed");
            Assert.IsNull(root.transform.Find("Temp"), "Temp should have been added and deleted in the same batch");
            Assert.IsNull(root.transform.Find("Banner"), "Banner should have been reparented under Mount");
            Assert.IsNull(root.transform.Find("BodyMutated"), "A failed batch must not persist the rename step");
            Assert.IsNull(root.transform.Find("Missing"), "A failed batch must not create missing paths");

            Transform body = RequireChild(root.transform, "Body");
            Assert.IsNotNull(body.GetComponent<MeshFilter>());
            Assert.IsNotNull(body.GetComponent<BoxCollider>());
            Assert.IsNotNull(body.GetComponent<MeshRenderer>());
            Assert.IsNull(body.GetComponent<Rigidbody>(), "Body should not gain components from the Finial steps");
            Assert.AreEqual(new Vector3(0f, 1.2f, 0f), body.localPosition);
            Assert.AreEqual(new Vector3(1.5f, 2f, 0.5f), body.localScale);
            AssertMaterialPath(body.GetComponent<Renderer>(), AccentMaterialPath);

            Transform finial = RequireChild(root.transform, "Finial");
            Assert.IsNotNull(finial.GetComponent<MeshRenderer>());
            Assert.IsNull(finial.GetComponent<SphereCollider>(), "SphereCollider should be removed by remove_component");
            Assert.IsNotNull(finial.GetComponent<MeshFilter>());
            Rigidbody rigidbody = finial.GetComponent<Rigidbody>();
            Assert.IsNotNull(rigidbody, "Rigidbody should be added by add_component");
            Assert.AreEqual(3.25f, rigidbody.mass, 1e-5f, "set_component should overwrite the mass added earlier in the batch");
            Assert.IsFalse(rigidbody.useGravity);
            Assert.AreEqual(new Vector3(0f, 2.3f, 0f), finial.localPosition);
            Assert.AreEqual(new Vector3(0.5f, 0.5f, 0.5f), finial.localScale);
            AssertMaterialPath(finial.GetComponent<Renderer>(), DarkMaterialPath);

            Transform mount = RequireChild(root.transform, "Mount");
            Assert.AreEqual(1, mount.childCount, "Banner should be the only child of Mount");
            Assert.AreEqual(new Vector3(0f, 2.8f, 0f), mount.localPosition);
            Transform banner = RequireChild(mount, "Banner");
            Assert.IsNotNull(banner.GetComponent<BoxCollider>());
            Assert.IsNotNull(banner.GetComponent<MeshRenderer>());
            Assert.AreEqual(new Vector3(0f, 0.3f, 0f), banner.localPosition);
            Assert.AreEqual(new Vector3(0.6f, 0.2f, 0.1f), banner.localScale);
            AssertMaterialPath(banner.GetComponent<Renderer>(), AccentMaterialPath);
        }

        [Test]
        public void GatePrefabStructureMatchesBatchEdits()
        {
            GameObject prefab = LoadPrefab();
            AssertEditedHierarchy(prefab);

            Material accent = AssetDatabase.LoadAssetAtPath<Material>(AccentMaterialPath);
            Material dark = AssetDatabase.LoadAssetAtPath<Material>(DarkMaterialPath);
            Assert.IsNotNull(accent, "Accent.mat should load");
            Assert.IsNotNull(dark, "Dark.mat should load");
        }

        [Test]
        public void EditedPrefabInstantiatesWithExpectedComponents()
        {
            GameObject prefab = LoadPrefab();
            Scene scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            GameObject instance = PrefabUtility.InstantiatePrefab(prefab, scene) as GameObject;
            Assert.IsNotNull(instance, "Edited prefab should instantiate into an empty scene");
            AssertEditedHierarchy(instance);
            Assert.AreEqual(new Vector3(0f, 3.1f, 0f), instance.transform.Find("Mount/Banner").position, "Banner world position should reflect Mount(2.8) + Banner(0.3)");
        }
    }
}
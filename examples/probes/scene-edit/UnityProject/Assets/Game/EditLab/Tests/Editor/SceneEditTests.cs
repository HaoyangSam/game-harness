using NUnit.Framework;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace GameHarness.SceneEdit.Tests
{
    public class SceneEditTests
    {
        private const string ScenePath = "Assets/Game/EditLab.unity";
        private const string PrefabPath = "Assets/Game/EditLab/Marker.prefab";

        private static GameObject FindByPath(Scene scene, string path)
        {
            string[] parts = path.Split('/');
            GameObject current = null;
            foreach (GameObject root in scene.GetRootGameObjects())
            {
                if (root.name == parts[0])
                {
                    current = root;
                    break;
                }
            }
            if (current == null) return null;
            for (int i = 1; i < parts.Length; i++)
            {
                Transform child = current.transform.Find(parts[i]);
                if (child == null) return null;
                current = child.gameObject;
            }
            return current;
        }

        [Test]
        public void EditedSceneReflectsSetObjectReparentDeleteAndPrefabInstances()
        {
            Scene scene = EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
            Assert.AreEqual(4, scene.rootCount, "root objects: Main Camera, Directional Light, EditLab, Marker_B");

            GameObject editLab = FindByPath(scene, "EditLab");
            Assert.IsNotNull(editLab, "EditLab root missing");
            Assert.AreEqual(2, editLab.transform.childCount, "EditLab children: Hero and Group only");

            GameObject hero = FindByPath(scene, "EditLab/Hero");
            Assert.IsNotNull(hero, "Target should have been renamed to Hero");
            Assert.IsNull(FindByPath(scene, "EditLab/Target"), "old Target path should be gone");
            Assert.AreEqual(new Vector3(1f, 2f, 3f), hero.transform.localPosition, "Hero local position");
            Assert.AreEqual(90f, Mathf.DeltaAngle(0f, hero.transform.localEulerAngles.y), 0.01f, "Hero local Y rotation");
            Assert.AreEqual(new Vector3(2f, 2f, 2f), hero.transform.localScale, "Hero local scale");
            Assert.IsTrue(hero.activeSelf, "Hero should be re-activated after active=false then active=true");

            Assert.IsNull(FindByPath(scene, "EditLab/Hero/Child"), "old child path should be gone after reparent");
            GameObject movedChild = FindByPath(scene, "EditLab/Group/MovedChild");
            Assert.IsNotNull(movedChild, "Child should be reparented and renamed to Group/MovedChild");
            Assert.AreSame(FindByPath(scene, "EditLab/Group").transform, movedChild.transform.parent);
            Assert.AreEqual(new Vector3(0f, 1f, 0f), movedChild.transform.localPosition, "reparent keeps local position");
            Assert.AreEqual(new Vector3(0.5f, 0.5f, 0.5f), movedChild.transform.localScale, "reparent keeps local scale");

            Assert.IsNull(FindByPath(scene, "EditLab/Template"), "Template source should be deleted");
            Assert.IsNull(FindByPath(scene, "EditLab/DeleteMe"), "DeleteMe should be deleted");
            Assert.IsNull(FindByPath(scene, "EditLab/Marker_B"), "Marker_B should be moved to scene root");
            Assert.IsNull(FindByPath(scene, "EditLab/Ghost"), "failed missing-prefab instantiate must not create Ghost");
            Assert.IsNull(FindByPath(scene, "Ghost"), "failed missing-prefab instantiate must not create Ghost");

            GameObject group = FindByPath(scene, "EditLab/Group");
            Assert.IsNotNull(group, "Group missing");
            Assert.AreEqual(new Vector3(0f, 2f, 0f), group.transform.localPosition, "Group raised for smoke corridor clearance");
            Assert.AreEqual(2, group.transform.childCount, "Group children: MovedChild and Marker_A");

            GameObject markerA = FindByPath(scene, "EditLab/Group/Marker_A");
            Assert.IsNotNull(markerA, "Marker_A missing");
            Assert.AreEqual(PrefabInstanceStatus.Connected, PrefabUtility.GetPrefabInstanceStatus(markerA));
            Assert.IsTrue(PrefabUtility.IsAnyPrefabInstanceRoot(markerA));
            Assert.AreEqual(new Vector3(2f, 0f, 0f), markerA.transform.localPosition, "Marker_A local position");
            Assert.AreEqual(new Vector3(2f, 2f, 0f), markerA.transform.position, "Marker_A world position combines Group y=2");
            Assert.AreEqual(new Vector3(0f, 3f, 0f), movedChild.transform.position, "MovedChild world position combines Group y=2");
            Assert.AreEqual(45f, Mathf.DeltaAngle(0f, markerA.transform.localEulerAngles.y), 0.01f, "Marker_A local Y rotation");
            Assert.AreEqual(new Vector3(0.5f, 0.5f, 0.5f), markerA.transform.localScale, "Marker_A local scale");
            Renderer markerARenderer = markerA.GetComponent<Renderer>();
            Assert.IsNotNull(markerARenderer, "Marker_A renderer missing");
            Assert.IsNotNull(markerARenderer.sharedMaterial, "Marker_A material missing");
            Assert.AreEqual("Accent", markerARenderer.sharedMaterial.name, "prefab instance keeps Accent material");
            Assert.IsNotNull(markerA.GetComponent<BoxCollider>(), "prefab instance keeps BoxCollider");

            GameObject markerB = FindByPath(scene, "Marker_B");
            Assert.IsNotNull(markerB, "Marker_B should exist at scene root");
            Assert.IsNull(markerB.transform.parent, "Marker_B parent should be null after parent:''");
            Assert.IsTrue(PrefabUtility.IsAnyPrefabInstanceRoot(markerB));
            Assert.AreEqual(new Vector3(0f, 0f, -2f), markerB.transform.localPosition, "Marker_B keeps local position after root reparent");
            Assert.AreEqual(0f, Mathf.DeltaAngle(0f, markerB.transform.localEulerAngles.y), 0.01f, "Marker_B default rotation");
            Assert.AreEqual(Vector3.one, markerB.transform.localScale, "Marker_B default scale");
            Assert.IsNotNull(markerB.GetComponent<Renderer>(), "Marker_B renderer missing");
            Assert.IsNotNull(markerB.GetComponent<BoxCollider>(), "Marker_B BoxCollider missing");

            GameObject prefab = AssetDatabase.LoadAssetAtPath<GameObject>(PrefabPath);
            Assert.IsNotNull(prefab, "Marker.prefab asset missing");
            Assert.AreEqual(PrefabAssetType.Regular, PrefabUtility.GetPrefabAssetType(prefab));
            Assert.IsNotNull(prefab.GetComponent<MeshFilter>(), "prefab MeshFilter missing");
            Assert.IsNotNull(prefab.GetComponent<Renderer>(), "prefab Renderer missing");
            Assert.IsNotNull(prefab.GetComponent<BoxCollider>(), "prefab BoxCollider missing");
            Assert.AreEqual("Accent", prefab.GetComponent<Renderer>().sharedMaterial.name, "prefab keeps Accent material");
        }
    }
}
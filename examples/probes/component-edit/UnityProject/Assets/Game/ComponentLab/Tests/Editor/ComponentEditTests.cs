using GameHarness.ComponentLab;
using NUnit.Framework;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace GameHarness.ComponentLab.Tests
{
    public class ComponentEditTests
    {
        private const string ScenePath = "Assets/Game/ComponentLab/Lab.unity";
        private const string MaterialPath = "Assets/Game/ComponentLab/Accent.mat";
        private const string PrefabPath = "Assets/Game/ComponentLab/Marker.prefab";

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

        private static void AssertColorApproximately(Color expected, Color actual, string message)
        {
            Assert.AreEqual(expected.r, actual.r, 0.001f, message + " r");
            Assert.AreEqual(expected.g, actual.g, 0.001f, message + " g");
            Assert.AreEqual(expected.b, actual.b, 0.001f, message + " b");
            Assert.AreEqual(expected.a, actual.a, 0.001f, message + " a");
        }

        [Test]
        public void EditedSceneReflectsComponentChangesAndBatchPrefabInstances()
        {
            Scene scene = EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single);
            Assert.AreEqual(3, scene.rootCount, "root objects: Main Camera, Directional Light, Lab");

            GameObject lab = FindByPath(scene, "Lab");
            Assert.IsNotNull(lab, "Lab root missing");
            Assert.AreEqual(new Vector3(0f, 2f, 0f), lab.transform.localPosition, "Lab raised above the smoke corridor");
            Assert.AreEqual(4, lab.transform.childCount, "Lab children: Hero, Anchor, Props, Marker_C");

            GameObject hero = FindByPath(scene, "Lab/Hero");
            Assert.IsNotNull(hero, "Lab/Hero missing");
            Assert.AreEqual(Vector3.zero, hero.transform.localPosition, "Hero local position");
            Assert.IsNotNull(hero.GetComponent<BoxCollider>(), "Hero keeps its primitive BoxCollider");
            Assert.IsNull(hero.GetComponent<SphereCollider>(), "SphereCollider should be removed");
            Renderer heroRenderer = hero.GetComponent<Renderer>();
            Assert.IsNotNull(heroRenderer, "Hero renderer missing");
            Assert.AreEqual("Accent", heroRenderer.sharedMaterial.name, "Hero keeps Accent material");

            Rigidbody body = hero.GetComponent<Rigidbody>();
            Assert.IsNotNull(body, "Rigidbody should be added");
            Assert.AreEqual(2.5f, body.mass, 0.0001f, "Rigidbody mass");
            Assert.IsFalse(body.useGravity, "Rigidbody useGravity");
            Assert.IsTrue(body.isKinematic, "Rigidbody isKinematic");

            ProbeTunable tunable = hero.GetComponent<ProbeTunable>();
            Assert.IsNotNull(tunable, "ProbeTunable should be added");
            Assert.AreEqual(4.5f, tunable.speed, 0.0001f, "speed");
            Assert.AreEqual(7, tunable.count, "count");
            Assert.IsTrue(tunable.activeFlag, "activeFlag");
            Assert.AreEqual("hello-harness", tunable.label, "label");
            Assert.AreEqual(new Vector2(0.25f, 0.75f), tunable.uvOffset, "uvOffset");
            Assert.AreEqual(new Vector3(1f, 2f, 3f), tunable.offset, "offset");
            Assert.AreEqual(new Vector4(1f, 2f, 3f, 4f), tunable.weights, "weights");
            AssertColorApproximately(new Color(0.2f, 0.4f, 0.6f, 1f), tunable.tint, "tint");
            Assert.AreEqual(ProbeMode.Fast, tunable.mode, "mode");

            GameObject anchor = FindByPath(scene, "Lab/Anchor");
            Assert.IsNotNull(anchor, "Lab/Anchor missing");
            SphereCollider anchorCollider = anchor.GetComponent<SphereCollider>();
            Assert.IsNotNull(anchorCollider, "Anchor SphereCollider should be added with properties");
            Assert.AreEqual(0.4f, anchorCollider.radius, 0.0001f, "SphereCollider m_Radius set during add_component");
            Assert.AreSame(anchor.transform, tunable.target, "Transform reference target");
            Assert.IsNotNull(tunable.accentMaterial, "Material reference accentMaterial");
            Assert.AreEqual("Accent", tunable.accentMaterial.name, "accentMaterial name");
            Assert.AreEqual(MaterialPath, AssetDatabase.GetAssetPath(tunable.accentMaterial), "accentMaterial asset path");
            Assert.AreSame(AssetDatabase.LoadAssetAtPath<GameObject>(PrefabPath), tunable.markerPrefab, "GameObject reference markerPrefab");

            GameObject props = FindByPath(scene, "Lab/Props");
            Assert.IsNotNull(props, "Lab/Props missing");
            Assert.AreEqual(2, props.transform.childCount, "Props children: Marker_A and Marker_B");

            GameObject markerA = FindByPath(scene, "Lab/Props/Marker_A");
            Assert.IsNotNull(markerA, "Marker_A missing");
            Assert.AreEqual(PrefabInstanceStatus.Connected, PrefabUtility.GetPrefabInstanceStatus(markerA), "Marker_A prefab link");
            Assert.IsTrue(PrefabUtility.IsAnyPrefabInstanceRoot(markerA), "Marker_A prefab root");
            Assert.AreEqual(new Vector3(-1f, 0f, 0f), markerA.transform.localPosition, "Marker_A local position");
            Assert.AreEqual(30f, Mathf.DeltaAngle(0f, markerA.transform.localEulerAngles.y), 0.01f, "Marker_A local Y rotation");
            Assert.AreEqual(new Vector3(0.75f, 0.75f, 0.75f), markerA.transform.localScale, "Marker_A local scale");
            Assert.IsNotNull(markerA.GetComponent<Renderer>(), "Marker_A renderer");
            Assert.IsNotNull(markerA.GetComponent<BoxCollider>(), "Marker_A BoxCollider");

            GameObject markerB = FindByPath(scene, "Lab/Props/Marker_B");
            Assert.IsNotNull(markerB, "Marker_B missing");
            Assert.AreEqual(PrefabInstanceStatus.Connected, PrefabUtility.GetPrefabInstanceStatus(markerB), "Marker_B prefab link");
            Assert.AreEqual(new Vector3(1f, 0f, 0f), markerB.transform.localPosition, "Marker_B local position");
            Assert.AreEqual(Vector3.one, markerB.transform.localScale, "Marker_B default scale");

            GameObject markerC = FindByPath(scene, "Lab/Marker_C");
            Assert.IsNotNull(markerC, "Marker_C missing");
            Assert.AreEqual(PrefabInstanceStatus.Connected, PrefabUtility.GetPrefabInstanceStatus(markerC), "Marker_C prefab link");
            Assert.AreEqual(new Vector3(0f, 1.5f, 0f), markerC.transform.localPosition, "Marker_C local position");
            Assert.AreEqual(new Vector3(0f, 3.5f, 0f), markerC.transform.position, "Marker_C world position combines Lab y=2");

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
using NUnit.Framework;
using RuntimeLab;
using UnityEngine;
using UnityEditor.SceneManagement;

namespace GameHarness.RuntimeLab.Tests
{
    public class RuntimePreviewTests
    {
        [Test]
        public void RuntimeLabSceneHasMoverAndCamera()
        {
            var scene = EditorSceneManager.OpenScene("Assets/RuntimeLab/RuntimeLab.unity", OpenSceneMode.Single);
            Assert.IsTrue(scene.IsValid());

            GameObject cameraObject = FindRoot(scene, "Main Camera");
            Assert.IsNotNull(cameraObject, "Main Camera missing");
            Assert.IsNotNull(cameraObject.GetComponent<Camera>(), "Main Camera has no Camera component");

            GameObject moverObject = FindRoot(scene, "Mover");
            Assert.IsNotNull(moverObject, "Mover missing");
            Assert.IsNotNull(moverObject.GetComponent<Mover>(), "Mover component missing");
            Assert.IsNotNull(FindRoot(scene, "Floor"), "Floor missing");
            Assert.IsNull(GameObject.Find("RuntimeMarker"), "RuntimeMarker must only exist in Play Mode");
        }

        [Test]
        public void MoverPositionAdvancesDeterministicallyWithFrameCount()
        {
            var origin = new Vector3(0f, 1f, 1f);
            Vector3 early = Mover.PositionAtFrame(origin, 3);
            Vector3 late = Mover.PositionAtFrame(origin, 35);

            Assert.AreEqual(-2.4f + 3f * 0.14f, early.x, 1e-4f);
            Assert.AreEqual(1f, early.y, 1e-4f);
            Assert.AreEqual(1f, early.z, 1e-4f);
            Assert.AreEqual(-2.4f + 35f * 0.14f, late.x, 1e-4f);
            Assert.Greater(late.x - early.x, 4f, "Mover must visibly advance between waited frames");
            Assert.AreEqual(early.x, Mover.PositionAtFrame(origin, 3).x, 1e-4f, "PositionAtFrame must be deterministic");
        }

        private static GameObject FindRoot(UnityEngine.SceneManagement.Scene scene, string name)
        {
            foreach (GameObject root in scene.GetRootGameObjects())
            {
                if (root.name == name) return root;
            }
            return null;
        }
    }
}
using NUnit.Framework;
using UnityEditor;
using UnityEngine;

namespace GameHarness.AnimLab.Tests
{
    public class AnimationClipTests
    {
        private const string ClipPath = "Assets/AnimLab/Lift.anim";
        private const string PrefabPath = "Assets/AnimLab/Actor.prefab";
        private const string AccentMaterialPath = "Assets/AnimLab/Accent.mat";
        private const string DarkMaterialPath = "Assets/AnimLab/Dark.mat";

        private static AnimationClip LoadClip()
        {
            AnimationClip clip = AssetDatabase.LoadAssetAtPath<AnimationClip>(ClipPath);
            Assert.IsNotNull(clip, "Lift.anim should load as an animation clip asset");
            return clip;
        }

        private static AnimationCurve FindCurve(AnimationClip clip, string path, string propertyName)
        {
            foreach (EditorCurveBinding binding in AnimationUtility.GetCurveBindings(clip))
            {
                if ((binding.path ?? "") != path) continue;
                if (binding.propertyName != propertyName) continue;
                AnimationCurve curve = AnimationUtility.GetEditorCurve(clip, binding);
                Assert.IsNotNull(curve, "Curve should exist for " + path + "/" + propertyName);
                return curve;
            }
            Assert.Fail("Expected curve binding not found: " + path + " -> " + propertyName);
            return null;
        }

        private static void AssertMaterialPath(Renderer renderer, string expectedPath)
        {
            Assert.IsNotNull(renderer, "Renderer should exist");
            Assert.IsNotNull(renderer.sharedMaterial, "Renderer should have a shared material");
            Assert.AreEqual(expectedPath, AssetDatabase.GetAssetPath(renderer.sharedMaterial));
        }

        [Test]
        public void LiftClipHasExpectedTransformCurves()
        {
            AnimationClip clip = LoadClip();
            Assert.AreEqual(1f, clip.length, 1e-4f, "Clip length should be 1 second");
            Assert.AreEqual(30f, clip.frameRate, 1e-4f, "Clip should use 30 fps");
            Assert.AreEqual(WrapMode.Loop, clip.wrapMode, "Clip should loop");

            EditorCurveBinding[] bindings = AnimationUtility.GetCurveBindings(clip);
            Assert.AreEqual(10, bindings.Length, "Expected 3 position + 3 scale + 4 rotation scalar curves");

            AnimationCurve positionY = FindCurve(clip, "", "m_LocalPosition.y");
            Assert.AreEqual(2, positionY.length);
            Assert.AreEqual(0f, positionY.keys[0].value, 1e-5f);
            Assert.AreEqual(1.5f, positionY.keys[1].value, 1e-5f);
            Assert.AreEqual(0.75f, positionY.Evaluate(0.5f), 1e-4f, "Linear position curve should sample mid-way");

            AnimationCurve scaleX = FindCurve(clip, "", "m_LocalScale.x");
            Assert.AreEqual(1f, scaleX.Evaluate(0f), 1e-4f);
            Assert.AreEqual(1.4f, scaleX.Evaluate(1f), 1e-4f);
            Assert.AreEqual(1.2f, scaleX.Evaluate(0.5f), 1e-3f, "Smooth two-key curve should ease through 1.2 at mid-time");

            AnimationCurve rotationY = FindCurve(clip, "Arm", "m_LocalRotation.y");
            Assert.AreEqual(0f, rotationY.Evaluate(0f), 1e-5f);
            Assert.AreEqual(0.7071068f, rotationY.Evaluate(1f), 1e-4f);
        }

        [Test]
        public void ActorPrefabMatchesAnimationRig()
        {
            GameObject prefab = AssetDatabase.LoadAssetAtPath<GameObject>(PrefabPath);
            Assert.IsNotNull(prefab, "Actor.prefab should load as a prefab asset");
            Assert.AreEqual("Actor", prefab.name);
            Assert.AreEqual(3, prefab.GetComponentsInChildren<Transform>(true).Length, "Actor should contain root + Cube + Arm");

            Transform cube = prefab.transform.Find("Cube");
            Assert.IsNotNull(cube, "Cube should exist under Actor");
            Assert.AreEqual(new Vector3(0f, 0.5f, 0f), cube.localPosition);
            Assert.AreEqual(new Vector3(0.8f, 0.8f, 0.8f), cube.localScale);
            AssertMaterialPath(cube.GetComponent<Renderer>(), AccentMaterialPath);

            Transform arm = prefab.transform.Find("Arm");
            Assert.IsNotNull(arm, "Arm should exist under Actor");
            Assert.AreEqual(new Vector3(0.8f, 0.5f, 0f), arm.localPosition);
            Assert.AreEqual(new Vector3(1.6f, 0.2f, 0.2f), arm.localScale);
            AssertMaterialPath(arm.GetComponent<Renderer>(), DarkMaterialPath);
        }
    }
}
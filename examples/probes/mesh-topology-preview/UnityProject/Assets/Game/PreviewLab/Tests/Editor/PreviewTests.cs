using System.IO;
using NUnit.Framework;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace GameHarness.PreviewLab.Tests
{
    public class PreviewTests
    {
        private static byte[] ReadPreview(string fileName)
        {
            string path = Path.GetFullPath(Path.Combine(Application.dataPath, "../../Previews", fileName));
            Assert.IsTrue(File.Exists(path), "Preview file missing: " + path);
            return File.ReadAllBytes(path);
        }

        private static void AssertPng(byte[] bytes, int expectedWidth, int expectedHeight, string label)
        {
            Assert.Greater(bytes.Length, 1000, label + " should not be a blank stub");
            byte[] signature = { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A };
            for (int i = 0; i < signature.Length; i++)
                Assert.AreEqual(signature[i], bytes[i], label + " PNG signature byte " + i);

            int width = (bytes[16] << 24) | (bytes[17] << 16) | (bytes[18] << 8) | bytes[19];
            int height = (bytes[20] << 24) | (bytes[21] << 16) | (bytes[22] << 8) | bytes[23];
            Assert.AreEqual(expectedWidth, width, label + " width");
            Assert.AreEqual(expectedHeight, height, label + " height");
        }

        [Test]
        public void ScenePreviewPngsHaveExpectedDimensions()
        {
            AssertPng(ReadPreview("scene.png"), 960, 540, "scene");
            AssertPng(ReadPreview("scene-nocamera.png"), 960, 540, "scene-nocamera");
        }

        [Test]
        public void MeshPreviewPngsHaveExpectedDimensions()
        {
            AssertPng(ReadPreview("mesh.png"), 512, 512, "mesh");
            AssertPng(ReadPreview("mesh-tangent.png"), 512, 512, "mesh-tangent");
        }

        [Test]
        public void MaterialPreviewPngHasExpectedDimensions()
        {
            AssertPng(ReadPreview("material.png"), 512, 512, "material");
        }

        [Test]
        public void TextureAndMaterialSlotPreviewPngsHaveExpectedDimensions()
        {
            AssertPng(ReadPreview("texture.png"), 512, 512, "texture");
            AssertPng(ReadPreview("material-slots.png"), 960, 540, "material-slots");
        }

        [Test]
        public void SlotScenePersistsTwoMaterialPaths()
        {
            EditorSceneManager.OpenScene("Assets/Game/PreviewLab/SlotScene.unity", OpenSceneMode.Single);
            GameObject slotCube = GameObject.Find("SlotCube");
            Assert.IsNotNull(slotCube, "SlotCube missing from SlotScene");
            MeshRenderer renderer = slotCube.GetComponent<MeshRenderer>();
            Assert.IsNotNull(renderer, "SlotCube needs MeshRenderer");
            Material[] materials = renderer.sharedMaterials;
            Assert.AreEqual(2, materials.Length, "material slot count");
            Assert.IsNotNull(materials[0], "slot 0 material missing");
            Assert.IsNotNull(materials[1], "slot 1 material missing");
            Assert.AreEqual("Assets/Game/PreviewLab/PreviewMat.mat", AssetDatabase.GetAssetPath(materials[0]), "slot 0 path");
            Assert.AreEqual("Assets/Game/PreviewLab/PreviewMatB.mat", AssetDatabase.GetAssetPath(materials[1]), "slot 1 path");
        }

        [Test]
        public void NoCameraSceneHasNoPersistedCameraAndRenderedPreview()
        {
            EditorSceneManager.OpenScene("Assets/Game/PreviewLab/PreviewNoCamera.unity", OpenSceneMode.Single);
            Assert.IsNull(Object.FindObjectOfType<Camera>(), "PreviewNoCamera should not persist a camera");
            Assert.IsNotNull(GameObject.Find("LoneCube"), "LoneCube missing from PreviewNoCamera");
            AssertPng(ReadPreview("scene-nocamera.png"), 960, 540, "scene-nocamera");
        }
    }
}
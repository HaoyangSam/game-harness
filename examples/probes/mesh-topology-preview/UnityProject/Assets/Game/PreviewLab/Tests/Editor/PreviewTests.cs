using System.IO;
using NUnit.Framework;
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
        public void ScenePreviewPngHasExpectedDimensions()
        {
            AssertPng(ReadPreview("scene.png"), 960, 540, "scene");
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
    }
}
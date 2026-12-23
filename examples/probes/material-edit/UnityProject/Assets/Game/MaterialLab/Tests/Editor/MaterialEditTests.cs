using NUnit.Framework;
using UnityEditor;
using UnityEngine;

namespace GameHarness.MaterialLab.Tests
{
    public class MaterialEditTests
    {
        private const string ShaderName = "GameHarness/MaterialLab/ProbeSurface";
        private const string MaterialPath = "Assets/Game/MaterialLab/ProbeSurface.mat";
        private const string ClearMaterialPath = "Assets/Game/MaterialLab/ProbeSurfaceClear.mat";
        private const string TexturePath = "Assets/Game/MaterialLab/Grid.png";
        private const string Keyword = "_CUSTOM_EMISSION";

        private static void AssertColorApproximately(Color expected, Color actual, string message)
        {
            Assert.AreEqual(expected.r, actual.r, 0.001f, message + " r");
            Assert.AreEqual(expected.g, actual.g, 0.001f, message + " g");
            Assert.AreEqual(expected.b, actual.b, 0.001f, message + " b");
            Assert.AreEqual(expected.a, actual.a, 0.001f, message + " a");
        }

        [Test]
        public void EditedMaterialReflectsAllPropertyTypesAndKeywords()
        {
            Material material = AssetDatabase.LoadAssetAtPath<Material>(MaterialPath);
            Assert.IsNotNull(material, "ProbeSurface material missing");
            Assert.IsNotNull(material.shader, "Material shader missing");
            Assert.AreEqual(ShaderName, material.shader.name, "Material keeps ProbeSurface shader");

            AssertColorApproximately(new Color(0.15f, 0.35f, 0.6f, 0.85f), material.GetColor("_Color"), "_Color");
            Assert.AreEqual(0.65f, material.GetFloat("_Metallic"), 0.001f, "_Metallic range");
            Assert.AreEqual(0.25f, material.GetFloat("_Glossiness"), 0.001f, "_Glossiness range");
            Assert.AreEqual(2f, material.GetFloat("_Mode"), 0.001f, "_Mode float");
            Assert.AreEqual(new Vector4(0.5f, 0.25f, 0.125f, 0.75f), material.GetVector("_TintVector"), "_TintVector");
            Assert.AreEqual(7, material.GetInteger("_SampleCount"), "_SampleCount int");
            Assert.AreEqual(1f, material.GetFloat("_Emission"), 0.001f, "_Emission float");

            Texture texture = material.GetTexture("_MainTex");
            Assert.IsNotNull(texture, "_MainTex texture missing");
            Assert.AreEqual(TexturePath, AssetDatabase.GetAssetPath(texture), "_MainTex texture asset path");
            Assert.AreEqual(new Vector2(2f, 3f), material.GetTextureScale("_MainTex"), "_MainTex scale");
            Assert.AreEqual(new Vector2(0.1f, 0.2f), material.GetTextureOffset("_MainTex"), "_MainTex offset");

            string[] keywords = material.shaderKeywords;
            CollectionAssert.Contains(keywords, Keyword, "Enabled keyword");
            CollectionAssert.DoesNotContain(keywords, "_ALPHATEST_ON", "Unrelated keyword must not be added");
        }

        [Test]
        public void ClearedTextureAndKeywordsStayCleared()
        {
            Material material = AssetDatabase.LoadAssetAtPath<Material>(ClearMaterialPath);
            Assert.IsNotNull(material, "ProbeSurfaceClear material missing");
            Assert.IsNotNull(material.shader, "Material shader missing");
            Assert.AreEqual(ShaderName, material.shader.name, "Material keeps ProbeSurface shader");
            Assert.IsNull(material.GetTexture("_MainTex"), "_MainTex should be cleared");
            Assert.AreEqual(0, material.shaderKeywords.Length, "Keywords should be cleared");
            Assert.AreEqual(0.2f, material.GetFloat("_Metallic"), 0.001f, "Untouched range property stays default");
        }
    }
}
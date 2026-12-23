using NUnit.Framework;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;

namespace GameHarness.MeshLab.Tests
{
    public class MeshEditTests
    {
        private const string ScaledMeshPath = "Assets/Game/MeshLab/ProbeMesh.asset";
        private const string FlippedMeshPath = "Assets/Game/MeshLab/ProbeMeshFlip.asset";
        private const string AttrMeshPath = "Assets/Game/MeshLab/AttrMesh.asset";
        private const string VertMeshPath = "Assets/Game/MeshLab/VertMesh.asset";

        private static void AssertVectorApproximately(Vector3 expected, Vector3 actual, float tolerance, string message)
        {
            Assert.AreEqual(expected.x, actual.x, tolerance, message + " x");
            Assert.AreEqual(expected.y, actual.y, tolerance, message + " y");
            Assert.AreEqual(expected.z, actual.z, tolerance, message + " z");
        }

        [Test]
        public void ScaledAndTranslatedMeshKeepsTopologyAndBounds()
        {
            Mesh mesh = AssetDatabase.LoadAssetAtPath<Mesh>(ScaledMeshPath);
            Assert.IsNotNull(mesh, "ProbeMesh asset missing");

            Assert.AreEqual(18, mesh.vertexCount, "vertex count");
            Assert.AreEqual(1, mesh.subMeshCount, "submesh count");
            Assert.AreEqual(MeshTopology.Triangles, mesh.GetSubMesh(0).topology, "submesh topology");
            Assert.AreEqual(24, mesh.triangles.Length, "triangle index count");
            Assert.IsTrue(mesh.HasVertexAttribute(VertexAttribute.Normal), "normals preserved");
            Assert.IsTrue(mesh.HasVertexAttribute(VertexAttribute.TexCoord0), "uv preserved");
            Assert.IsFalse(mesh.HasVertexAttribute(VertexAttribute.Tangent), "no tangents added");

            AssertVectorApproximately(new Vector3(4f, 1f, 0.5f), mesh.bounds.size, 0.001f, "scaled bounds size");
            AssertVectorApproximately(new Vector3(0f, 1f, 0f), mesh.bounds.center, 0.001f, "translated bounds center");

            Vector3[] vertices = mesh.vertices;
            AssertVectorApproximately(new Vector3(-2f, 0.5f, -0.25f), vertices[0], 0.001f, "first vertex after scale and translate");
            Assert.AreEqual(18, mesh.normals.Length, "normal count");
            Assert.AreEqual(18, mesh.uv.Length, "uv count");

            int[] triangles = mesh.triangles;
            Assert.AreEqual(0, triangles[0], "first triangle a");
            Assert.AreEqual(1, triangles[1], "first triangle b");
            Assert.AreEqual(2, triangles[2], "first triangle c");

            Vector3[] normals = mesh.normals;
            Assert.AreEqual(1f, normals[0].magnitude, 0.001f, "normals stay normalized after inverse scale");
        }

        [Test]
        public void FlippedMeshReversesWindingAndRebuildsNormalsAndTangents()
        {
            Mesh mesh = AssetDatabase.LoadAssetAtPath<Mesh>(FlippedMeshPath);
            Assert.IsNotNull(mesh, "ProbeMeshFlip asset missing");

            Assert.AreEqual(40, mesh.vertexCount, "vertex count");
            Assert.AreEqual(1, mesh.subMeshCount, "submesh count");
            Assert.AreEqual(MeshTopology.Triangles, mesh.GetSubMesh(0).topology, "submesh topology");
            Assert.AreEqual(48, mesh.triangles.Length, "triangle index count");
            Assert.IsTrue(mesh.HasVertexAttribute(VertexAttribute.Normal), "normals exist");
            Assert.IsTrue(mesh.HasVertexAttribute(VertexAttribute.Tangent), "tangents exist");
            Assert.IsTrue(mesh.HasVertexAttribute(VertexAttribute.TexCoord0), "uv exists");

            AssertVectorApproximately(new Vector3(1f, 2f, 2f), mesh.bounds.size, 0.001f, "scaled bounds size");
            AssertVectorApproximately(new Vector3(0f, 1f, 0f), mesh.bounds.center, 0.001f, "bounds center");

            int[] triangles = mesh.triangles;
            Assert.AreEqual(0, triangles[0], "flipped first triangle a");
            Assert.AreEqual(2, triangles[1], "flipped first triangle b");
            Assert.AreEqual(1, triangles[2], "flipped first triangle c");

            Vector3[] normals = mesh.normals;
            Assert.AreEqual(40, normals.Length, "normal count");
            Assert.AreEqual(1f, normals[0].magnitude, 0.001f, "recalculated normals normalized");

            Vector4[] tangents = mesh.tangents;
            Assert.AreEqual(40, tangents.Length, "tangent count");
            for (int i = 0; i < tangents.Length; i++)
            {
                Vector3 tangentDirection = new Vector3(tangents[i].x, tangents[i].y, tangents[i].z);
                Assert.AreEqual(1f, tangentDirection.magnitude, 0.001f, "tangent direction normalized at " + i);
                Assert.AreEqual(1f, Mathf.Abs(tangents[i].w), 0.001f, "tangent sign at " + i);
            }
        }

        [Test]
        public void AttributeEditedMeshHasNormalsUvsAndColorsWithoutTangents()
        {
            Mesh mesh = AssetDatabase.LoadAssetAtPath<Mesh>(AttrMeshPath);
            Assert.IsNotNull(mesh, "AttrMesh asset missing");

            Assert.AreEqual(18, mesh.vertexCount, "vertex count");
            Assert.AreEqual(1, mesh.subMeshCount, "submesh count");
            Assert.IsTrue(mesh.HasVertexAttribute(VertexAttribute.Normal), "normal exists");
            Assert.IsTrue(mesh.HasVertexAttribute(VertexAttribute.TexCoord0), "uv0 exists");
            Assert.IsTrue(mesh.HasVertexAttribute(VertexAttribute.Color), "color exists");
            Assert.IsFalse(mesh.HasVertexAttribute(VertexAttribute.Tangent), "tangent cleared");

            Vector3[] normals = mesh.normals;
            Assert.AreEqual(18, normals.Length, "normal count");
            for (int i = 0; i < normals.Length; i++)
            {
                AssertVectorApproximately(new Vector3(0f, 1f, 0f), normals[i], 0.001f, "custom normal at " + i);
            }

            Vector2[] uvs = mesh.uv;
            Assert.AreEqual(18, uvs.Length, "uv count");
            Assert.AreEqual(0f, uvs[0].x, 0.0001f, "uv0.x");
            Assert.AreEqual(0f, uvs[0].y, 0.0001f, "uv0.y");
            Assert.AreEqual(0.0588f, uvs[1].x, 0.0001f, "uv1.x");
            Assert.AreEqual(1f, uvs[1].y, 0.0001f, "uv1.y");
            Assert.AreEqual(1f, uvs[17].x, 0.0001f, "uv17.x");
            Assert.AreEqual(1f, uvs[17].y, 0.0001f, "uv17.y");

            Color[] colors = mesh.colors;
            Assert.AreEqual(18, colors.Length, "color count");
            for (int i = 0; i < colors.Length; i++)
            {
                Assert.AreEqual(0.2f, colors[i].r, 0.001f, "color r at " + i);
                Assert.AreEqual(0.4f, colors[i].g, 0.001f, "color g at " + i);
                Assert.AreEqual(0.6f, colors[i].b, 0.001f, "color b at " + i);
                Assert.AreEqual(0.8f, colors[i].a, 0.001f, "color a at " + i);
            }
        }

        [Test]
        public void VertexEditedMeshAddsVertexDropsAttributesAndRebuildsIndices()
        {
            Mesh mesh = AssetDatabase.LoadAssetAtPath<Mesh>(VertMeshPath);
            Assert.IsNotNull(mesh, "VertMesh asset missing");

            Assert.AreEqual(19, mesh.vertexCount, "vertex count after add");
            Assert.AreEqual(1, mesh.subMeshCount, "submesh count");
            Assert.AreEqual(MeshTopology.Triangles, mesh.GetSubMesh(0).topology, "submesh topology");
            Assert.IsFalse(mesh.HasVertexAttribute(VertexAttribute.Normal), "normals dropped on vertex count change");
            Assert.IsFalse(mesh.HasVertexAttribute(VertexAttribute.TexCoord0), "uv dropped on vertex count change");
            Assert.IsFalse(mesh.HasVertexAttribute(VertexAttribute.Tangent), "no tangent added");
            Assert.IsFalse(mesh.HasVertexAttribute(VertexAttribute.Color), "no color added");

            AssertVectorApproximately(new Vector3(2f, 2.5f, 1f), mesh.bounds.size, 0.001f, "mesh bounds size");
            AssertVectorApproximately(new Vector3(0f, 1.25f, 0f), mesh.bounds.center, 0.001f, "mesh bounds center");

            Vector3[] vertices = mesh.vertices;
            Assert.AreEqual(19, vertices.Length, "vertices length");
            AssertVectorApproximately(new Vector3(0f, 2.5f, 0f), vertices[18], 0.001f, "added vertex moved in same-count edit");

            int[] triangles = mesh.triangles;
            Assert.AreEqual(24, triangles.Length, "deleted one triangle");
            Assert.AreEqual(0, triangles[0], "reordered triangle a");
            Assert.AreEqual(2, triangles[1], "reordered triangle b");
            Assert.AreEqual(1, triangles[2], "reordered triangle c");
            Assert.AreEqual(14, triangles[21], "last triangle a");
            Assert.AreEqual(16, triangles[22], "last triangle b");
            Assert.AreEqual(17, triangles[23], "last triangle c");
        }
    }
}
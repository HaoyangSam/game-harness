using NUnit.Framework;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;

namespace GameHarness.PreviewLab.Tests
{
    public class MeshTopologyTests
    {
        private const string MixedMeshPath = "Assets/Game/PreviewLab/TopoMesh.asset";
        private const string TangentMeshPath = "Assets/Game/PreviewLab/TopoTangent.asset";

        [Test]
        public void MixedTopologyMeshKeepsSixSubmeshes()
        {
            Mesh mesh = AssetDatabase.LoadAssetAtPath<Mesh>(MixedMeshPath);
            Assert.IsNotNull(mesh, "TopoMesh asset missing");

            Assert.AreEqual(18, mesh.vertexCount, "vertex count");
            Assert.AreEqual(6, mesh.subMeshCount, "submesh count");

            MeshTopology[] expectedTopologies =
            {
                MeshTopology.Triangles,
                MeshTopology.Triangles,
                MeshTopology.Quads,
                MeshTopology.Lines,
                MeshTopology.LineStrip,
                MeshTopology.Points
            };
            int[] expectedIndexCounts = { 6, 18, 4, 8, 4, 4 };
            int[] expectedFirstIndices = { 0, 4, 0, 0, 0, 0 };

            for (int i = 0; i < expectedTopologies.Length; i++)
            {
                SubMeshDescriptor descriptor = mesh.GetSubMesh(i);
                Assert.AreEqual(expectedTopologies[i], descriptor.topology, "submesh " + i + " topology");
                Assert.AreEqual(expectedIndexCounts[i], descriptor.indexCount, "submesh " + i + " index count");

                int[] indices = mesh.GetIndices(i);
                Assert.AreEqual(expectedIndexCounts[i], indices.Length, "submesh " + i + " raw index length");
                Assert.AreEqual(expectedFirstIndices[i], indices[0], "submesh " + i + " first index");
            }

            Assert.IsTrue(mesh.HasVertexAttribute(VertexAttribute.Normal), "normals preserved");
            Assert.IsTrue(mesh.HasVertexAttribute(VertexAttribute.TexCoord0), "uv0 preserved");
            Assert.IsFalse(mesh.HasVertexAttribute(VertexAttribute.Tangent), "no tangents added");
            Assert.AreEqual(new Vector3(2f, 1f, 1f), mesh.bounds.size, "bounds size");
        }

        [Test]
        public void TriangleOnlyMeshRebuildsNormalsAndTangents()
        {
            Mesh mesh = AssetDatabase.LoadAssetAtPath<Mesh>(TangentMeshPath);
            Assert.IsNotNull(mesh, "TopoTangent asset missing");

            Assert.AreEqual(18, mesh.vertexCount, "vertex count");
            Assert.AreEqual(2, mesh.subMeshCount, "submesh count");
            for (int i = 0; i < mesh.subMeshCount; i++)
            {
                SubMeshDescriptor descriptor = mesh.GetSubMesh(i);
                Assert.AreEqual(MeshTopology.Triangles, descriptor.topology, "submesh " + i + " topology");
                Assert.AreEqual(12, descriptor.indexCount, "submesh " + i + " index count");
            }

            Assert.IsTrue(mesh.HasVertexAttribute(VertexAttribute.Normal), "normals exist");
            Assert.IsTrue(mesh.HasVertexAttribute(VertexAttribute.Tangent), "tangents exist");
            Assert.IsTrue(mesh.HasVertexAttribute(VertexAttribute.TexCoord0), "uv0 exists");

            Vector4[] tangents = mesh.tangents;
            Assert.AreEqual(18, tangents.Length, "tangent count");
            for (int i = 0; i < tangents.Length; i++)
            {
                Vector3 direction = new Vector3(tangents[i].x, tangents[i].y, tangents[i].z);
                Assert.AreEqual(1f, direction.magnitude, 0.001f, "tangent normalized at " + i);
                Assert.AreEqual(1f, Mathf.Abs(tangents[i].w), 0.001f, "tangent sign at " + i);
            }
        }
    }
}
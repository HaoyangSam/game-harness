using UnityEngine;

namespace GameHarness.ComponentLab
{
    public enum ProbeMode
    {
        Slow = 0,
        Fast = 2,
    }

    public class ProbeTunable : MonoBehaviour
    {
        public float speed = 1f;
        public int count = 0;
        public bool activeFlag = false;
        public string label = "";
        public Vector2 uvOffset = new Vector2(0.1f, 0.2f);
        public Vector3 offset = Vector3.zero;
        public Vector4 weights = new Vector4(1f, 1f, 1f, 1f);
        public Color tint = Color.white;
        public ProbeMode mode = ProbeMode.Slow;
        public Transform target;
        public Material accentMaterial;
        public GameObject markerPrefab;
    }
}
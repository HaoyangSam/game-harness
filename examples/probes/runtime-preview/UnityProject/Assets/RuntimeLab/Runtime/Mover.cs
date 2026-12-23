using UnityEngine;

namespace RuntimeLab
{
    // Self-written probe behaviour: deterministic per-frame motion plus a runtime-only marker.
    public class Mover : MonoBehaviour
    {
        public const float BaseX = -2.4f;
        public const float StepX = 0.14f;
        public const float DegreesPerFrame = 14f;

        public bool spawnMarker = true;

        private int startFrame;
        private Vector3 origin;

        public static Vector3 PositionAtFrame(Vector3 origin, int elapsedFrames)
        {
            int frames = Mathf.Max(0, elapsedFrames);
            return origin + new Vector3(BaseX + frames * StepX, 0f, 0f);
        }

        private void Awake()
        {
            origin = transform.position;
        }

        private void Start()
        {
            startFrame = Time.frameCount;
            if (spawnMarker)
            {
                GameObject marker = GameObject.CreatePrimitive(PrimitiveType.Sphere);
                marker.name = "RuntimeMarker";
                marker.transform.position = origin + new Vector3(0f, 1.9f, 0f);
                marker.transform.localScale = Vector3.one * 0.45f;
            }
        }

        private void Update()
        {
            int elapsed = Mathf.Max(0, Time.frameCount - startFrame);
            transform.position = PositionAtFrame(origin, elapsed);
            transform.rotation = Quaternion.Euler(0f, elapsed * DegreesPerFrame, 0f);
        }
    }
}
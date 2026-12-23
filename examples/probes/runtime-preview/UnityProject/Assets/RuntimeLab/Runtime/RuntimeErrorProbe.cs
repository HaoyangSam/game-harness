using UnityEngine;

namespace RuntimeLab
{
    // Self-written probe behaviour: emits a deterministic runtime error for console summary validation.
    public class RuntimeErrorProbe : MonoBehaviour
    {
        public string message = "RuntimeErrorProbe expected error";

        private void Start()
        {
            Debug.LogError(message, this);
        }
    }
}
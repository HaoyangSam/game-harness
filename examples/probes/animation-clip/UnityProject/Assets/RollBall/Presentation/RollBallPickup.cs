using UnityEngine;

namespace GameHarness.RollBall
{
    /// <summary>
    /// Trigger marker on a collectible. The parent app owns score/state and guards double collection.
    /// </summary>
    public sealed class RollBallPickup : MonoBehaviour
    {
        public int Index;
        public RollBallGame Game;

        private void OnTriggerEnter(Collider other)
        {
            if (Game != null) Game.OnPickupEntered(this);
        }
    }
}
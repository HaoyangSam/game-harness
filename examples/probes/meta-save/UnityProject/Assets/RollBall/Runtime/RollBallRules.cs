using System;

namespace GameHarness.RollBall
{
    public enum RollBallState
    {
        Playing,
        Won,
        Lost,
    }

    /// <summary>
    /// Pure C# rules for the 3D RollBall probe: collect all pickups before time or health runs out.
    /// Kept engine-free so EditMode tests can validate it without UnityEngine.
    /// </summary>
    public sealed class RollBallRules
    {
        public const float DefaultTimeLimit = 45f;
        public const int DefaultTotalPickups = 6;
        public const int DefaultMaxHealth = 3;

        public float TimeLimit { get; }
        public int TotalPickups { get; }
        public int MaxHealth { get; }
        public float TimeLeft { get; private set; }
        public int Score { get; private set; }
        public int Health { get; private set; }
        public RollBallState State { get; private set; }

        public bool IsOver => State != RollBallState.Playing;
        public float Elapsed => TimeLimit - TimeLeft;

        public RollBallRules(
            float timeLimit = DefaultTimeLimit,
            int totalPickups = DefaultTotalPickups,
            int maxHealth = DefaultMaxHealth)
        {
            if (timeLimit <= 0f) throw new ArgumentOutOfRangeException(nameof(timeLimit));
            if (totalPickups <= 0) throw new ArgumentOutOfRangeException(nameof(totalPickups));
            if (maxHealth <= 0) throw new ArgumentOutOfRangeException(nameof(maxHealth));

            TimeLimit = timeLimit;
            TotalPickups = totalPickups;
            MaxHealth = maxHealth;
            Reset();
        }

        public void Reset()
        {
            TimeLeft = TimeLimit;
            Score = 0;
            Health = MaxHealth;
            State = RollBallState.Playing;
        }

        public void Tick(float deltaSeconds)
        {
            if (State != RollBallState.Playing || deltaSeconds <= 0f) return;

            TimeLeft = Math.Max(0f, TimeLeft - deltaSeconds);
            if (TimeLeft <= 0f) State = RollBallState.Lost;
        }

        public bool CollectPickup()
        {
            if (State != RollBallState.Playing) return false;

            Score++;
            if (Score >= TotalPickups) State = RollBallState.Won;
            return true;
        }

        public bool Damage(int amount = 1)
        {
            if (State != RollBallState.Playing || amount <= 0) return false;

            Health = Math.Max(0, Health - amount);
            if (Health == 0) State = RollBallState.Lost;
            return true;
        }
    }
}
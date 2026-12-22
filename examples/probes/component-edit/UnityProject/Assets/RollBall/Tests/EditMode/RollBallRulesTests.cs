using System;
using GameHarness.RollBall;
using NUnit.Framework;

namespace GameHarness.RollBall.Tests
{
    public class RollBallRulesTests
    {
        [Test]
        public void StartsPlayingWithDefaults()
        {
            var rules = new RollBallRules();
            Assert.AreEqual(RollBallState.Playing, rules.State);
            Assert.IsFalse(rules.IsOver);
            Assert.AreEqual(45f, rules.TimeLimit, 0.0001f);
            Assert.AreEqual(45f, rules.TimeLeft, 0.0001f);
            Assert.AreEqual(6, rules.TotalPickups);
            Assert.AreEqual(0, rules.Score);
            Assert.AreEqual(3, rules.MaxHealth);
            Assert.AreEqual(3, rules.Health);
        }

        [Test]
        public void InvalidConstructorArgumentsThrow()
        {
            Assert.Throws<ArgumentOutOfRangeException>(() => new RollBallRules(timeLimit: 0f));
            Assert.Throws<ArgumentOutOfRangeException>(() => new RollBallRules(totalPickups: 0));
            Assert.Throws<ArgumentOutOfRangeException>(() => new RollBallRules(maxHealth: 0));
        }

        [Test]
        public void TickCountsDownAndLosesWhenTimeRunsOut()
        {
            var rules = new RollBallRules(timeLimit: 10f);
            rules.Tick(3.5f);
            Assert.AreEqual(6.5f, rules.TimeLeft, 0.0001f);
            Assert.AreEqual(3.5f, rules.Elapsed, 0.0001f);
            Assert.AreEqual(RollBallState.Playing, rules.State);

            rules.Tick(99f);
            Assert.AreEqual(0f, rules.TimeLeft, 0.0001f);
            Assert.AreEqual(RollBallState.Lost, rules.State);
            Assert.IsTrue(rules.IsOver);

            rules.Tick(-5f);
            Assert.AreEqual(0f, rules.TimeLeft, 0.0001f);
        }

        [Test]
        public void IgnoredTicksAfterGameOver()
        {
            var rules = new RollBallRules(timeLimit: 2f);
            rules.Tick(2f);
            Assert.AreEqual(RollBallState.Lost, rules.State);
            Assert.IsFalse(rules.CollectPickup());
            Assert.IsFalse(rules.Damage());
            Assert.AreEqual(0, rules.Score);
            Assert.AreEqual(3, rules.Health);
        }

        [Test]
        public void CollectingAllPickupsWins()
        {
            var rules = new RollBallRules(totalPickups: 3);
            Assert.IsTrue(rules.CollectPickup());
            Assert.IsTrue(rules.CollectPickup());
            Assert.AreEqual(2, rules.Score);
            Assert.AreEqual(RollBallState.Playing, rules.State);

            Assert.IsTrue(rules.CollectPickup());
            Assert.AreEqual(3, rules.Score);
            Assert.AreEqual(RollBallState.Won, rules.State);
            Assert.IsTrue(rules.IsOver);
            Assert.IsFalse(rules.CollectPickup());
        }

        [Test]
        public void DamageReducesHealthAndLosesAtZero()
        {
            var rules = new RollBallRules(maxHealth: 3);
            Assert.IsTrue(rules.Damage());
            Assert.AreEqual(2, rules.Health);
            Assert.IsTrue(rules.Damage(1));
            Assert.AreEqual(1, rules.Health);
            Assert.IsFalse(rules.Damage(0), "Non-positive damage should be ignored.");

            Assert.IsTrue(rules.Damage(5));
            Assert.AreEqual(0, rules.Health);
            Assert.AreEqual(RollBallState.Lost, rules.State);
            Assert.IsFalse(rules.Damage());
            Assert.IsFalse(rules.CollectPickup());
        }

        [Test]
        public void ResetRestoresEverything()
        {
            var rules = new RollBallRules(timeLimit: 20f, totalPickups: 2, maxHealth: 2);
            rules.Tick(5f);
            rules.CollectPickup();
            rules.Damage();
            Assert.AreEqual(1, rules.Health);

            rules.Reset();
            Assert.AreEqual(RollBallState.Playing, rules.State);
            Assert.AreEqual(20f, rules.TimeLeft, 0.0001f);
            Assert.AreEqual(0, rules.Score);
            Assert.AreEqual(2, rules.Health);

            rules.CollectPickup();
            rules.CollectPickup();
            Assert.AreEqual(RollBallState.Won, rules.State);
            rules.Reset();
            Assert.AreEqual(RollBallState.Playing, rules.State);
            Assert.AreEqual(0, rules.Score);
        }
    }
}
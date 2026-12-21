using System;
using GameHarness.Game;
using NUnit.Framework;

namespace GameHarness.Tests
{
    public class GridRunTests
    {
        private static GridRun MoveToExit(GridRun run)
        {
            while (!run.AwaitingUpgrade)
            {
                if (run.Player.X < run.Width - 1) Assert.IsTrue(run.Move(Direction.Right));
                else Assert.IsTrue(run.Move(Direction.Up));
            }
            return run;
        }

        [Test]
        public void StartsAtOriginOnFirstFloor()
        {
            var run = new GridRun(seed: 7);
            Assert.AreEqual(new GridPos(0, 0), run.Player);
            Assert.AreEqual(1, run.Floor);
            Assert.AreEqual(10, run.Hp);
            Assert.AreEqual(2, run.Attack);
            Assert.IsFalse(run.AwaitingUpgrade);
            Assert.IsTrue(run.Exit.Equals(new GridPos(4, 4)));
        }

        [Test]
        public void MoveRejectsOutOfBoundsAndAcceptsValidCells()
        {
            var run = new GridRun(seed: 7);
            Assert.IsFalse(run.Move(Direction.Left));
            Assert.IsFalse(run.Move(Direction.Down));
            Assert.AreEqual(new GridPos(0, 0), run.Player);
            Assert.AreEqual(0, run.Steps);

            Assert.IsTrue(run.Move(Direction.Right));
            Assert.AreEqual(new GridPos(1, 0), run.Player);
            Assert.AreEqual(1, run.Steps);
        }

        [Test]
        public void ReachingExitOffersThreeUpgradesAndBlocksFurtherMovement()
        {
            var run = MoveToExit(new GridRun(seed: 11));
            Assert.IsTrue(run.AwaitingUpgrade);
            Assert.AreEqual(3, run.Offered.Count);
            Assert.AreEqual(1, run.Floor);
            Assert.IsFalse(run.Move(Direction.Left));
        }

        [Test]
        public void ChoosingUpgradeAppliesBonusAndAdvancesFloor()
        {
            var run = MoveToExit(new GridRun(seed: 11));
            var beforeAttack = run.Attack;
            var beforeMaxHp = run.MaxHp;
            var chosen = run.ChooseUpgrade(0);

            Assert.AreEqual(beforeAttack + chosen.AttackBonus, run.Attack);
            Assert.AreEqual(beforeMaxHp + chosen.MaxHpBonus, run.MaxHp);
            Assert.AreEqual(2, run.Floor);
            Assert.AreEqual(new GridPos(0, 0), run.Player);
            Assert.IsFalse(run.AwaitingUpgrade);
            Assert.IsFalse(run.Victory);
        }

        [Test]
        public void ClearingAllFloorsEndsInVictory()
        {
            var run = new GridRun(seed: 3, maxFloor: 2);
            MoveToExit(run).ChooseUpgrade(0);
            MoveToExit(run).ChooseUpgrade(0);

            Assert.IsTrue(run.Victory);
            Assert.AreEqual(2, run.Floor);
            Assert.IsFalse(run.AwaitingUpgrade);
            Assert.IsFalse(run.Move(Direction.Right));
        }

        [Test]
        public void InvalidUpgradeIndexThrows()
        {
            var run = MoveToExit(new GridRun(seed: 5));
            Assert.Throws<ArgumentOutOfRangeException>(() => run.ChooseUpgrade(3));
            Assert.Throws<InvalidOperationException>(() => new GridRun(seed: 5).ChooseUpgrade(0));
        }
    }
}
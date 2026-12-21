using System;
using System.Collections.Generic;
using System.Linq;
using GameHarness.Game;
using NUnit.Framework;

namespace GameHarness.Tests
{
    public class GridRunTests
    {
        [Test]
        public void StartsOnFirstFloorWithExpectedSetup()
        {
            var run = new GridRun(seed: 7);
            Assert.AreEqual(new GridPos(0, 0), run.Player);
            Assert.AreEqual(new GridPos(5, 5), run.Exit);
            Assert.AreEqual(1, run.Floor);
            Assert.AreEqual(5, run.MaxFloor);
            Assert.AreEqual(20, run.Hp);
            Assert.AreEqual(20, run.MaxHp);
            Assert.AreEqual(3, run.Attack);
            Assert.AreEqual(0, run.HealOnKill);
            Assert.IsFalse(run.ExitOpen);
            Assert.AreEqual(2, run.Enemies.Count);
            Assert.IsTrue(run.Enemies.All(e => e.Name == "史莱姆"));
            foreach (EnemyState enemy in run.Enemies)
            {
                Assert.GreaterOrEqual(enemy.X + enemy.Y, 2, "Enemies should not start adjacent to the player.");
                Assert.IsFalse(enemy.Position.Equals(run.Exit));
            }
        }

        [Test]
        public void MoveRejectsOutOfBoundsWithoutAdvancingTurn()
        {
            var run = new GridRun(seed: 7);
            var before = run.Enemies.Select(e => e.Position).ToArray();

            Assert.IsFalse(run.Move(Direction.Left));
            Assert.IsFalse(run.Move(Direction.Down));
            Assert.AreEqual(new GridPos(0, 0), run.Player);
            Assert.AreEqual(0, run.Steps);
            CollectionAssert.AreEqual(before, run.Enemies.Select(e => e.Position).ToArray());

            Assert.IsTrue(run.Move(Direction.Right));
            Assert.AreEqual(new GridPos(1, 0), run.Player);
            Assert.AreEqual(1, run.Steps);
            Assert.AreEqual(2, run.Enemies.Count);
        }

        [Test]
        public void ExitIsLockedUntilAllEnemiesAreDefeated()
        {
            var enemy = new EnemySpec("测试怪", 1, 0, 5, 1);
            var run = new GridRun(seed: 1, width: 2, height: 2, maxFloor: 1, initialEnemies: new[] { enemy });
            Assert.IsTrue(run.Move(Direction.Up)); // (0,1), beside the exit (1,1); enemy at (1,0) att
            Assert.IsFalse(run.ExitOpen);
            int hpBefore = run.Hp;
            int stepsBefore = run.Steps;
            Assert.IsFalse(run.Move(Direction.Right), "Moving onto the exit while enemies remain must be rejected.");
            Assert.AreEqual(new GridPos(0, 1), run.Player);
            Assert.AreEqual(stepsBefore, run.Steps);
            Assert.AreEqual(hpBefore, run.Hp, "A rejected locked-exit move should not trigger the enemy turn.");
        }

        [Test]
        public void BumpAttackDamagesEnemyAndAdjacentEnemyRetaliates()
        {
            var enemy = new EnemySpec("训练假人", 1, 0, 5, 2);
            var run = new GridRun(seed: 1, width: 3, height: 3, initialEnemies: new[] { enemy });

            Assert.IsTrue(run.Move(Direction.Right));
            Assert.AreEqual(new GridPos(0, 0), run.Player, "A surviving enemy blocks the player's move.");
            Assert.AreEqual(2, run.Enemies[0].Hp);
            Assert.AreEqual(18, run.Hp, "Adjacent enemy attacks back after the bump.");
        }

        [Test]
        public void KillingBlowRemovesEnemyAndUnlocksExit()
        {
            var enemy = new EnemySpec("脆皮怪", 1, 0, 3, 1);
            var run = new GridRun(seed: 1, width: 3, height: 3, initialEnemies: new[] { enemy });

            Assert.IsTrue(run.Move(Direction.Right));
            Assert.AreEqual(0, run.Enemies.Count);
            Assert.AreEqual(1, run.Kills);
            Assert.IsTrue(run.ExitOpen);
            Assert.AreEqual(new GridPos(0, 0), run.Player);
            Assert.AreEqual(20, run.Hp);
            StringAssert.Contains("出口已开启", run.Log[run.Log.Count - 1]);
        }

        [Test]
        public void EnemyChasesThenAttacksAndBlocksWhileAlive()
        {
            var chaser = new EnemySpec("追兵", 4, 0, 99, 1);
            var run = new GridRun(seed: 1, width: 5, height: 5, initialEnemies: new[] { chaser });

            Assert.IsTrue(run.Move(Direction.Right)); // player (1,0); enemy (4,0) -> (3,0)
            Assert.AreEqual(new GridPos(3, 0), run.Enemies[0].Position);
            Assert.AreEqual(20, run.Hp);

            Assert.IsTrue(run.Move(Direction.Right)); // player (2,0), enemy adjacent -> attacks
            Assert.AreEqual(new GridPos(2, 0), run.Player);
            Assert.AreEqual(new GridPos(3, 0), run.Enemies[0].Position);
            Assert.AreEqual(19, run.Hp);

            Assert.IsTrue(run.Move(Direction.Right)); // bump: 99 -> 96, player stays, enemy attacks
            Assert.AreEqual(new GridPos(2, 0), run.Player);
            Assert.AreEqual(96, run.Enemies[0].Hp);
            Assert.AreEqual(18, run.Hp);
        }

        [Test]
        public void WaitLetsAdjacentEnemiesAttack()
        {
            var guard = new EnemySpec("守卫", 1, 0, 9, 2);
            var run = new GridRun(seed: 1, width: 3, height: 3, initialEnemies: new[] { guard });
            Assert.IsTrue(run.Wait());
            Assert.AreEqual(18, run.Hp);
            Assert.AreEqual(new GridPos(1, 0), run.Enemies[0].Position);
            Assert.AreEqual(0, run.Steps);
        }

        [Test]
        public void DefeatWhenHpReachesZeroAndTerminalActionsAreRejected()
        {
            var executioner = new EnemySpec("处刑者", 1, 0, 99, 25);
            var run = new GridRun(seed: 1, width: 3, height: 3, initialEnemies: new[] { executioner });
            Assert.IsTrue(run.Wait());
            Assert.IsTrue(run.Defeat);
            Assert.IsTrue(run.IsOver);
            Assert.AreEqual(0, run.Hp);
            Assert.IsFalse(run.Move(Direction.Left));
            Assert.IsFalse(run.Wait());
            Assert.Throws<InvalidOperationException>(() => run.ChooseUpgrade(0));
        }

        [Test]
        public void ExitOffersThreeUniqueUpgradesThenAdvancesFloor()
        {
            var run = new GridRun(seed: 11, width: 2, height: 2, maxFloor: 2, initialEnemies: new EnemySpec[0]);
            Assert.IsTrue(run.Move(Direction.Right));
            Assert.IsTrue(run.Move(Direction.Up));
            Assert.IsTrue(run.AwaitingUpgrade);
            Assert.AreEqual(1, run.Floor);
            Assert.AreEqual(3, run.Offered.Count);
            Assert.AreEqual(3, run.Offered.Select(o => o.Id).Distinct().Count());
            Assert.IsFalse(run.Move(Direction.Left), "No movement while choosing an upgrade.");
            Assert.Throws<ArgumentOutOfRangeException>(() => run.ChooseUpgrade(3));

            UpgradeOption chosen = run.Offered[0];
            int beforeAttack = run.Attack;
            int beforeMaxHp = run.MaxHp;
            int beforeHeal = run.HealOnKill;
            UpgradeOption applied = run.ChooseUpgrade(0);

            Assert.AreSame(chosen, applied);
            Assert.AreEqual(beforeAttack + chosen.AttackBonus, run.Attack);
            Assert.AreEqual(beforeMaxHp + chosen.MaxHpBonus, run.MaxHp);
            Assert.AreEqual(beforeHeal + chosen.HealOnKillBonus, run.HealOnKill);
            Assert.LessOrEqual(run.Hp, run.MaxHp);
            Assert.AreEqual(2, run.Floor);
            Assert.AreEqual(new GridPos(0, 0), run.Player);
            Assert.IsFalse(run.AwaitingUpgrade);
            Assert.Greater(run.Enemies.Count, 0, "Next floor should spawn new enemies.");
        }

        [Test]
        public void ReachingFinalExitWinsWithoutUpgrade()
        {
            var run = new GridRun(seed: 3, width: 2, height: 2, maxFloor: 1, initialEnemies: new EnemySpec[0]);
            Assert.IsTrue(run.Move(Direction.Right));
            Assert.IsTrue(run.Move(Direction.Up));
            Assert.IsTrue(run.Victory);
            Assert.IsTrue(run.IsOver);
            Assert.IsFalse(run.AwaitingUpgrade);
            Assert.AreEqual(0, run.Offered.Count);
            Assert.IsFalse(run.Move(Direction.Left));
            Assert.IsFalse(run.Wait());
        }

        [Test]
        public void SameSeedIsDeterministic()
        {
            var a = new GridRun(seed: 42);
            var b = new GridRun(seed: 42);
            CollectionAssert.AreEqual(
                a.Enemies.Select(e => $"{e.Name}@{e.X},{e.Y}:{e.Hp}/{e.Attack}").ToArray(),
                b.Enemies.Select(e => $"{e.Name}@{e.X},{e.Y}:{e.Hp}/{e.Attack}").ToArray());

            a.Move(Direction.Right);
            b.Move(Direction.Right);
            CollectionAssert.AreEqual(
                a.Enemies.Select(e => e.Position).ToArray(),
                b.Enemies.Select(e => e.Position).ToArray());
            CollectionAssert.AreEqual(a.Log.ToArray(), b.Log.ToArray());
        }
    }
}
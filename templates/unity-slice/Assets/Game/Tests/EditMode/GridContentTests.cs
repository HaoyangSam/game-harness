using System;
using NUnit.Framework;
using UnityEngine;

namespace GameHarness.Game.Tests
{
    public sealed class GridContentTests
    {
        private const string CustomJson = "{\"schemaVersion\":1,\"id\":\"test-slice\",\"title\":\"测试切片\",\"board\":{\"width\":2,\"height\":2},\"run\":{\"maxFloor\":2,\"startHp\":15,\"startAttack\":12,\"floorClearHeal\":0,\"minMaxHp\":5,\"upgradeChoices\":1},\"enemies\":[{\"id\":\"goblin\",\"name\":\"哥布林\",\"hpBase\":10,\"hpPerFloor\":2,\"attackBase\":1,\"attackPerFloorDivisor\":1}],\"floors\":[{\"floor\":2,\"spawns\":[{\"enemyId\":\"goblin\",\"count\":2}]},{\"floor\":1,\"spawns\":[{\"enemyId\":\"goblin\",\"count\":1}]}],\"upgrades\":[{\"id\":\"power\",\"name\":\"力量\",\"description\":\"+2 攻击\",\"attackBonus\":2,\"maxHpBonus\":0,\"healOnKillBonus\":0,\"healNowBonus\":0},{\"id\":\"rest\",\"name\":\"休整\",\"description\":\"回复 5 生命\",\"attackBonus\":0,\"maxHpBonus\":0,\"healOnKillBonus\":0,\"healNowBonus\":5}]}";

        [Test]
        public void ResourcesGridContent_LoadsAndParsesTemplateJson()
        {
            TextAsset asset = Resources.Load<TextAsset>("grid-content");
            Assert.IsNotNull(asset, "Assets/Game/Resources/grid-content.json 应能通过 Resources.Load 读取");
            GridContent content = GridContent.Parse(asset.text);
            Assert.AreEqual(1, content.SchemaVersion);
            Assert.AreEqual("gridrun-default", content.Id);
            Assert.AreEqual(6, content.Board.Width);
            Assert.AreEqual(6, content.Board.Height);
            Assert.AreEqual(10, content.Run.MaxFloor);
            Assert.AreEqual(20, content.Run.StartHp);
            Assert.AreEqual(3, content.Run.StartAttack);
            Assert.AreEqual(4, content.Run.FloorClearHeal);
            Assert.AreEqual(8, content.Run.MinMaxHp);
            Assert.AreEqual(3, content.Run.UpgradeChoices);
            Assert.AreEqual(2, content.Enemies.Count);
            Assert.AreEqual(10, content.Floors.Count);
            Assert.AreEqual(6, content.Upgrades.Count);
            Assert.AreEqual("锋利边缘", content.Upgrades[0].Name);
            Assert.AreEqual(3, content.FindEnemy("slime").HpForFloor(1));
        }

        [Test]
        public void DefaultContent_MatchesLegacyTuning()
        {
            GridContent content = GridContent.CreateDefault();
            Assert.AreEqual(1, content.SchemaVersion);
            Assert.AreEqual("gridrun-default", content.Id);
            Assert.AreEqual(6, content.Board.Width);
            Assert.AreEqual(6, content.Board.Height);
            Assert.AreEqual(10, content.Run.MaxFloor);
            Assert.AreEqual(20, content.Run.StartHp);
            Assert.AreEqual(3, content.Run.StartAttack);
            Assert.AreEqual(4, content.Run.FloorClearHeal);
            Assert.AreEqual(8, content.Run.MinMaxHp);
            Assert.AreEqual(3, content.Run.UpgradeChoices);
            Assert.AreEqual(2, content.Enemies.Count);
            Assert.AreEqual(10, content.Floors.Count);
            Assert.AreEqual(6, content.Upgrades.Count);

            GridEnemyDefinition slime = content.FindEnemy("slime");
            GridEnemyDefinition brute = content.FindEnemy("brute");
            Assert.IsNotNull(slime);
            Assert.IsNotNull(brute);
            for (int floor = 1; floor <= 10; floor++)
            {
                GridFloorDefinition definition = content.FindFloor(floor);
                Assert.IsNotNull(definition);
                int slimes = 0;
                int brutes = 0;
                foreach (GridFloorSpawn spawn in definition.Spawns)
                {
                    if (spawn.EnemyId == "slime") slimes = spawn.Count;
                    if (spawn.EnemyId == "brute") brutes = spawn.Count;
                }
                Assert.AreEqual(GridRun.SlimeCountForFloor(floor), slimes, "slime count floor " + floor);
                Assert.AreEqual(GridRun.BruteCountForFloor(floor), brutes, "brute count floor " + floor);
                Assert.AreEqual(GridRun.EnemyHpForFloor(false, floor), slime.HpForFloor(floor));
                Assert.AreEqual(GridRun.EnemyHpForFloor(true, floor), brute.HpForFloor(floor));
                Assert.AreEqual(GridRun.EnemyAttackForFloor(false, floor), slime.AttackForFloor(floor));
                Assert.AreEqual(GridRun.EnemyAttackForFloor(true, floor), brute.AttackForFloor(floor));
            }
        }

        [Test]
        public void ParsedContent_DrivesBoardEnemiesUpgradeChoicesAndFloorSpawns()
        {
            GridContent content = GridContent.Parse(CustomJson);
            Assert.AreEqual("test-slice", content.Id);
            Assert.AreEqual("测试切片", content.Title);
            Assert.AreEqual(2, content.Board.Width);
            Assert.AreEqual(1, content.Enemies.Count);
            Assert.AreEqual(12, content.Run.StartAttack);

            var run = new GridRun(seed: 7, content: content, initialEnemies: new[] { new EnemySpec("dummy", 1, 0, 1, 0) });
            Assert.AreEqual(2, run.Width);
            Assert.AreEqual(2, run.Height);
            Assert.AreEqual(2, run.MaxFloor);
            Assert.AreEqual(15, run.MaxHp);
            Assert.AreEqual(15, run.Hp);
            Assert.AreEqual(12, run.Attack);

            Assert.IsTrue(run.Move(Direction.Right));
            Assert.AreEqual(0, run.Enemies.Count);
            Assert.IsTrue(run.Move(Direction.Right));
            Assert.IsTrue(run.Move(Direction.Up));
            Assert.IsTrue(run.AwaitingUpgrade);
            Assert.AreEqual(1, run.Offered.Count);
            run.ChooseUpgrade(0);

            Assert.AreEqual(2, run.Floor);
            Assert.AreEqual(2, run.Enemies.Count);
            foreach (EnemyState enemy in run.Enemies)
            {
                Assert.AreEqual("哥布林", enemy.Name);
                Assert.AreEqual(14, enemy.MaxHp);
                Assert.AreEqual(3, enemy.Attack);
            }
        }

        [Test]
        public void Parse_RejectsInvalidJsonReferencesAndUnknownFields()
        {
            Assert.Throws<FormatException>(() => GridContent.Parse(CustomJson.Replace("\"enemyId\":\"goblin\",\"count\":1", "\"enemyId\":\"ghost\",\"count\":1")));
            Assert.Throws<FormatException>(() => GridContent.Parse(CustomJson.Replace("\"maxFloor\":2", "\"maxFloor\":3")));
            Assert.Throws<FormatException>(() => GridContent.Parse(CustomJson.Replace("\"count\":2", "\"count\":5")));
            Assert.Throws<FormatException>(() => GridContent.Parse(CustomJson.Replace("\"schemaVersion\":1", "\"schemaVersion\":1,\"extra\":true")));
            Assert.Throws<FormatException>(() => GridContent.Parse(CustomJson.Replace("\"attackPerFloorDivisor\":1", "\"attackPerFloorDivisor\":0")));
            Assert.Throws<FormatException>(() => GridContent.Parse("{\"schemaVersion\":1,}"));
        }

        [Test]
        public void Parse_RejectsDecimalTokenAndDuplicateKeys()
        {
            Assert.Throws<FormatException>(() => GridContent.Parse(CustomJson.Replace("\"startHp\":15", "\"startHp\":15.0")));
            Assert.Throws<FormatException>(() => GridContent.Parse(CustomJson.Replace("\"id\":\"test-slice\"", "\"id\":\"test-slice\",\"id\":\"test-slice\"")));
            Assert.Throws<FormatException>(() => GridContent.Parse(CustomJson.Replace("\"startAttack\":12", "\"startAttack\":1.2e1")));
        }
    }
}
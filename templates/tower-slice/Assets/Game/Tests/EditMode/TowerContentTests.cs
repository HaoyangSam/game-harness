using System;
using System.IO;
using GameHarness.Tower;
using NUnit.Framework;
using UnityEngine;

namespace GameHarness.TowerTests
{
    public sealed class TowerContentTests
    {
        private static string ReadTemplate()
        {
            string file = Path.Combine(Application.dataPath, "Game", "Resources", "tower-content.json");
            return File.ReadAllText(file);
        }

        [Test]
        public void ContentTemplateParsesWithCoreTowersThreeEnemiesFiveWavesAndPath()
        {
            var content = TowerContent.Parse(ReadTemplate());
            Assert.AreEqual(1, content.SchemaVersion);
            Assert.AreEqual("tower-default", content.Id);
            Assert.AreEqual(12, content.MapWidth);
            Assert.AreEqual(8, content.MapHeight);
            Assert.AreEqual(6, content.Waypoints.Count);
            Assert.Greater(content.PathCellCount, 10, "固定路径应占用多个格子");
            Assert.IsTrue(content.IsPathCell(1, 1));
            Assert.IsFalse(content.IsPathCell(2, 2));
            Assert.GreaterOrEqual(content.Towers.Count, 3, "至少保留 3 种基础塔；加塔意图会在基础上新增");
            Assert.AreEqual(3, content.Enemies.Count);
            Assert.AreEqual(5, content.Waves.Count);
            Assert.AreEqual(120, content.StartGold);
            Assert.AreEqual(10, content.BaseHp);
        }

        [Test]
        public void BadContentRejectsDuplicateIdsMissingReferencesAndInvalidPath()
        {
            string json = ReadTemplate();
            Assert.Throws<FormatException>(() => TowerContent.Parse(json.Replace("\"id\": \"cannon\"", "\"id\": \"arrow\"")));

            Assert.Throws<FormatException>(() => TowerContent.Parse(json.Replace("\"enemyId\": \"runner\"", "\"enemyId\": \"ghost\"")));

            Assert.Throws<FormatException>(() => TowerContent.Parse(System.Text.RegularExpressions.Regex.Replace(json, "\"x\":\\s*3,\\s*\"y\":\\s*1", "\"x\": 3, \"y\": 2")));

            Assert.Throws<FormatException>(() => TowerContent.Parse(json.Replace("\"cost\": 50", "\"cost\": 5")));

            Assert.Throws<FormatException>(() => TowerContent.Parse(json.Replace("\"waves\": [", "\"waves\": [{\"bogus\": 1},")));
        }

        [Test]
        public void BadJsonAndMissingRootFieldsAreRejected()
        {
            Assert.Throws<FormatException>(() => TowerContent.Parse("{ not json"));
            Assert.Throws<FormatException>(() => TowerContent.Parse(ReadTemplate().Replace("\"schemaVersion\": 1,", "")));
            Assert.Throws<FormatException>(() => TowerContent.Parse(ReadTemplate().Replace("\"startGold\": 120", "\"startGold\": 1")));
        }
    }
}
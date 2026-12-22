using System;
using System.IO;
using GameHarness.MetaSave;
using NUnit.Framework;

namespace GameHarness.Tests
{
    public class MetaProgressTests
    {
        private string _dir;

        [SetUp]
        public void SetUp()
        {
            _dir = Path.Combine(Path.GetTempPath(), "gridrun-metasave-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(_dir);
        }

        [TearDown]
        public void TearDown()
        {
            if (Directory.Exists(_dir)) Directory.Delete(_dir, true);
        }

        [Test]
        public void RecordRunTracksRunsWinsAndBestValues()
        {
            var record = new MetaRecord();
            Assert.IsTrue(record.RecordRun(false, 4, 9, 42));
            Assert.IsTrue(record.RecordRun(true, 10, 35, 100));
            Assert.AreEqual(2, record.Runs);
            Assert.AreEqual(1, record.Wins);
            Assert.AreEqual(10, record.BestFloor);
            Assert.AreEqual(35, record.BestKills);
            Assert.AreEqual(100, record.BestWinSteps);
            Assert.AreEqual(44, record.TotalKills);

            Assert.IsFalse(record.RecordRun(true, 10, 30, 120));
            Assert.AreEqual(100, record.BestWinSteps);
            Assert.AreEqual(3, record.Runs);
            Assert.AreEqual(2, record.Wins);
        }

        [Test]
        public void SaveAndLoadRoundTripSurvivesOverwrite()
        {
            string path = MetaProgressStore.DefaultPath(Path.Combine(_dir, "nested"), "gridrun-meta.txt");
            var first = new MetaRecord();
            first.RecordRun(false, 3, 7, 20);
            MetaProgressStore.Save(path, first);

            MetaRecord loaded = MetaProgressStore.LoadOrCreate(path);
            Assert.AreEqual(3, loaded.BestFloor);
            loaded.RecordRun(true, 10, 35, 90);
            MetaProgressStore.Save(path, loaded);

            MetaRecord reloaded = MetaProgressStore.LoadOrCreate(path);
            Assert.AreEqual(2, reloaded.Runs);
            Assert.AreEqual(1, reloaded.Wins);
            Assert.AreEqual(10, reloaded.BestFloor);
            Assert.AreEqual(35, reloaded.BestKills);
            Assert.AreEqual(90, reloaded.BestWinSteps);
            Assert.IsFalse(File.Exists(path + ".tmp"));
            Assert.IsFalse(File.Exists(path + ".bak"));
        }

        [Test]
        public void MissingCorruptAndNegativeValuesDegradeGracefully()
        {
            Assert.AreEqual(0, MetaProgressStore.LoadOrCreate(MetaProgressStore.DefaultPath(_dir, "missing.txt")).Runs);

            string corrupt = MetaProgressStore.DefaultPath(_dir, "corrupt.txt");
            File.WriteAllText(corrupt, "garbage\nruns=-5\nwins=abc\nbest_floor=9\nwins=99\n");
            MetaRecord parsed = MetaProgressStore.LoadOrCreate(corrupt);
            Assert.AreEqual(0, parsed.Runs);
            Assert.AreEqual(0, parsed.Wins);
            Assert.AreEqual(9, parsed.BestFloor);
        }
    }
}
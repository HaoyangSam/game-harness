using System;
using System.IO;
using NUnit.Framework;

namespace GameHarness.MetaSave.Tests
{
    public class MetaProgressTests
    {
        private string _dir;

        [SetUp]
        public void SetUp()
        {
            _dir = Path.Combine(Path.GetTempPath(), "metasave-probe-" + Guid.NewGuid().ToString("N"));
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
            Assert.AreEqual(1, record.Runs);
            Assert.AreEqual(0, record.Wins);
            Assert.AreEqual(4, record.BestFloor);
            Assert.AreEqual(9, record.BestKills);
            Assert.AreEqual(0, record.BestWinSteps);

            Assert.IsTrue(record.RecordRun(true, 10, 35, 100));
            Assert.AreEqual(2, record.Runs);
            Assert.AreEqual(1, record.Wins);
            Assert.AreEqual(10, record.BestFloor);
            Assert.AreEqual(35, record.BestKills);
            Assert.AreEqual(100, record.BestWinSteps);
            Assert.AreEqual(44, record.TotalKills);

            Assert.IsFalse(record.RecordRun(true, 10, 30, 120), "Worse win should not replace bests.");
            Assert.AreEqual(100, record.BestWinSteps);
            Assert.IsFalse(record.RecordRun(false, 6, 20, 50));
            Assert.AreEqual(10, record.BestFloor);
            Assert.AreEqual(35, record.BestKills);
            Assert.AreEqual(4, record.Runs);
            Assert.AreEqual(2, record.Wins);
            Assert.AreEqual(94, record.TotalKills);
        }

        [Test]
        public void SaveAndLoadRoundTripSurvivesOverwrite()
        {
            string path = MetaProgressStore.DefaultPath(Path.Combine(_dir, "nested"), "gridrun-meta.txt");
            var first = new MetaRecord();
            first.RecordRun(false, 3, 7, 20);
            MetaProgressStore.Save(path, first);

            MetaRecord loaded = MetaProgressStore.LoadOrCreate(path);
            Assert.AreEqual(1, loaded.Runs);
            Assert.AreEqual(3, loaded.BestFloor);
            Assert.AreEqual(7, loaded.TotalKills);

            var second = MetaRecord.Parse(loaded.Serialize());
            second.RecordRun(true, 10, 35, 90);
            MetaProgressStore.Save(path, second);

            MetaRecord reloaded = MetaProgressStore.LoadOrCreate(path);
            Assert.AreEqual(2, reloaded.Runs);
            Assert.AreEqual(1, reloaded.Wins);
            Assert.AreEqual(10, reloaded.BestFloor);
            Assert.AreEqual(35, reloaded.BestKills);
            Assert.AreEqual(90, reloaded.BestWinSteps);
            Assert.AreEqual(42, reloaded.TotalKills);
            Assert.IsFalse(File.Exists(path + ".tmp"), "Temp file must not be left behind.");
            Assert.IsFalse(File.Exists(path + ".bak"), "Backup file must not be left behind.");
        }

        [Test]
        public void MissingCorruptAndNegativeValuesDegradeGracefully()
        {
            string missing = MetaProgressStore.DefaultPath(_dir, "missing.txt");
            MetaRecord fresh = MetaProgressStore.LoadOrCreate(missing);
            Assert.AreEqual(0, fresh.Runs);

            string corruptPath = MetaProgressStore.DefaultPath(_dir, "corrupt.txt");
            File.WriteAllText(corruptPath, "garbage\nruns=-5\nwins=abc\nbest_floor=9\nwins=99\nbest_kills=4\n");
            MetaRecord parsed = MetaProgressStore.LoadOrCreate(corruptPath);
            Assert.AreEqual(0, parsed.Runs);
            Assert.AreEqual(0, parsed.Wins);
            Assert.AreEqual(9, parsed.BestFloor);
            Assert.AreEqual(4, parsed.BestKills);
            Assert.AreEqual(0, parsed.BestWinSteps);
        }
    }
}
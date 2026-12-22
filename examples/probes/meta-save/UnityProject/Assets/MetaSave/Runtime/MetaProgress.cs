using System;
using System.IO;
using System.Text;

namespace GameHarness.MetaSave
{
    /// <summary>
    /// Persistent best-run record for a game. Pure C# so it can live in a noEngineReferences
    /// runtime assembly and be unit-tested without Unity or disk IO.
    /// </summary>
    public sealed class MetaRecord
    {
        public int Runs { get; private set; }
        public int Wins { get; private set; }
        public int BestFloor { get; private set; }
        public int BestKills { get; private set; }
        public int TotalKills { get; private set; }
        public int BestWinSteps { get; private set; }

        /// <summary>Records one finished run and returns true if it set any new best.</summary>
        public bool RecordRun(bool victory, int floor, int kills, int steps)
        {
            floor = Math.Max(0, floor);
            kills = Math.Max(0, kills);
            steps = Math.Max(0, steps);

            Runs += 1;
            TotalKills += kills;
            if (victory) Wins += 1;

            bool newBest = false;
            if (floor > BestFloor)
            {
                BestFloor = floor;
                newBest = true;
            }
            if (kills > BestKills)
            {
                BestKills = kills;
                newBest = true;
            }
            if (victory && (BestWinSteps <= 0 || steps < BestWinSteps))
            {
                BestWinSteps = Math.Max(1, steps);
                newBest = true;
            }
            return newBest;
        }

        public string Serialize()
        {
            var sb = new StringBuilder();
            sb.Append("version=1\n");
            sb.Append("runs=").Append(Runs).Append('\n');
            sb.Append("wins=").Append(Wins).Append('\n');
            sb.Append("best_floor=").Append(BestFloor).Append('\n');
            sb.Append("best_kills=").Append(BestKills).Append('\n');
            sb.Append("total_kills=").Append(TotalKills).Append('\n');
            sb.Append("best_win_steps=").Append(BestWinSteps).Append('\n');
            return sb.ToString();
        }

        /// <summary>Tolerant parser: unknown keys, bad numbers and missing fields fall back to 0.</summary>
        public static MetaRecord Parse(string text)
        {
            var record = new MetaRecord();
            if (string.IsNullOrWhiteSpace(text)) return record;

            string[] lines = text.Replace("\r\n", "\n").Replace('\r', '\n').Split('\n');
            foreach (string raw in lines)
            {
                string line = raw.Trim();
                if (line.Length == 0 || line[0] == '#') continue;
                int eq = line.IndexOf('=');
                if (eq <= 0) continue;
                string key = line.Substring(0, eq).Trim().ToLowerInvariant();
                int value;
                if (!int.TryParse(line.Substring(eq + 1).Trim(), out value)) continue;
                value = Math.Max(0, value);
                switch (key)
                {
                    case "runs": record.Runs = value; break;
                    case "wins": record.Wins = Math.Min(value, record.Runs); break;
                    case "best_floor": record.BestFloor = value; break;
                    case "best_kills": record.BestKills = value; break;
                    case "total_kills": record.TotalKills = value; break;
                    case "best_win_steps": record.BestWinSteps = value; break;
                }
            }
            if (record.Wins > record.Runs) record.Wins = record.Runs;
            return record;
        }
    }

    /// <summary>Small file-backed store. Missing or corrupt files degrade to a fresh record.</summary>
    public static class MetaProgressStore
    {
        public static string DefaultPath(string directory, string fileName = "meta-progress.txt")
        {
            if (string.IsNullOrWhiteSpace(directory)) throw new ArgumentException("Directory is required.", nameof(directory));
            if (string.IsNullOrWhiteSpace(fileName)) throw new ArgumentException("File name is required.", nameof(fileName));
            return Path.Combine(directory, fileName);
        }

        public static MetaRecord LoadOrCreate(string path)
        {
            if (string.IsNullOrWhiteSpace(path)) return new MetaRecord();
            try
            {
                if (!File.Exists(path)) return new MetaRecord();
                return MetaRecord.Parse(File.ReadAllText(path, Encoding.UTF8));
            }
            catch (IOException)
            {
                return new MetaRecord();
            }
            catch (UnauthorizedAccessException)
            {
                return new MetaRecord();
            }
        }

        public static void Save(string path, MetaRecord record)
        {
            if (string.IsNullOrWhiteSpace(path)) throw new ArgumentException("Path is required.", nameof(path));
            if (record == null) throw new ArgumentNullException(nameof(record));

            string directory = Path.GetDirectoryName(Path.GetFullPath(path));
            if (!string.IsNullOrEmpty(directory)) Directory.CreateDirectory(directory);

            string tempPath = path + ".tmp";
            File.WriteAllText(tempPath, record.Serialize(), new UTF8Encoding(false));
            try
            {
                if (File.Exists(path))
                {
                    string backupPath = path + ".bak";
                    File.Replace(tempPath, path, backupPath);
                    if (File.Exists(backupPath)) File.Delete(backupPath);
                }
                else
                {
                    File.Move(tempPath, path);
                }
            }
            finally
            {
                if (File.Exists(tempPath)) File.Delete(tempPath);
            }
        }
    }
}
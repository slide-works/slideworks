using System.Globalization;

namespace SlideWorks.LoadTest;

// What the load host counted during one presenter's action, from the file it appends to (LoadStats in the acceptance
// project): database commands and the time they took (to the first row, and reading the rows), the app's CPU time, what it
// allocated, and its memory before and at its highest.
public sealed record HostCounters(long DbCommands, double DbMs, double DbReadMs, double CpuMs, double AllocatedMb, double MemoryBeforeMb, double MemoryPeakMb)
{
    private const double MB = 1024 * 1024;

    // A line is: unix ms, working set bytes, CPU ms, allocated bytes, commands, command ms, reading ms. All but the first two
    // only rise. The difference is taken from the last line before `from` to the first after `to`. Null without both.
    public static HostCounters? Between(IEnumerable<string> lines, long from, long to)
    {
        double[]? first = null;
        double[]? last = null;
        var peak = 0d;
        foreach (var line in lines)
        {
            var parts = line.Split(' ');
            if (parts.Length != 7 || !line.EndsWith(';'))
            {
                // The line being written as the file is read.
                continue;
            }
            var values = parts.Select(part => double.Parse(part.TrimEnd(';'), CultureInfo.InvariantCulture)).ToArray();
            if (values[0] <= from)
            {
                first = values;
                continue;
            }
            peak = Math.Max(peak, values[1]);
            if (values[0] >= to)
            {
                last = values;
                break;
            }
        }
        return first is null || last is null
            ? null
            : new HostCounters((long)(last[4] - first[4]), last[5] - first[5], last[6] - first[6], last[2] - first[2],
                (last[3] - first[3]) / MB, first[1] / MB, Math.Max(peak, first[1]) / MB);
    }

    public static HostCounters? Read(string path, long from, long to)
    {
        using var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
        using var reader = new StreamReader(file);
        var lines = new List<string>();
        while (reader.ReadLine() is { } line)
        {
            lines.Add(line);
        }
        return Between(lines, from, to);
    }
}

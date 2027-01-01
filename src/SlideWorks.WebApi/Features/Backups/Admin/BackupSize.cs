using System.Globalization;

namespace SlideWorks.WebApi.Features.Backups;

// A size in decimal units with at most one decimal: "48 MB", "1.2 GB".
public static class BackupSize
{
    private const double STEP = 1000;

    private static readonly string[] UNITS = ["B", "kB", "MB", "GB", "TB"];

    public static string Of(long bytes)
    {
        double value = bytes;
        var unit = 0;
        // Rounded first, so 999,999 bytes are 1 MB and never 1000 kB.
        while (unit < UNITS.Length - 1 && Math.Round(value, 1) >= STEP)
        {
            value /= STEP;
            unit++;
        }

        return $"{Math.Round(value, 1).ToString("0.#", CultureInfo.InvariantCulture)} {UNITS[unit]}";
    }
}

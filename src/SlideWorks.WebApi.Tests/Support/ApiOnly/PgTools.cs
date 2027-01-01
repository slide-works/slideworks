using System.ComponentModel;
using System.Diagnostics;

namespace SlideWorks.WebApi.Tests.Support.ApiOnly;

// pg_dump 18 for a test that runs a backup on Postgres. The one on PATH is used when it is new enough; otherwise the
// wrapper in pg-tools/ runs the one in the postgres:18 image, which shares /tmp with the host.
public static class PgTools
{
    public const string TEMP_SETTING = "SLIDEWORKS_BACKUP_TEMP";

    private const string PG_DUMP_SETTING = "SLIDEWORKS_BACKUP_PG_DUMP";

    private static readonly Lazy<bool> OnPath = new(HasPgDump18);

    public static string PgRestore => OnPath.Value ? "pg_restore" : Wrapper("pg_restore");

    // The settings of one host: a temporary folder of its own, made here and the caller's to delete, and where pg_dump is
    // when PATH has none. A run sweeps old temporary files by the host's clock, so hosts must not share a folder.
    public static IReadOnlyDictionary<string, string?> Settings()
    {
        var temp = Directory.CreateDirectory($"/tmp/slideworks-backup-tests-{Guid.NewGuid():N}").FullName;
        var settings = new Dictionary<string, string?> { [TEMP_SETTING] = temp };
        if (!OnPath.Value)
        {
            settings[PG_DUMP_SETTING] = Wrapper("pg_dump");
        }

        return settings;
    }

    private static bool HasPgDump18()
    {
        try
        {
            using var process = Process.Start(new ProcessStartInfo("pg_dump", "--version") { RedirectStandardOutput = true })!;
            var version = process.StandardOutput.ReadToEnd();
            process.WaitForExit();
            return version.StartsWith("pg_dump (PostgreSQL) 18.", StringComparison.Ordinal);
        }
        catch (Win32Exception)
        {
            return false;
        }
    }

    private static string Wrapper(string tool)
    {
        for (var directory = new DirectoryInfo(AppContext.BaseDirectory); directory != null; directory = directory.Parent)
        {
            if (File.Exists(Path.Combine(directory.FullName, "SlideWorks.slnx")))
            {
                return Path.Combine(directory.FullName, "SlideWorks.WebApi.Tests", "Support", "ApiOnly", "pg-tools", tool);
            }
        }

        throw new InvalidOperationException($"No SlideWorks.slnx above {AppContext.BaseDirectory}.");
    }
}

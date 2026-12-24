using System.Diagnostics;
using System.Text;

namespace SlideWorks.UnitTest.DirectorySync;

// The real script, run as a child process with a temporary folder of its own, so a test can see what it leaves there.
public sealed class SyncTool : IDisposable
{
    private static readonly TimeSpan _limit = TimeSpan.FromSeconds(120);

    public SyncTool()
    {
        foreach (var tool in new[] { "bash", "jq", "curl" })
        {
            var found = (Environment.GetEnvironmentVariable("PATH") ?? "").Split(':')
                .Any(p => File.Exists(Path.Combine(p, tool)));
            found.ShouldBeTrue($"{tool} isn't on the PATH; the sync tool's tests need it.");
        }
    }

    public string Folder { get; } = Directory.CreateTempSubdirectory("sync-tool-test-").FullName;

    public IDictionary<string, string> Settings { get; } = new Dictionary<string, string>();

    public static SyncTool For(ScimStandIn standIn)
    {
        var tool = new SyncTool();
        tool.Settings["SLIDEWORKS_DIRECTORY_URL"] = standIn.Url;
        return tool;
    }

    public void Dispose() => Directory.Delete(Folder, recursive: true);

    public Task<SyncOutcome> RunAsync(string input, params string[] arguments)
        => RunAsync(Encoding.UTF8.GetBytes(input), arguments);

    public async Task<SyncOutcome> RunAsync(byte[] input, params string[] arguments)
    {
        using var process = Start(arguments);
        var output = process.StandardOutput.ReadToEndAsync();
        var errors = process.StandardError.ReadToEndAsync();
        try
        {
            await process.StandardInput.BaseStream.WriteAsync(input);
            process.StandardInput.Close();
        }
        catch (IOException)
        {
            // It ended without reading, as it does on wrong usage.
        }
        await ExitAsync(process);
        return new SyncOutcome(process.ExitCode, await output, await errors);
    }

    public static async Task ExitAsync(Process process)
    {
        using var limit = new CancellationTokenSource(_limit, TimeProvider.System);
        try
        {
            await process.WaitForExitAsync(limit.Token);
        }
        catch (OperationCanceledException)
        {
            process.Kill(entireProcessTree: true);
            throw;
        }
    }

    public Process Start(params string[] arguments)
    {
        var start = new ProcessStartInfo(ScriptPath(), arguments)
        {
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
        };
        foreach (var name in start.Environment.Keys
                     .Where(k => k.StartsWith("SLIDEWORKS_", StringComparison.Ordinal)
                         || k.EndsWith("_proxy", StringComparison.OrdinalIgnoreCase))
                     .ToList())
        {
            start.Environment.Remove(name);
        }
        start.Environment["TMPDIR"] = Folder;
        foreach (var (name, value) in Settings)
        {
            start.Environment[name] = value;
        }
        return Process.Start(start)!;
    }

    private static string ScriptPath()
    {
        for (var folder = new DirectoryInfo(TestContext.CurrentContext.TestDirectory); folder != null; folder = folder.Parent)
        {
            var script = Path.Combine(folder.FullName, "directory-sync", "slideworks-directory-sync");
            if (File.Exists(script))
            {
                return script;
            }
        }
        throw new FileNotFoundException("directory-sync/slideworks-directory-sync isn't above the test folder.");
    }
}

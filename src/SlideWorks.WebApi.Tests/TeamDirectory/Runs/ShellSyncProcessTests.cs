using System.ComponentModel;
using System.Diagnostics;
using System.Globalization;
using SlideWorks.WebApi.Features.TeamDirectory.Runs;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.TeamDirectory.Runs;

// The real command runner, with short /bin/sh commands.
[TestFixture]
public class ShellSyncProcessTests
{
    private const string PREFIX = "Sync command: ";

    private readonly Dictionary<string, string> _none = [];

    private static (ShellSyncProcess Process, CollectedLogger<ShellSyncProcess> Log) Create()
    {
        var log = new CollectedLogger<ShellSyncProcess>();
        return (new ShellSyncProcess(TimeProvider.System, log), log);
    }

    private async Task<(int Exit, IReadOnlyList<string> Lines)> RunAsync(string command, Dictionary<string, string>? environment = null)
    {
        var (process, log) = Create();
        var run = process.RunAsync(command, environment ?? _none, CancellationToken.None);
        await Bounded.AwaitAsync(run, "The command");
        return (await run, [.. log.Messages.Items.Select(line => line[PREFIX.Length..])]);
    }

    [Test]
    public async Task RunAsync_WhenTheCommandEnds_ShouldGiveItsExitCodeAndLogItsStderrByTheLine()
    {
        var (exit, lines) = await RunAsync(
            "echo out; echo \"$SLIDEWORKS_DIRECTORY_RUN_ID\" >&2; printf 'two\\r\\n\\nlast' >&2; exit 3",
            new() { [SyncRunner.RUN_ID_VARIABLE] = "run-7" });

        exit.ShouldBe(3);
        lines.ShouldBe(["run-7", "two", "last"]);
    }

    [Test]
    public async Task RunAsync_WhenTheCommandPrints100MB_ShouldDropStdoutAndCutTheStderrLine()
    {
        var (exit, lines) = await RunAsync("head -c 100000000 /dev/zero; head -c 100000000 /dev/zero | tr '\\0' a >&2; echo >&2; echo end >&2");

        exit.ShouldBe(0);
        lines.ShouldBe([new string('a', ShellSyncProcess.LINE_MAX), "end"]);
    }

    [Test]
    public async Task RunAsync_WhenTheCommandReadsStdin_ShouldGiveItNothing()
    {
        var (exit, lines) = await RunAsync("cat >&2; echo end >&2");

        exit.ShouldBe(0);
        lines.ShouldBe(["end"]);
    }

    [Test]
    public async Task RunAsync_WhenTheShellCannotBeStarted_ShouldThrow()
    {
        var (process, _) = Create();

        // Longer than the system takes in one argument.
        await Should.ThrowAsync<Win32Exception>(() => process.RunAsync(new string(':', 200_000), _none, CancellationToken.None));
    }

    [Test]
    public async Task RunAsync_WhenKilled_ShouldStopTheShellAndItsChildren()
    {
        var (process, log) = Create();
        using var kill = new CancellationTokenSource();
        var run = process.RunAsync("sleep 600 & echo $! >&2; wait", _none, kill.Token);
        var child = await ChildAsync(log);
        IsAlive(child).ShouldBeTrue();

        await kill.CancelAsync();

        await Should.ThrowAsync<OperationCanceledException>(() => Bounded.AwaitAsync(run, "The killed command"));
        await Bounded.UntilAsync(() => Task.FromResult(!IsAlive(child)), "The child's death");
    }

    [Test]
    public async Task RunAsync_WhenAChildKeepsThePipesOpen_ShouldStillEndWithTheShell()
    {
        var (process, log) = Create();
        var run = process.RunAsync("sleep 600 & echo $! >&2; exit 4", _none, CancellationToken.None);
        var child = await ChildAsync(log);
        try
        {
            await Bounded.AwaitAsync(run, "The command");

            (await run).ShouldBe(4);
        }
        finally
        {
            using var left = Process.GetProcessById(child);
            left.Kill();
        }
    }

    private static async Task<int> ChildAsync(CollectedLogger<ShellSyncProcess> log)
    {
        await Bounded.AwaitAsync(log.Messages.WhenAsync(lines => lines.Count > 0), "The child's id");
        return int.Parse(log.Messages.Items[0][PREFIX.Length..], CultureInfo.InvariantCulture);
    }

    // A killed process can stay as a zombie until its new parent reaps it.
    private static bool IsAlive(int id)
    {
        var stat = $"/proc/{id}/stat";
        try
        {
            return File.ReadAllText(stat).Split(") ")[^1][0] is not ('Z' or 'X');
        }
        catch (IOException)
        {
            return false;
        }
    }
}

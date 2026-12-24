using System.ComponentModel;
using SlideWorks.WebApi.Features.TeamDirectory.Runs;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.TeamDirectory.Runs;

// The sync command as the test plays it: each start is a FakeSyncCall the test ends.
public sealed class FakeSyncProcess : ISyncProcess
{
    public CollectedItems<FakeSyncCall> Calls { get; } = new();

    public bool CannotStart { get; set; }

    public Task<int> RunAsync(string command, IReadOnlyDictionary<string, string> environment, CancellationToken kill)
    {
        if (CannotStart)
        {
            throw new Win32Exception(2, $"No such file: {command}");
        }
        var call = new FakeSyncCall(command, environment);
        kill.Register(() => call.Kill(kill));
        Calls.Add(call);
        return call.Exited;
    }

    // The nth start, counting from 1, now or later.
    public async Task<FakeSyncCall> CallAsync(int n = 1)
    {
        await Bounded.AwaitAsync(Calls.WhenAsync(calls => calls.Count >= n), $"Start number {n} of the sync command");
        return Calls.Items[n - 1];
    }
}

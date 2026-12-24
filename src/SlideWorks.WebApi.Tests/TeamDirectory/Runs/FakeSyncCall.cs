using SlideWorks.WebApi.Features.TeamDirectory.Runs;

namespace SlideWorks.WebApi.Tests.TeamDirectory.Runs;

public sealed class FakeSyncCall(string command, IReadOnlyDictionary<string, string> environment)
{
    private readonly TaskCompletionSource<int> _exit = new(TaskCreationOptions.RunContinuationsAsynchronously);

    public string Command { get; } = command;

    public IReadOnlyDictionary<string, string> Environment { get; } = environment;

    public Guid RunId => Guid.Parse(Environment[SyncRunner.RUN_ID_VARIABLE]);

    public Task<int> Exited => _exit.Task;

    public bool Killed => _exit.Task.IsCanceled;

    public void Exit(int code) => _exit.TrySetResult(code);

    public void Kill(CancellationToken kill) => _exit.TrySetCanceled(kill);
}

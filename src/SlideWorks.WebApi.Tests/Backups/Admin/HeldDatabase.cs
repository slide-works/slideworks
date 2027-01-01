using ShipLean.Backups;

namespace SlideWorks.WebApi.Tests.Backups.Admin;

// A database copy that waits to be let go, so a run stays running for as long as a test wants.
public sealed class HeldDatabase : IBackupDatabase
{
    private readonly TaskCompletionSource _release = new(TaskCreationOptions.RunContinuationsAsynchronously);

    public string Extension => "sqlite";

    public async Task CopyAsync(Stream output, CancellationToken cancellationToken)
    {
        await using var stopped = cancellationToken.Register(() => _release.TrySetCanceled(cancellationToken));
        await _release.Task;
        await output.WriteAsync(new byte[] { 1 }, cancellationToken);
    }

    public void Release() => _release.TrySetResult();
}

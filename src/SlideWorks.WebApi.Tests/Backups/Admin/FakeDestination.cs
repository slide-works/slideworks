using ShipLean.Backups;

namespace SlideWorks.WebApi.Tests.Backups.Admin;

// A destination that can only be probed and disposed of, each as the test says.
public sealed class FakeDestination(
    Func<CancellationToken, Task<BackupProbeResult>> probe, Func<ValueTask> dispose) : IBackupDestination
{
    public Task<BackupProbeResult> ProbeAsync(CancellationToken cancellationToken) => probe(cancellationToken);

    public ValueTask DisposeAsync() => dispose();

    public Task PutAsync(string key, Stream content, CancellationToken cancellationToken) => throw new NotSupportedException();

    public Task<bool> ExistsAsync(string key, CancellationToken cancellationToken) => throw new NotSupportedException();

    public Task DeleteAsync(string key, CancellationToken cancellationToken) => throw new NotSupportedException();

    public IAsyncEnumerable<BackupObject> ListAsync(string prefix, CancellationToken cancellationToken) =>
        throw new NotSupportedException();
}

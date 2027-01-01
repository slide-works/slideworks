using ShipLean.Backups;

namespace SlideWorks.WebApi.Tests.Backups.Admin;

// A destination whose probe fails in a way nothing expects, with a secret in its message.
public sealed class BrokenDestinations : IBackupDestinationFactory
{
    public bool Disposed { get; private set; }

    public IBackupDestination Create(BackupDestinationConfig config) =>
        new FakeDestination(
            _ => throw new InvalidOperationException($"Broke with {config.S3?.SecretKey}"),
            () =>
            {
                Disposed = true;
                return ValueTask.CompletedTask;
            });
}

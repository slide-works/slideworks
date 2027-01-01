using ShipLean.Backups;

namespace SlideWorks.WebApi.Tests.Backups.Admin;

// A destination that fails in a way nothing expects, with a secret in its message.
public sealed class BrokenDestinations : IBackupDestinationFactory
{
    public IBackupDestination Create(BackupDestinationConfig config) =>
        throw new InvalidOperationException($"Broke with {config.S3?.SecretKey}");
}

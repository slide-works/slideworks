using ShipLean.Backups;

namespace SlideWorks.WebApi.Features.Backups;

// What the package reads. Null until something was saved, and while the saved secrets can't be read: no backup runs then.
public sealed class BackupConfigReader(IBackupSettings settings) : IBackupConfigReader
{
    public async Task<BackupConfig?> ReadAsync(CancellationToken cancellationToken) =>
        await settings.ReadAsync(cancellationToken) is { SecretsReadable: true } saved
            ? new BackupConfig(
                saved.Enabled, saved.Destination, saved.Cron, saved.KeepCount, IncludeFiles: true, saved.Passphrase!,
                saved.PassphraseGeneration, saved.UpdatedAt)
            : null;
}

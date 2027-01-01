using ShipLean.Backups;

namespace SlideWorks.WebApi.Features.Backups;

// The saved backup settings. Secrets are protected at rest with ASP.NET Data Protection.
public interface IBackupSettings
{
    // Null until something was saved.
    Task<SavedBackupSettings?> ReadAsync(CancellationToken cancellationToken);

    // One transaction. A null SecretKey in the destination keeps the saved one, "" clears it. A destination with no access
    // key ID clears the secret, whatever SecretKey says. A null newPassphrase keeps the saved one; a new one adds 1 to
    // PassphraseGeneration. Sets UpdatedAt. Checks nothing: the caller has.
    Task SaveAsync(
        bool enabled, BackupDestinationConfig destination, string cron, int keepCount, string? newPassphrase,
        CancellationToken cancellationToken);
}

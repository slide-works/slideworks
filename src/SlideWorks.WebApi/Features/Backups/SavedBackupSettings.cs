using ShipLean.Backups;

namespace SlideWorks.WebApi.Features.Backups;

// Destination holds the secret key in the clear, and Passphrase too. When either can't be unprotected (the sign-in keys
// changed), SecretsReadable is false and both are null. HasSecretKey says one is saved, readable or not.
public sealed record SavedBackupSettings(
    bool Enabled, BackupDestinationConfig Destination, string Cron, int KeepCount, string? Passphrase, int PassphraseGeneration,
    DateTimeOffset PassphraseSetAt, DateTimeOffset UpdatedAt, bool SecretsReadable, bool HasSecretKey)
{
    // The destination's own ToString masks the secret key.
    public override string ToString() =>
        $"SavedBackupSettings {{ Enabled = {Enabled}, Destination = {Destination}, Cron = {Cron}, KeepCount = {KeepCount}, PassphraseGeneration = {PassphraseGeneration}, UpdatedAt = {UpdatedAt:O}, SecretsReadable = {SecretsReadable} }}";
}

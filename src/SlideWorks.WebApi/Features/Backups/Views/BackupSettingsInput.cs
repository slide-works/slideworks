namespace SlideWorks.WebApi.Features.Backups;

// PUT /api/admin/backups. A null Passphrase keeps the saved one.
public sealed record BackupSettingsInput(
    bool? Enabled,
    BackupDestinationInput? Destination,
    string? Cron,
    int? Keep,
    string? Passphrase)
{
    // Never prints the passphrase.
    public override string ToString() => $"BackupSettingsInput {{ Enabled = {Enabled}, Cron = {Cron}, Keep = {Keep} }}";
}

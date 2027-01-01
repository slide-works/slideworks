using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Backups;

// PUT /api/admin/backups. A null Passphrase keeps the saved one.
public sealed record BackupSettingsInput(
    [property: JsonRequired] bool Enabled,
    BackupDestinationInput? Destination,
    string Cron,
    [property: JsonRequired] int Keep,
    string? Passphrase)
{
    // Never prints the passphrase.
    public override string ToString() => $"BackupSettingsInput {{ Enabled = {Enabled}, Cron = {Cron}, Keep = {Keep} }}";
}

namespace SlideWorks.WebApi.Features.Backups;

public sealed record BackupSettingsView(
    bool Enabled, BackupDestinationView Destination, int Keep, BackupPassphraseView Passphrase, string Saved);

namespace SlideWorks.WebApi.Features.Backups;

// The one row of backup settings (table BackupSettings). The restore guide switches Enabled off with SQL, so keep its name.
// Passphrase and S3SecretKey are protected. The columns of the other provider are null.
public class BackupSettingsRow
{
    public const int ONLY_ID = 1;

    public int Id { get; set; }

    public bool Enabled { get; set; }

    public string Provider { get; set; } = "";

    public string? S3Region { get; set; }

    public string? S3EndpointUrl { get; set; }

    public string? S3Bucket { get; set; }

    public string? S3Prefix { get; set; }

    public bool? S3ForcePathStyle { get; set; }

    public string? S3AccessKeyId { get; set; }

    public string? S3SecretKey { get; set; }

    public string? FolderPath { get; set; }

    public string Cron { get; set; } = "";

    public int KeepCount { get; set; }

    public string Passphrase { get; set; } = "";

    // From 1: the first passphrase saved makes it 1.
    public int PassphraseGeneration { get; set; }

    public DateTimeOffset PassphraseSetAt { get; set; }

    public DateTimeOffset UpdatedAt { get; set; }
}

using System.Security.Cryptography;
using Agoda.IoC.Core;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using ShipLean.Backups;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Infrastructure.Database;

namespace SlideWorks.WebApi.Features.Backups;

[RegisterSingleton]
public sealed class BackupSettings(IServiceScopeFactory scopes, IDataProtectionProvider protection, TimeProvider clock) : IBackupSettings
{
    private const string PROTECTION_PURPOSE = "SlideWorks.Backups";

    private const string LOCK = "backup-settings";

    private readonly IDataProtector _protector = protection.CreateProtector(PROTECTION_PURPOSE);

    public async Task<SavedBackupSettings?> ReadAsync(CancellationToken cancellationToken)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var row = await db.BackupSettings.AsNoTracking().SingleOrDefaultAsync(cancellationToken);
        return row is null ? null : Saved(row);
    }

    public async Task SaveAsync(
        bool enabled, BackupDestinationConfig destination, string cron, int keepCount, string? newPassphrase,
        CancellationToken cancellationToken)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        // Before the read, so two first saves make one row and no generation is lost.
        await db.LockAsync(LOCK, cancellationToken);
        var row = await db.BackupSettings.SingleOrDefaultAsync(cancellationToken);
        if (row is null)
        {
            if (newPassphrase is null)
            {
                throw new InvalidOperationException("The first save of the backup settings needs a passphrase.");
            }


            row = new BackupSettingsRow { Id = BackupSettingsRow.ONLY_ID };
            db.BackupSettings.Add(row);
        }

        var now = clock.GetUtcNow();
        row.Enabled = enabled;
        row.Cron = cron;
        row.KeepCount = keepCount;
        row.UpdatedAt = now;
        SetDestination(row, destination);
        if (newPassphrase is not null)
        {
            row.Passphrase = _protector.Protect(newPassphrase);
            row.PassphraseGeneration++;
            row.PassphraseSetAt = now;
        }

        await db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
    }

    // The columns of the other provider are cleared.
    private void SetDestination(BackupSettingsRow row, BackupDestinationConfig destination)
    {
        var s3 = destination.Provider == BackupDestinationConfig.S3Provider ? destination.S3 : null;
        var accessKeyId = string.IsNullOrEmpty(s3?.AccessKeyId) ? null : s3.AccessKeyId;
        row.Provider = destination.Provider;
        row.S3Region = s3?.Region;
        row.S3EndpointUrl = s3?.EndpointUrl;
        row.S3Bucket = s3?.Bucket;
        row.S3Prefix = s3?.Prefix;
        row.S3ForcePathStyle = s3?.ForcePathStyle;
        row.S3AccessKeyId = accessKeyId;
        row.S3SecretKey = accessKeyId is null ? null : SecretKeyToStore(s3!.SecretKey, row.S3SecretKey);
        row.FolderPath = s3 is null ? destination.Folder?.Path : null;
    }

    private string? SecretKeyToStore(string? sent, string? stored) => sent switch
    {
        null => stored,
        "" => null,
        _ => _protector.Protect(sent),
    };

    private SavedBackupSettings Saved(BackupSettingsRow row)
    {
        var passphrase = Unprotect(row.Passphrase);
        var secretKey = row.S3SecretKey is null ? null : Unprotect(row.S3SecretKey);
        var readable = passphrase is not null && (row.S3SecretKey is null || secretKey is not null);
        var readableSecretKey = readable ? secretKey : null;
        var destination = row.Provider == BackupDestinationConfig.S3Provider
            ? new BackupDestinationConfig(
                row.Provider,
                new S3DestinationConfig(
                    row.S3Region!, row.S3EndpointUrl, row.S3Bucket!, row.S3Prefix!, row.S3ForcePathStyle!.Value, row.S3AccessKeyId,
                    readableSecretKey))
            : new BackupDestinationConfig(row.Provider, null, new FolderDestinationConfig(row.FolderPath!));
        return new SavedBackupSettings(
            row.Enabled, destination, row.Cron, row.KeepCount, readable ? passphrase : null, row.PassphraseGeneration,
            row.PassphraseSetAt, row.UpdatedAt, readable, row.S3SecretKey is not null);
    }

    // Null when the keys that protected it are gone.
    private string? Unprotect(string value)
    {
        try
        {
            return _protector.Unprotect(value);
        }
        catch (CryptographicException)
        {
            return null;
        }
    }
}

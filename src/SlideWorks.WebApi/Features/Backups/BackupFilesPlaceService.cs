using Agoda.IoC.Core;
using Npgsql;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Infrastructure.Setup;

namespace SlideWorks.WebApi.Features.Backups;

public interface IBackupFilesPlace
{
    BackupFilesPlace Place { get; }
}

[RegisterSingleton]
public sealed class BackupFilesPlaceService(BlobStoreChoice blobs, IConfiguration configuration) : IBackupFilesPlace
{
    public BackupFilesPlace Place => blobs.Kind switch
    {
        BlobStoreKind.S3 => BackupFilesPlace.S3,
        BlobStoreKind.Postgres when IsTheAppsDatabase() => BackupFilesPlace.Database,
        _ => BackupFilesPlace.Archive,
    };

    // The same host, port and database. Npgsql fills in the default port, and a database left out is the user's name.
    private bool IsTheAppsDatabase()
    {
        if (!StorageSettings.UsesPostgres(configuration))
        {
            return false;
        }

        var app = new NpgsqlConnectionStringBuilder(configuration[StorageSettings.DB_CONNECTION]);
        var files = new NpgsqlConnectionStringBuilder(configuration[BlobStoreServices.DB_CONNECTION]);
        return string.Equals(app.Host, files.Host, StringComparison.OrdinalIgnoreCase)
            && app.Port == files.Port
            && string.Equals(app.Database ?? app.Username, files.Database ?? files.Username, StringComparison.Ordinal);
    }
}

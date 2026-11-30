using Npgsql;
using SlideWorks.WebApi.Infrastructure.Setup;

namespace SlideWorks.WebApi.Features.Blobs;

// The blob store's part of startup (C1), run by StartupChecks after the Redis checks: logs which store was chosen (secrets
// left out) and any warning, refuses to start when Redis is set and the choice is a local folder (instances cannot share
// one), for S3 refuses a bucket that is not there, and for Postgres creates the blob table in the blob database. That happens whatever SLIDEWORKS_DB_MIGRATE says: the setting only skips EF's
// MigrateAsync (C1), and the blob table is not an EF migration.
public static class BlobStoreStartup
{
    public static async Task RunAsync(IServiceProvider services)
    {
        var choice = services.GetRequiredService<BlobStoreChoice>();
        var logger = services.GetRequiredService<ILoggerFactory>().CreateLogger(typeof(BlobStoreStartup));
        logger.LogInformation("Blob store: {Kind} ({Description})", choice.Kind, choice.Description);
        if (choice.Warning is not null)
        {
            logger.LogWarning("{Warning}", choice.Warning);
        }

        var configuration = services.GetRequiredService<IConfiguration>();
        if (StorageSettings.UsesRedis(configuration) && choice.Kind == BlobStoreKind.File)
        {
            throw StartupChecks.Refuse(services, StartupChecks.REDIS_NEEDS_SHARED_BLOBS);
        }

        if (choice.Kind == BlobStoreKind.S3)
        {
            // C3: the bucket must exist and the store never creates it. The refusal names the bucket, never the secret key.
            try
            {
                await ((S3BlobStore)services.GetRequiredService<IBlobStore>()).EnsureBucketExistsAsync(CancellationToken.None);
            }
            catch (InvalidOperationException e)
            {
                throw StartupChecks.Refuse(services, e.Message);
            }
        }

        if (choice.Kind == BlobStoreKind.Postgres)
        {
            await using var dataSource = NpgsqlDataSource.Create(configuration[BlobStoreServices.DB_CONNECTION]!);
            await PostgresBlobSchema.ApplyAsync(dataSource, CancellationToken.None);
        }
    }
}

using SlideWorks.WebApi.Features.Blobs;

namespace SlideWorks.WebApi.Infrastructure.Setup;

// What must hold before the app touches its database (C1). The first failing check logs one line and stops startup with
// StartupRefusedException, so nothing has been written. Order: Redis without Postgres, Redis reachable, the blob store
// (BlobStoreStartup), then migrations run.
public static class StartupChecks
{
    public const string REDIS_NEEDS_POSTGRES = "SLIDEWORKS_REDIS_CONNECTION needs SLIDEWORKS_DB_CONNECTION: instances cannot share a SQLite file.";

    public const string REDIS_DID_NOT_ANSWER = "Redis at SLIDEWORKS_REDIS_CONNECTION did not answer at startup.";

    public const string REDIS_NEEDS_SHARED_BLOBS = "SLIDEWORKS_REDIS_CONNECTION needs SLIDEWORKS_BLOB_S3_CONNECTION or SLIDEWORKS_BLOB_DB_CONNECTION: instances cannot share a local folder.";

    public static async Task RunAsync(IServiceProvider services)
    {
        var configuration = services.GetRequiredService<IConfiguration>();
        if (StorageSettings.UsesRedis(configuration))
        {
            if (!StorageSettings.UsesPostgres(configuration))
            {
                throw Refuse(services, REDIS_NEEDS_POSTGRES);
            }
            if (!await services.GetRequiredService<RedisConnection>().AnswersAsync())
            {
                throw Refuse(services, REDIS_DID_NOT_ANSWER);
            }
        }
        await BlobStoreStartup.RunAsync(services);
    }

    // The category of the refusal line: a type a test can replace the logger of (ILogger<IRefusals>).
    public interface IRefusals
    {
    }

    // Public so BlobStoreStartup refuses through the same line and category.
    public static StartupRefusedException Refuse(IServiceProvider services, string line)
    {
        services.GetRequiredService<ILogger<IRefusals>>().LogCritical("{Refusal}", line);
        return new StartupRefusedException(line);
    }
}

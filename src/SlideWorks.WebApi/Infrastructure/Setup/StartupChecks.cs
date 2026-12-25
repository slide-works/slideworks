using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Features.Previews;
using SlideWorks.WebApi.Features.TeamDirectory;

namespace SlideWorks.WebApi.Infrastructure.Setup;

// What must hold before the app touches its database (C1). The first failing check logs one line and stops startup with
// StartupRefusedException, so nothing has been written. Order: the team directory settings, Redis without Postgres, Redis reachable, server previews, the blob store
// (BlobStoreStartup: shared-blob refusal, then the S3 bucket refusal, D29), then migrations run.
public static class StartupChecks
{
    public const string REDIS_NEEDS_POSTGRES = "SLIDEWORKS_REDIS_CONNECTION needs SLIDEWORKS_DB_CONNECTION: instances cannot share a SQLite file.";

    public const string REDIS_DID_NOT_ANSWER = "Redis at SLIDEWORKS_REDIS_CONNECTION did not answer at startup.";

    public const string REDIS_NEEDS_SHARED_BLOBS = "SLIDEWORKS_REDIS_CONNECTION needs SLIDEWORKS_BLOB_S3_CONNECTION or SLIDEWORKS_BLOB_DB_CONNECTION: instances cannot share a local folder.";

    // Feature decision D29 (SW-1169): the fourth startup refusal. Format string; {0} is the bucket name, never a key.
    public const string S3_BUCKET_UNREACHABLE_FORMAT = "S3 bucket '{0}' from SLIDEWORKS_BLOB_S3_CONNECTION does not exist or cannot be reached.";

    public const string SERVER_PREVIEWS_NOT_BOOLEAN = "SLIDEWORKS_SERVER_PREVIEWS must be true or false.";

    public const string SERVER_PREVIEWS_NEEDS_POSTGRES = "SLIDEWORKS_SERVER_PREVIEWS needs SLIDEWORKS_DB_CONNECTION: the drawing queue is a Postgres table.";

    public const string SERVER_PREVIEWS_ON = "Server previews: on. This server draws previews and pictures for agents.";

    public static async Task RunAsync(IServiceProvider services)
    {
        var configuration = services.GetRequiredService<IConfiguration>();
        if (DirectorySettings.Problem(configuration) is { } problem)
        {
            throw Refuse(services, problem);
        }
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
        CheckServerPreviews(services, configuration);
        await BlobStoreStartup.RunAsync(services);
    }

    // Unset, empty or whitespace is off (compose passes an unset setting as an empty string).
    private static void CheckServerPreviews(IServiceProvider services, IConfiguration configuration)
    {
        var value = configuration[ServerPreviews.SETTING];
        if (!string.IsNullOrWhiteSpace(value) && !bool.TryParse(value, out _))
        {
            throw Refuse(services, SERVER_PREVIEWS_NOT_BOOLEAN);
        }
        if (!services.GetRequiredService<ServerPreviews>().On)
        {
            return;
        }
        if (!StorageSettings.UsesPostgres(configuration))
        {
            throw Refuse(services, SERVER_PREVIEWS_NEEDS_POSTGRES);
        }
        services.GetRequiredService<ILogger<ServerPreviews>>().LogInformation("{Line}", SERVER_PREVIEWS_ON);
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

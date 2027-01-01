using Npgsql;

namespace SlideWorks.WebApi.Features.Blobs;

// The blob store is S3, Postgres or a folder, whichever connection setting is present (BlobStoreChoice). The choice is
// made when IBlobStore is first resolved, so test hosts that override configuration get their own. The only place
// IBlobStore is registered; ScaleOutSetup calls Add (C8).
public static class BlobStoreServices
{
    public const string S3_CONNECTION = "SLIDEWORKS_BLOB_S3_CONNECTION";

    public const string DB_CONNECTION = "SLIDEWORKS_BLOB_DB_CONNECTION";

    public static IServiceCollection Add(IServiceCollection services)
    {
        services.AddSingleton(provider => BlobStoreChoice.From(
            provider.GetRequiredService<IConfiguration>(), provider.GetRequiredService<IHostEnvironment>().ContentRootPath));
        services.AddSingleton(provider => Create(
            provider.GetRequiredService<IConfiguration>(), provider.GetRequiredService<BlobStoreChoice>()));
        return services;
    }

    // Also used by the restore commands, which build no container.
    public static IBlobStore Create(IConfiguration configuration, BlobStoreChoice choice) => choice.Kind switch
    {
        BlobStoreKind.S3 => new S3BlobStore(S3BlobConnection.Parse(configuration[S3_CONNECTION]!)),
        BlobStoreKind.Postgres => new PostgresBlobStore(NpgsqlDataSource.Create(configuration[DB_CONNECTION]!)),
        _ => new FileSystemBlobStore(choice.Description),
    };
}

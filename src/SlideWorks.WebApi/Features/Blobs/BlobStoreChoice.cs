using Npgsql;
using SlideWorks.WebApi.Features.Images;

namespace SlideWorks.WebApi.Features.Blobs;

// Which blob store the configuration asks for (C3). There is no picker setting: the first connection setting present wins,
// S3 (SLIDEWORKS_BLOB_S3_CONNECTION), then Postgres (SLIDEWORKS_BLOB_DB_CONNECTION), else the folder at
// SLIDEWORKS_DATA_PATH (default /data, a relative path taken from the content root). Description is safe to log: no
// password (Password or SslPassword) or secret key. This is the one place the blob settings are read.
public sealed record BlobStoreChoice(BlobStoreKind Kind, string Description, string? Warning)
{
    private const string DEFAULT_DATA_PATH = "/data";

    public static BlobStoreChoice From(IConfiguration configuration, string contentRootPath)
    {
        var s3 = Present(configuration[BlobStoreServices.S3_CONNECTION]);
        var db = Present(configuration[BlobStoreServices.DB_CONNECTION]);
        if (s3 is not null)
        {
            var warning = db is null
                ? null
                : $"{BlobStoreServices.S3_CONNECTION} and {BlobStoreServices.DB_CONNECTION} are both set; S3 wins and {BlobStoreServices.DB_CONNECTION} is ignored.";
            return new BlobStoreChoice(BlobStoreKind.S3, S3BlobConnection.Parse(s3).ToString(), warning);
        }

        if (db is not null)
        {
            var builder = new NpgsqlConnectionStringBuilder(db) { Password = null, SslPassword = null };
            return new BlobStoreChoice(BlobStoreKind.Postgres, builder.ConnectionString, null);
        }

        var root = Present(configuration[ImageStore.DATA_PATH_SETTING]) ?? DEFAULT_DATA_PATH;
        return new BlobStoreChoice(BlobStoreKind.File, Path.GetFullPath(root, contentRootPath), null);
    }

    private static string? Present(string? value) => string.IsNullOrWhiteSpace(value) ? null : value;
}

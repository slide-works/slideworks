using Amazon.Runtime;
using Amazon.S3;
using DotNet.Testcontainers.Builders;
using DotNet.Testcontainers.Containers;
using SlideWorks.WebApi.Features.Blobs;

namespace SlideWorks.WebApi.Tests.Support.Storage;

// The S3-compatible server the blob store tests share (never real AWS). SLIDEWORKS_TEST_S3 (a connection string without a
// bucket, e.g. "serviceUrl=http://127.0.0.1:9000;accessKey=...;secretKey=...;forcePathStyle=true") wins; otherwise one RustFS
// container (ghcr.io/rustfs/rustfs, pinned) is started and reused across runs. It has to replace objects atomically, as S3
// does: the blob store contract reads a key while it is overwritten, and a server whose GET can mix one version's headers
// with another's bytes fails it (versitygw's posix backend does). Each caller gets a bucket of its own (NewBucketAsync), so
// test classes never share keys.
public static class S3Server
{
    public const string SETTING = "SLIDEWORKS_TEST_S3";

    public const string SECRET_KEY = "slideworks-secret";

    private const string IMAGE = "ghcr.io/rustfs/rustfs:1.0.3";
    private const string ACCESS_KEY = "slideworks";
    private const int PORT = 9000;

    private static readonly Lazy<string> Server = new(() => Task.Run(StartAsync).GetAwaiter().GetResult());

    // A new, empty bucket on the server, as a connection (with the given key prefix) for S3BlobStore.
    public static async Task<S3BlobConnection> NewBucketAsync(string prefix = "")
    {
        var bucket = $"slideworks-test-{Guid.NewGuid():N}"[..40];
        var connection = S3BlobConnection.Parse($"{Server.Value};bucket={bucket};prefix={prefix}");
        using var client = CreateClient(connection);
        await client.PutBucketAsync(bucket);
        return connection;
    }

    // The SLIDEWORKS_BLOB_S3_CONNECTION value for a connection from NewBucketAsync (ToString leaves the secret key out).
    public static string ToSetting(S3BlobConnection connection)
        => $"serviceUrl={connection.ServiceUrl};accessKey={connection.AccessKey};secretKey={connection.SecretKey};"
           + $"forcePathStyle={connection.ForcePathStyle};bucket={connection.Bucket};prefix={connection.Prefix}";

    // An SDK client of the test's own, for looking at what the store left in the bucket.
    public static AmazonS3Client CreateClient(S3BlobConnection connection)
        => new(
            new BasicAWSCredentials(connection.AccessKey, connection.SecretKey),
            new AmazonS3Config { ServiceURL = connection.ServiceUrl!.ToString(), ForcePathStyle = true, AuthenticationRegion = "us-east-1" });

    private static async Task<string> StartAsync()
    {
        var configured = Environment.GetEnvironmentVariable(SETTING);
        if (!string.IsNullOrWhiteSpace(configured))
        {
            return configured;
        }

        var container = new ContainerBuilder(IMAGE)
            .WithEnvironment("RUSTFS_ACCESS_KEY", ACCESS_KEY)
            .WithEnvironment("RUSTFS_SECRET_KEY", SECRET_KEY)
            .WithEnvironment("RUSTFS_VOLUMES", "/data")
            // World-writable: the image runs as an unprivileged user, and a plain tmpfs mount is root-only.
            .WithCreateParameterModifier(parameters => (parameters.HostConfig ??= new()).Tmpfs = new Dictionary<string, string> { ["/data"] = "rw,mode=1777" })
            .WithPortBinding(PORT, true)
            .WithWaitStrategy(Wait.ForUnixContainer().UntilHttpRequestIsSucceeded(request => request.ForPort(PORT).ForPath("/health/ready")))
            .WithReuse(true)
            .WithLabel("slideworks-tests", "rustfs-1.0.3")
            .Build();
        await container.StartAsync();
        return $"serviceUrl=http://{container.Hostname}:{container.GetMappedPublicPort(PORT)};accessKey={ACCESS_KEY};secretKey={SECRET_KEY};forcePathStyle=true";
    }
}

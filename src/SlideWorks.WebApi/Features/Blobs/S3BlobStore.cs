using System.Net;
using Amazon;
using Amazon.Runtime;
using Amazon.S3;
using Amazon.S3.Model;
using Amazon.S3.Util;

namespace SlideWorks.WebApi.Features.Blobs;

// Blobs as objects in an S3 bucket (AWS or any S3-compatible service), under the connection's prefix (C3). The content type
// is the object's Content-Type. The bucket must already exist; the store never creates it. S3 replaces an object whole, so a
// put is all or nothing as long as the upload starts only once the content is complete: PutObject needs a known length and
// the upload stream has none, so the content is first copied to a temporary file (deleted when closed). A content stream
// that fails therefore fails before S3 is touched. Checksums are calculated and validated only when S3 requires it, because
// the SDK's default checksums are rejected by some S3-compatible services. A missing key is null or false, never an
// exception, and deleting one is not an error.
public sealed class S3BlobStore : IBlobStore, IDisposable
{
    private readonly AmazonS3Client _client;

    public S3BlobStore(S3BlobConnection connection)
    {
        Connection = connection;
        _client = CreateClient(connection);
    }

    public S3BlobConnection Connection { get; }

    // Startup's check that the bucket is there. Throws InvalidOperationException naming the bucket (never the secret key).
    public async Task EnsureBucketExistsAsync(CancellationToken cancellationToken)
    {
        if (!await AmazonS3Util.DoesS3BucketExistV2Async(_client, Connection.Bucket))
        {
            throw MissingBucket(null);
        }
    }

    public async Task<long> PutAsync(string key, Stream content, string contentType, CancellationToken cancellationToken)
    {
        var objectKey = ObjectKey(key);
        await using var buffer = new FileStream(
            Path.Combine(Path.GetTempPath(), $"slideworks-s3-{Guid.NewGuid():N}.tmp"), FileMode.CreateNew, FileAccess.ReadWrite, FileShare.None, 81920,
            FileOptions.DeleteOnClose | FileOptions.Asynchronous);
        await content.CopyToAsync(buffer, cancellationToken);
        var length = buffer.Length;
        buffer.Position = 0;

        await WithBucketCheck(() => _client.PutObjectAsync(
            new PutObjectRequest { BucketName = Connection.Bucket, Key = objectKey, InputStream = buffer, ContentType = contentType },
            cancellationToken));
        return length;
    }

    public async Task<BlobContent?> GetAsync(string key, CancellationToken cancellationToken)
    {
        var objectKey = ObjectKey(key);
        try
        {
            var response = await WithBucketCheck(() => _client.GetObjectAsync(Connection.Bucket, objectKey, cancellationToken));
            return new BlobContent(new S3ObjectBody(response), response.Headers.ContentType);
        }
        catch (AmazonS3Exception e) when (e.ErrorCode == "NoSuchKey")
        {
            return null;
        }
    }

    // A ranged GET from the offset to the end. An offset at or past the end is answered 416 by S3: that is an empty rest, not
    // a missing blob.
    public async Task<Stream?> OpenAtAsync(string key, long offset, CancellationToken cancellationToken)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(offset);
        var objectKey = ObjectKey(key);
        var request = new GetObjectRequest { BucketName = Connection.Bucket, Key = objectKey };
        if (offset > 0)
        {
            request.ByteRange = new ByteRange($"bytes={offset}-");
        }

        try
        {
            return new S3ObjectBody(await WithBucketCheck(() => _client.GetObjectAsync(request, cancellationToken)));
        }
        catch (AmazonS3Exception e) when (e.ErrorCode == "NoSuchKey")
        {
            return null;
        }
        catch (AmazonS3Exception e) when (e.StatusCode == HttpStatusCode.RequestedRangeNotSatisfiable)
        {
            return await ExistsAsync(key, cancellationToken) ? Stream.Null : null;
        }
    }

    public async Task<bool> ExistsAsync(string key, CancellationToken cancellationToken)
    {
        var objectKey = ObjectKey(key);
        try
        {
            await _client.GetObjectMetadataAsync(Connection.Bucket, objectKey, cancellationToken);
            return true;
        }
        catch (AmazonS3Exception e) when (e.StatusCode == HttpStatusCode.NotFound)
        {
            // A HEAD answer has no body, so a missing key and a missing bucket look the same: ask about the bucket.
            if (!await AmazonS3Util.DoesS3BucketExistV2Async(_client, Connection.Bucket))
            {
                throw MissingBucket(e);
            }

            return false;
        }
    }

    // S3 answers a delete of a missing key with success too.
    public async Task DeleteAsync(string key, CancellationToken cancellationToken)
    {
        var objectKey = ObjectKey(key);
        await WithBucketCheck(() => _client.DeleteObjectAsync(Connection.Bucket, objectKey, cancellationToken));
    }

    public void Dispose() => _client.Dispose();

    private static AmazonS3Client CreateClient(S3BlobConnection connection)
    {
        var config = new AmazonS3Config
        {
            RequestChecksumCalculation = RequestChecksumCalculation.WHEN_REQUIRED,
            ResponseChecksumValidation = ResponseChecksumValidation.WHEN_REQUIRED,
            ForcePathStyle = connection.ForcePathStyle,
        };
        if (connection.ServiceUrl is not null)
        {
            config.ServiceURL = connection.ServiceUrl.ToString();
            config.AuthenticationRegion = connection.Region ?? "us-east-1";
        }
        else
        {
            config.RegionEndpoint = RegionEndpoint.GetBySystemName(connection.Region);
        }

        if (connection.Anonymous)
        {
            return new AmazonS3Client(new AnonymousAWSCredentials(), config);
        }

        return connection.AccessKey is null
            ? new AmazonS3Client(config)
            : new AmazonS3Client(new BasicAWSCredentials(connection.AccessKey, connection.SecretKey), config);
    }

    private string ObjectKey(string key)
    {
        BlobKey.Check(key);
        return Connection.Prefix + key;
    }

    private async Task<T> WithBucketCheck<T>(Func<Task<T>> call)
    {
        try
        {
            return await call();
        }
        catch (AmazonS3Exception e) when (e.ErrorCode == "NoSuchBucket")
        {
            throw MissingBucket(e);
        }
    }

    private InvalidOperationException MissingBucket(Exception? inner)
        => new($"The S3 bucket '{Connection.Bucket}' does not exist. Create it before using {BlobStoreServices.S3_CONNECTION}.", inner);
}

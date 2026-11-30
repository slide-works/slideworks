namespace SlideWorks.WebApi.Features.Blobs;

// The S3 store's place in the choice. Every member throws until the S3 implementation (AWSSDK.S3, over the same contract
// suite as the other stores) replaces this class's body.
public sealed class S3BlobStore(S3BlobConnection connection) : IBlobStore
{
    private const string NOT_BUILT = "TODO: S3BlobStore is a shell; replace every member with the AWSSDK.S3 implementation.";

    public S3BlobConnection Connection { get; } = connection;

    public Task<long> PutAsync(string key, Stream content, string contentType, CancellationToken cancellationToken)
        => throw new NotImplementedException(NOT_BUILT);

    public Task<BlobContent?> GetAsync(string key, CancellationToken cancellationToken)
        => throw new NotImplementedException(NOT_BUILT);

    public Task<Stream?> OpenAtAsync(string key, long offset, CancellationToken cancellationToken)
        => throw new NotImplementedException(NOT_BUILT);

    public Task<bool> ExistsAsync(string key, CancellationToken cancellationToken)
        => throw new NotImplementedException(NOT_BUILT);

    public Task DeleteAsync(string key, CancellationToken cancellationToken)
        => throw new NotImplementedException(NOT_BUILT);
}

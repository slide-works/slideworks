using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Blobs;

// BlobStoreContract on RustFS (S3Server): one bucket for the class, every test on its own keys.
[TestFixture]
public class S3BlobStoreContractTests : BlobStoreContract
{
    private S3BlobStore _store = null!;

    protected override IBlobStore Store => _store;

    [OneTimeSetUp]
    public async Task CreateStore() => _store = new S3BlobStore(await S3Server.NewBucketAsync());

    [OneTimeTearDown]
    public void DisposeStore() => _store.Dispose();
}

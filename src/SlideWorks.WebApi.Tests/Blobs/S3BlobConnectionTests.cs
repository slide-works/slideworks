using SlideWorks.WebApi.Features.Blobs;

namespace SlideWorks.WebApi.Tests.Blobs;

[TestFixture]
public class S3BlobConnectionTests
{
    [Test]
    public void Parse_WhenEverySettingIsGiven_ShouldReadThemAll()
    {
        var connection = S3BlobConnection.Parse("bucket=slides;serviceUrl=http://rustfs:9000;accessKey=ak;secretKey=sk;forcePathStyle=true;prefix=slideworks/");

        connection.ShouldBe(new S3BlobConnection("slides", null, new Uri("http://rustfs:9000"), "ak", "sk", true, "slideworks/"));
    }

    [Test]
    public void Parse_WhenAnonymous_ShouldLeaveTheKeysOut()
    {
        var connection = S3BlobConnection.Parse("bucket=slides;serviceUrl=http://s3.storefront.svc.cluster.local;forcePathStyle=true;anonymous=true");

        connection.Anonymous.ShouldBeTrue();
        connection.AccessKey.ShouldBeNull();
        connection.SecretKey.ShouldBeNull();
        connection.ForcePathStyle.ShouldBeTrue();
    }

    [Test]
    public void Parse_WhenOnlyBucketAndRegionAreGiven_ShouldUseTheDefaultCredentialChain()
    {
        var connection = S3BlobConnection.Parse("bucket=slides;region=ap-southeast-1");

        connection.AccessKey.ShouldBeNull();
        connection.SecretKey.ShouldBeNull();
        connection.ForcePathStyle.ShouldBeFalse();
        connection.Prefix.ShouldBeEmpty();
    }

    [TestCase("region=eu-west-1", "needs a bucket")]
    [TestCase("bucket=b", "needs a region or a serviceUrl")]
    [TestCase("bucket=b;region=r;accessKey=ak", "together, or neither")]
    [TestCase("bucket=b;region=r;color=red", "unknown setting 'color'")]
    [TestCase("bucket=b;serviceUrl=ftp://x", "not an http(s) URL")]
    [TestCase("bucket=b;region=r;forcePathStyle=maybe", "not true or false")]
    [TestCase("bucket=b;region=r;anonymous=maybe", "anonymous that is not true or false")]
    [TestCase("bucket=b;region=r;anonymous=true;accessKey=ak;secretKey=sk", "together with accessKey")]
    public void Parse_WhenUnusable_ShouldNameTheProblem(string text, string expected)
    {
        var failure = Should.Throw<FormatException>(() => S3BlobConnection.Parse(text));

        failure.Message.ShouldContain(expected);
    }

    [Test]
    public void ToString_WhenThereIsASecretKey_ShouldNotPrintIt()
    {
        var text = S3BlobConnection.Parse("bucket=b;region=r;accessKey=ak;secretKey=very-secret").ToString();

        text.ShouldNotContain("very-secret");
        text.ShouldContain("accessKey=ak");
    }
}

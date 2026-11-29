using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.AppLinks;

// Valid fingerprints are served upper-cased, in the order listed.
[TestFixture]
public class AppLinksFingerprintFormatTests : ApiTestFixture
{
    private const string LOWER = "aa:bb:cc:dd:ee:ff:00:11:22:33:44:55:66:77:88:99:aa:bb:cc:dd:ee:ff:00:11:22:33:44:55:66:77:88:99";

    protected override Dictionary<string, string?> ExtraConfig => new() { ["SLIDEWORKS_ANDROID_CERT_SHA256"] = LOWER };

    [Test]
    public async Task AssetLinks_WhenFingerprintIsLowerCase_ShouldServeItUpperCase()
    {
        using var client = ClientFor(TestUser.Anonymous);

        var body = await client.GetFromJsonAsync<JsonElement>("/.well-known/assetlinks.json");

        body[0].GetProperty("target").GetProperty("sha256_cert_fingerprints").EnumerateArray().Select(f => f.GetString()).ShouldBe([LOWER.ToUpperInvariant()]);
    }
}

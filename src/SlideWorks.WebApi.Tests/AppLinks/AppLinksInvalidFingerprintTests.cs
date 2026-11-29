using System.Net;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.AppLinks;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.AppLinks;

// One malformed fingerprint (wrong length, non-hex, bad separators, a blank entry) makes the whole setting count as not
// configured: assetlinks.json is 404, one warning is logged for the setting, and nothing crashes.
[TestFixture(VALID + "," + SHORT, TestName = "one entry too short")]
[TestFixture(VALID + ",,"+ VALID, TestName = "blank entry between commas")]
[TestFixture(VALID + ",", TestName = "trailing comma")]
[TestFixture(NON_HEX, TestName = "non-hex byte")]
[TestFixture(DASHES, TestName = "dash separators")]
[TestFixture(NO_SEPARATORS, TestName = "no separators")]
public class AppLinksInvalidFingerprintTests(string setting) : ApiTestFixture
{
    private const string VALID = "14:6D:E9:83:C5:73:06:50:D8:EE:B9:95:2F:34:FC:64:14:6D:E9:83:C5:73:06:50:D8:EE:B9:95:2F:34:FC:64";
    private const string SHORT = "14:6D:E9:83:C5:73:06:50:D8:EE:B9:95:2F:34:FC:64";
    private const string NON_HEX = "ZZ:6D:E9:83:C5:73:06:50:D8:EE:B9:95:2F:34:FC:64:14:6D:E9:83:C5:73:06:50:D8:EE:B9:95:2F:34:FC:64";
    private const string DASHES = "14-6D-E9-83-C5-73-06-50-D8-EE-B9-95-2F-34-FC-64-14-6D-E9-83-C5-73-06-50-D8-EE-B9-95-2F-34-FC-64";
    private const string NO_SEPARATORS = "146DE983C5730650D8EEB9952F34FC64146DE983C5730650D8EEB9952F34FC64";

    private CapturingLoggerProvider _logs = null!;

    protected override Dictionary<string, string?> ExtraConfig => new() { ["SLIDEWORKS_ANDROID_CERT_SHA256"] = setting };

    protected override Action<IServiceCollection>? ConfigureTestServices => services => _logs = CapturingLoggerProvider.Replace<AppLinkFiles>(services);

    [Test]
    public async Task AssetLinks_WhenAFingerprintIsInvalid_ShouldReturn404()
    {
        using var client = ClientFor(TestUser.Anonymous);

        var response = await client.GetAsync("/.well-known/assetlinks.json");

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task AssetLinks_WhenAskedRepeatedlyWithAnInvalidFingerprint_ShouldWarnOnce()
    {
        using var client = ClientFor(TestUser.Anonymous);

        await client.GetAsync("/.well-known/assetlinks.json");
        await client.GetAsync("/.well-known/assetlinks.json");
        await client.GetAsync("/.well-known/assetlinks.json");

        _logs.Lines.Count(l => l.Contains(AppLinkSettings.ANDROID_CERT_SHA256_KEY)).ShouldBe(1);
    }
}

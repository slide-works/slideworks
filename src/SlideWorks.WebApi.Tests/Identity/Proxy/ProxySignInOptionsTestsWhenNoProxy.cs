using System.Text.Json;
using SlideWorks.WebApi.Infrastructure.Identity.Google;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Identity.Proxy;

[TestFixture]
public class ProxySignInOptionsTestsWhenNoProxy : ApiTestFixture
{
    protected override TestUser SignedInAs => TestUser.Anonymous;

    protected override Dictionary<string, string?> ExtraConfig => new()
    {
        [GoogleSignInSettings.CLIENT_ID_KEY] = "test-client-id",
        [GoogleSignInSettings.CLIENT_SECRET_KEY] = "test-client-secret",
    };

    [Test]
    public async Task Options_WhenNoProxySetting_ShouldReportProxyOffAndLeaveGoogle()
    {
        var options = JsonDocument.Parse(await Client.GetStringAsync("/api/signin/options")).RootElement;

        options.GetProperty("google").GetBoolean().ShouldBeTrue();
        options.GetProperty("proxy").GetBoolean().ShouldBeFalse();
        options.GetProperty("signOutUrl").ValueKind.ShouldBe(JsonValueKind.Null);
    }
}
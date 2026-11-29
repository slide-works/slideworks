using System.Text.Json;
using SlideWorks.WebApi.Infrastructure.Identity.Proxy;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Identity.Proxy;

[TestFixture]
public class ProxySignInOptionsTests : ApiTestFixture
{
    protected override TestUser SignedInAs => TestUser.Anonymous;

    protected override Dictionary<string, string?> ExtraConfig => new()
    {
        [ProxySignInSettings.TokenHeaderKey] = "Authorization",
        [ProxySignInSettings.IssuerKey] = "https://127.0.0.1/identity",
        [ProxySignInSettings.SignOutUrlKey] = "/proxy-signout",
    };

    [Test]
    public async Task Options_WhenTokenHeaderSet_ShouldReportProxyAndTheSignOutUrl()
    {
        var options = JsonDocument.Parse(await Client.GetStringAsync("/api/signin/options")).RootElement;

        options.GetProperty("google").GetBoolean().ShouldBeFalse();
        options.GetProperty("proxy").GetBoolean().ShouldBeTrue();
        options.GetProperty("signOutUrl").GetString().ShouldBe("/proxy-signout");
    }
}
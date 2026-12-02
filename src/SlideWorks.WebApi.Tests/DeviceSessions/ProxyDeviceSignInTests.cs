using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.WebApi.Infrastructure.Identity.Proxy;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.DeviceSessions;

// Device sign-in when proxy sign-in settings are on but SLIDEWORKS_IDENTITY_PROXY is off (SW-1136).
[TestFixture]
public class ProxyDeviceSignInTests : ApiTestFixture
{
    private const string STATE = "state-1234567890abcdef";
    private const string DEVICE = "Sam's Pixel";

    protected override Dictionary<string, string?> ExtraConfig => new()
    {
        [ProxySignInSettings.TokenHeaderKey] = "Authorization",
        [ProxySignInSettings.IssuerKey] = "https://127.0.0.1/proxy",
    };

    [Test]
    public async Task Codes_WhenProxyTokenHeaderIsSet_ShouldStillMint()
    {
        using var response = await Client.PostAsJsonAsync(
            "/api/auth/device-sessions/codes",
            new { challenge = Pkce.S256(Pkce.NewVerifier()), state = STATE, deviceName = DEVICE });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        var url = body.GetProperty("openAppUrl").GetString().ShouldNotBeNull();
        url.ShouldMatch($"^slideworks://signed-in\\?code=[A-Za-z0-9_-]{{43}}&state={STATE}&iss={Uri.EscapeDataString(PublicUrl)}$");
    }
}
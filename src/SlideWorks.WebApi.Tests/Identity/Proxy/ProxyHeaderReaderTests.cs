using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Infrastructure.Identity.Proxy;
using SlideWorks.WebApi.Infrastructure.Setup;
using SlideWorks.WebApi.Tests.RateLimits;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Identity.Proxy;

[TestFixture]
public class ProxyHeaderReaderTests : ApiTestFixture
{
    private const string ProxyEmailHeader = "X-Test-Proxy-Email";

    private const string ProxyNameHeader = "X-Test-Proxy-Name";

    private const string LoopbackPeer = "127.0.0.1";

    private const string UntrustedPeer = "203.0.113.9";

    private const string TrustedProxyPeer = "10.0.0.1";

    protected override TestUser SignedInAs => TestUser.Anonymous;

    protected override Dictionary<string, string?> ExtraConfig => new()
    {
        [ProxySignInSettings.EmailHeaderKey] = ProxyEmailHeader,
        [ProxySignInSettings.NameHeaderKey] = ProxyNameHeader,
        [TrustedProxiesSetup.CONFIG_KEY] = "10.0.0.0/8",
    };

    protected override Action<IServiceCollection>? ConfigureTestServices => TestRemoteAddress.AddTo;

    [Test]
    public async Task Read_WhenPeerIsLoopback_ShouldReturnTheEmail()
    {
        var email = NewEmail();
        var request = HttpRequestWithPeer(LoopbackPeer, (ProxyEmailHeader, email), (ProxyNameHeader, "Loopback User"));

        var identity = await Factory.Services.GetRequiredService<IProxyHeaderReader>().ReadAsync(request, CancellationToken.None);

        identity.ShouldBe(new ProxyIdentity(email, "Loopback User"));
    }

    [Test]
    public async Task Read_WhenPeerIsNotTrusted_ShouldReturnNoIdentity()
    {
        var email = NewEmail();
        var request = HttpRequestWithPeer(UntrustedPeer, (ProxyEmailHeader, email));

        var identity = await Factory.Services.GetRequiredService<IProxyHeaderReader>().ReadAsync(request, CancellationToken.None);

        identity.ShouldBeNull();
        (await CountUsersAsync(email)).ShouldBe(0);
    }

    [Test]
    public async Task Journey_WhenHeaderModeAndLoopback_ShouldIssueSession()
    {
        var email = NewEmail();
        using var client = ProxyClient(LoopbackPeer, email, "Journey User");

        using var page = await client.GetAsync("/");
        using var me = await client.GetAsync("/api/me");

        page.Headers.GetValues("Set-Cookie").ShouldContain(c => c.StartsWith($"{AuthSetup.SESSION_COOKIE}=", StringComparison.Ordinal) && !c.StartsWith($"{AuthSetup.SESSION_COOKIE}=;", StringComparison.Ordinal));
        me.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await me.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("email").GetString().ShouldBe(email);
    }

    [Test]
    public async Task Read_WhenTrustedProxyPeer_ShouldReturnTheEmail()
    {
        var email = NewEmail();
        var request = HttpRequestWithPeer(TrustedProxyPeer, (ProxyEmailHeader, email));

        var identity = await Factory.Services.GetRequiredService<IProxyHeaderReader>().ReadAsync(request, CancellationToken.None);

        identity.ShouldBe(new ProxyIdentity(email, null));
    }

    [Test]
    public async Task Read_WhenForwardedForDiffersFromCapturedPeer_ShouldTrustTheCapturedPeer()
    {
        var email = NewEmail();
        var context = new DefaultHttpContext();
        context.Connection.RemoteIpAddress = IPAddress.Parse(UntrustedPeer);
        context.Features.Set<IProxyPeer>(new CapturedPeer(IPAddress.Parse(LoopbackPeer)));
        context.Request.Headers.Append(ProxyEmailHeader, email);
        context.Request.Headers.Append("X-Forwarded-For", UntrustedPeer);

        var identity = await Factory.Services.GetRequiredService<IProxyHeaderReader>().ReadAsync(context.Request, CancellationToken.None);

        identity.ShouldBe(new ProxyIdentity(email, null));
    }

    [Test]
    public async Task ReadAndJourney_WhenLoopbackPeer_ShouldReturnTheSameEmail()
    {
        var email = NewEmail();
        var direct = await Factory.Services.GetRequiredService<IProxyHeaderReader>()
            .ReadAsync(HttpRequestWithPeer(LoopbackPeer, (ProxyEmailHeader, email)), CancellationToken.None);
        using var client = ProxyClient(LoopbackPeer, email);
        using var page = await client.GetAsync("/");
        using var me = await client.GetAsync("/api/me");

        direct!.Email.ShouldBe(email);
        page.Headers.GetValues("Set-Cookie").ShouldContain(c => c.StartsWith($"{AuthSetup.SESSION_COOKIE}=", StringComparison.Ordinal));
        (await me.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("email").GetString().ShouldBe(email);
    }

    [Test]
    public async Task Journey_WhenSecondRequestIsFromUntrustedPeer_ShouldCreateNobody()
    {
        var email = NewEmail();
        using var trusted = ProxyClient(LoopbackPeer, email, "First Arrival");
        using var signedIn = await trusted.GetAsync("/");
        signedIn.Headers.GetValues("Set-Cookie").ShouldContain(c => c.StartsWith($"{AuthSetup.SESSION_COOKIE}=", StringComparison.Ordinal));
        (await CountUsersAsync(email)).ShouldBe(1);

        using var untrusted = ProxyClient(UntrustedPeer, email, "Should Not Arrive");
        using var ignored = await untrusted.GetAsync("/");
        using var me = await untrusted.GetAsync("/api/me");

        ignored.Headers.Contains("Set-Cookie").ShouldBeFalse();
        me.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await CountUsersAsync(email)).ShouldBe(1);
    }

    [Test]
    public async Task Read_WhenEmailIsNotUsable_ShouldReturnNoIdentity()
    {
        var request = HttpRequestWithPeer(LoopbackPeer, (ProxyEmailHeader, "not-an-email"));

        var identity = await Factory.Services.GetRequiredService<IProxyHeaderReader>().ReadAsync(request, CancellationToken.None);

        identity.ShouldBeNull();
    }

    [Test]
    public async Task Read_WhenEmailHeaderIsBlank_ShouldReturnNoIdentity()
    {
        var request = HttpRequestWithPeer(LoopbackPeer, (ProxyEmailHeader, "   "));

        var identity = await Factory.Services.GetRequiredService<IProxyHeaderReader>().ReadAsync(request, CancellationToken.None);

        identity.ShouldBeNull();
    }

    private static HttpRequest HttpRequestWithPeer(string peer, params (string Name, string Value)[] headers)
    {
        var context = new DefaultHttpContext();
        context.Connection.RemoteIpAddress = IPAddress.Parse(peer);
        context.Features.Set<IProxyPeer>(new CapturedPeer(IPAddress.Parse(peer)));
        foreach (var (name, value) in headers)
        {
            context.Request.Headers.Append(name, value);
        }

        return context.Request;
    }

    private HttpClient ProxyClient(string peer, string email, string? name = null)
    {
        var client = Factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
        client.DefaultRequestHeaders.Add("Origin", PublicUrl);
        client.DefaultRequestHeaders.Add(TestRemoteAddress.HEADER, peer);
        client.DefaultRequestHeaders.Add(ProxyEmailHeader, email);
        if (name != null)
        {
            client.DefaultRequestHeaders.Add(ProxyNameHeader, name);
        }

        return client;
    }

    private static string NewEmail() => $"proxy-{Guid.NewGuid():N}@example.test";

    private async Task<int> CountUsersAsync(string email)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.Users.CountAsync(u => u.Email == email);
    }

    private sealed class CapturedPeer(IPAddress? remoteAddress) : IProxyPeer
    {
        public IPAddress? RemoteAddress { get; } = remoteAddress;
    }
}
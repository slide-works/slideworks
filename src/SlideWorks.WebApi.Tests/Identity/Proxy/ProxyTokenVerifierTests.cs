using System.Net;
using System.Security.Cryptography;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Infrastructure.Identity.Proxy;
using SlideWorks.WebApi.Infrastructure.Setup;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Identity.Proxy;

[TestFixture]
public class ProxyTokenVerifierTests
{
    private readonly FakeTimeProvider _clock = new(DateTimeOffset.FromUnixTimeSeconds(TimeProvider.System.GetUtcNow().ToUnixTimeSeconds()));

    private string _dbPath = null!;

    private WebApplicationFactory<ApiMarker> _factory = null!;

    private TestProxyIdentity _identity = null!;

    [SetUp]
    public void SetUp()
    {
        _identity = new TestProxyIdentity();
        _dbPath = TestAppFactory.NewDatabasePath();
        _factory = TestAppFactory.Create(_dbPath, _clock, ExtraConfig(), configureServices: ConfigureTestServices);
    }

    [TearDown]
    public void TearDown()
    {
        _factory.Dispose();
        TestAppFactory.DeleteDatabase(_dbPath);
        _identity.Dispose();
    }

    [Test]
    public async Task Verify_WhenTokenIsSigned_ShouldReturnEmailAndName()
    {
        const string email = "Ada.Lovelace@EXAMPLE.test";
        const string name = "Ada Lovelace";
        var token = _identity.MintToken(_clock.GetUtcNow(), email, name);
        using var scope = _factory.Services.CreateScope();
        var verifier = scope.ServiceProvider.GetRequiredService<IProxyTokenVerifier>();

        var direct = await verifier.VerifyAsync(token, _identity.KeySet, CancellationToken.None);

        direct.ShouldNotBeNull();
        direct.Email.ShouldBe("ada.lovelace@example.test");
        direct.Name.ShouldBe(name);

        using var client = _factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
        client.DefaultRequestHeaders.Add("Origin", TestAppFactory.PUBLIC_URL);
        client.DefaultRequestHeaders.Add("Authorization", $"Bearer {token}");

        using var page = await client.GetAsync("/");
        using var me = await client.GetAsync("/api/me");

        page.Headers.GetValues("Set-Cookie").ShouldContain(c => c.StartsWith($"{AuthSetup.SESSION_COOKIE}=", StringComparison.Ordinal) && !c.StartsWith($"{AuthSetup.SESSION_COOKIE}=;", StringComparison.Ordinal));
        me.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await me.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("email").GetString().ShouldBe(direct.Email);
    }

    [Test]
    public async Task Verify_WhenEmailVerifiedIsFalse_ShouldReturnNoIdentity()
    {
        var token = _identity.MintToken(_clock.GetUtcNow(), "unverified@example.test", emailVerified: false);
        using var scope = _factory.Services.CreateScope();
        var verifier = scope.ServiceProvider.GetRequiredService<IProxyTokenVerifier>();

        (await verifier.VerifyAsync(token, _identity.KeySet, CancellationToken.None)).ShouldBeNull();
    }

    [Test]
    public async Task Verify_WhenSignatureIsWrong_ShouldReturnNoIdentity()
    {
        using var otherKey = RSA.Create(2048);
        var token = _identity.MintToken(_clock.GetUtcNow(), "wrong@example.test", signingKey: otherKey);
        using var scope = _factory.Services.CreateScope();
        var verifier = scope.ServiceProvider.GetRequiredService<IProxyTokenVerifier>();

        (await verifier.VerifyAsync(token, _identity.KeySet, CancellationToken.None)).ShouldBeNull();
    }

    [Test]
    public async Task Journey_WhenTokenIsSigned_ShouldIssueSession()
    {
        var email = $"journey-{Guid.NewGuid():N}@example.test";
        var token = _identity.MintToken(_clock.GetUtcNow(), email, "Journey User");
        using var client = _factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
        client.DefaultRequestHeaders.Add("Origin", TestAppFactory.PUBLIC_URL);
        client.DefaultRequestHeaders.Add("Authorization", $"Bearer {token}");

        using var page = await client.GetAsync("/");
        using var me = await client.GetAsync("/api/me");

        page.Headers.GetValues("Set-Cookie").ShouldContain(c => c.StartsWith($"{AuthSetup.SESSION_COOKIE}=", StringComparison.Ordinal) && !c.StartsWith($"{AuthSetup.SESSION_COOKIE}=;", StringComparison.Ordinal));
        me.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await me.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("email").GetString().ShouldBe(email);
    }

    private static Dictionary<string, string?> ExtraConfig() => new()
    {
        [ProxySignInSettings.TokenHeaderKey] = "Authorization",
        [ProxySignInSettings.IssuerKey] = TestProxyIdentity.Issuer,
        [ProxySignInSettings.AudienceKey] = TestProxyIdentity.DefaultAudience,
    };

    private void ConfigureTestServices(IServiceCollection services)
        => services.Replace(ServiceDescriptor.Singleton<IProxyKeySource>(new FixedProxyKeySource(_identity.KeySet)));

    private sealed class FixedProxyKeySource(ProxyKeySet keys) : IProxyKeySource
    {
        public Task<ProxyKeySet?> GetAsync(string? keyId, CancellationToken cancellationToken) => Task.FromResult<ProxyKeySet?>(keys);
    }
}
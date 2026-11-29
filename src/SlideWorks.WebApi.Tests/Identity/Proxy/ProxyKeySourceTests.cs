using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Infrastructure.Identity.Proxy;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Identity.Proxy;

[TestFixture]
[NonParallelizable]
public class ProxyKeySourceTests
{
    private static readonly DateTime TokenIssuedAt = new(2026, 1, 15, 12, 0, 0, DateTimeKind.Utc);

    private readonly FakeTimeProvider _clock = new(DateTimeOffset.FromUnixTimeSeconds(TimeProvider.System.GetUtcNow().ToUnixTimeSeconds()));

    private string _dbPath = null!;

    private WebApplicationFactory<ApiMarker> _factory = null!;

    private TestProxySigningKeys _keys = null!;

    private RecordingProxyTokenVerifier _verifier = null!;

    [SetUp]
    public void SetUp()
    {
        _keys = new TestProxySigningKeys();
        _verifier = new RecordingProxyTokenVerifier();
        _dbPath = TestAppFactory.NewDatabasePath();
        _factory = TestAppFactory.Create(_dbPath, _clock, ExtraConfig(), NamedHandlers(), ConfigureTestServices);
    }

    [TearDown]
    public void TearDown()
    {
        _factory.Dispose();
        TestAppFactory.DeleteDatabase(_dbPath);
        _keys.Dispose();
    }

    [Test]
    public async Task Keys_WhenJwksUrlSet_ShouldNotUseDiscovery()
    {
        _keys.SetDefaultKids("direct-jwks");

        var keys = await GetKeysAsync("direct-jwks");

        _keys.DiscoveryRequestCount.ShouldBe(0);
        _keys.JwksRequestCount.ShouldBe(1);
        keys.ShouldNotBeNull();
        keys.Json.ShouldContain("direct-jwks");
    }

    [Test]
    public async Task Keys_WhenKeyIdIsUnknown_ShouldReadAgain()
    {
        _keys.EnqueueJwksBatches(["first-key"], ["second-key"]);

        var keys = await GetKeysAsync("second-key");

        _keys.JwksRequestCount.ShouldBe(2);
        keys.ShouldNotBeNull();
        keys.Json.ShouldContain("second-key");
    }

    [Test]
    public async Task Keys_WhenEndpointIsDown_ShouldReturnNullAndKeepRunning()
    {
        _keys.FailJwks();

        (await GetKeysAsync("missing")).ShouldBeNull();
        (await GetKeysAsync("missing")).ShouldBeNull();

        using var scope = _factory.Services.CreateScope();
        scope.ServiceProvider.GetRequiredService<IProxyKeySource>().ShouldBeOfType<ProxyKeySource>();
    }

    [Test]
    public async Task Journey_WhenReaderAsksForKeys_ShouldPassThemToTheVerifier()
    {
        _keys.SetDefaultKids(RecordingProxyTokenVerifier.ExpectedKid);
        var token = _keys.MintToken(RecordingProxyTokenVerifier.ExpectedKid, TokenIssuedAt);
        var context = new DefaultHttpContext();
        context.Request.Headers.Authorization = $"Bearer {token}";
        using var scope = _factory.Services.CreateScope();
        var reader = scope.ServiceProvider.GetRequiredService<IProxyIdentityReader>();

        var identity = await reader.ReadAsync(context.Request, CancellationToken.None);

        _verifier.LastKeys.ShouldNotBeNull();
        _verifier.LastKeys.Json.ShouldContain(RecordingProxyTokenVerifier.ExpectedKid);
        identity.ShouldBe(_verifier.FixedIdentity);
    }

    private async Task<ProxyKeySet?> GetKeysAsync(string? keyId)
    {
        using var scope = _factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<IProxyKeySource>().GetAsync(keyId, CancellationToken.None);
    }

    private static Dictionary<string, string?> ExtraConfig() => new()
    {
        [ProxySignInSettings.TokenHeaderKey] = "Authorization",
        [ProxySignInSettings.IssuerKey] = TestProxySigningKeys.Issuer,
        [ProxySignInSettings.JwksUrlKey] = TestProxySigningKeys.JwksUrl,
    };

    private Dictionary<string, HttpMessageHandler> NamedHandlers() => new()
    {
        [ProxyKeySource.HttpClientName] = _keys,
    };

    private Action<IServiceCollection> ConfigureTestServices => services => services.AddSingleton<IProxyTokenVerifier>(_verifier);
}
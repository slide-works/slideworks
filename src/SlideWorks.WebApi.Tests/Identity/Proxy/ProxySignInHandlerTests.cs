using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Infrastructure.Identity.Proxy;
using SlideWorks.WebApi.Infrastructure.Setup;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Identity.Proxy;

[TestFixture]
public class ProxySignInHandlerTests : ApiTestFixture
{
    private const string ProxyEmailHeader = "X-Test-Proxy-Email";

    private const string ProxyNameHeader = "X-Test-Proxy-Name";

    protected override TestUser SignedInAs => TestUser.Anonymous;

    protected override Dictionary<string, string?> ExtraConfig => new()
    {
        [ProxySignInSettings.EmailHeaderKey] = ProxyEmailHeader,
        [ProxySignInSettings.NameHeaderKey] = ProxyNameHeader,
    };

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
        services.Replace(ServiceDescriptor.Singleton<IProxyIdentityReader, RecordingProxyIdentityReader>());

    [Test]
    public async Task SignIn_WhenProxyIdentityIsNew_ShouldIssueSession()
    {
        var email = NewEmail();
        using var client = ProxyClient(email, "Ada Lovelace");

        using var page = await client.GetAsync("/");
        using var me = await client.GetAsync("/api/me");

        page.Headers.GetValues("Set-Cookie").ShouldContain(c => c.StartsWith($"{AuthSetup.SESSION_COOKIE}=", StringComparison.Ordinal) && !c.StartsWith($"{AuthSetup.SESSION_COOKIE}=;", StringComparison.Ordinal));
        me.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await me.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("email").GetString().ShouldBe(email);
    }

    [Test]
    public async Task SignIn_WhenRejected_ShouldRedirectAndClearTheSession()
    {
        var email = $"rejected-{Guid.NewGuid():N}@example.test";
        const string name = "Rejected Person";
        await SeedRejectedAsync(email, name);
        var cookie = await SessionCookies.ForAsync(Factory, TestUser.Sam);
        using var client = ProxyClient(email, name);
        client.DefaultRequestHeaders.Add("Cookie", cookie);

        using var response = await client.GetAsync("/");

        response.StatusCode.ShouldBe(HttpStatusCode.Redirect);
        response.Headers.Location!.OriginalString.ShouldBe("/signin?error=not_approved");
        response.Headers.GetValues("Set-Cookie").ShouldContain(c => c.StartsWith($"{AuthSetup.SESSION_COOKIE}=;", StringComparison.Ordinal));
    }

    [Test]
    public async Task SignIn_WhenRejectedAndAlreadyOnSignIn_ShouldNotRedirectAgain()
    {
        var email = $"rejected-{Guid.NewGuid():N}@example.test";
        await SeedRejectedAsync(email, "Rejected Again");
        using var client = ProxyClient(email, "Rejected Again");

        using var response = await client.GetAsync("/signin?error=not_approved");

        ((int)response.StatusCode).ShouldNotBeInRange(300, 399);
        response.Headers.Location.ShouldBeNull();
    }

    [Test]
    public async Task SignIn_WhenCookieMatchesEmailAndName_ShouldNotAdoptAgain()
    {
        var email = NewEmail();
        using var client = ProxyClient(email, "Grace Hopper");

        using var first = await client.GetAsync("/");
        first.Headers.GetValues("Set-Cookie").ShouldContain(c => c.StartsWith($"{AuthSetup.SESSION_COOKIE}=", StringComparison.Ordinal));

        using var second = await client.GetAsync("/");

        second.Headers.Contains("Set-Cookie").ShouldBeFalse();
        (await CountUsersAsync(email)).ShouldBe(1);
        using var me = await client.GetAsync("/api/me");
        (await me.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("name").GetString().ShouldBe("Grace Hopper");
    }

    [Test]
    public async Task SignIn_WhenProxySendsAHandle_ShouldStoreTheNameAndNotAdoptAgain()
    {
        var email = NewEmail();
        using var client = ProxyClient(email, "grace.hopper");

        using var first = await client.GetAsync("/");
        using var second = await client.GetAsync("/");

        second.Headers.Contains("Set-Cookie").ShouldBeFalse();
        using var me = await client.GetAsync("/api/me");
        (await me.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("name").GetString().ShouldBe("Grace Hopper");
    }

    [Test]
    public async Task SignIn_WhenCookieIsForSomeoneElse_ShouldReplaceIt()
    {
        var firstEmail = NewEmail();
        var secondEmail = NewEmail();
        using var client = ProxyClient(firstEmail, "First");
        using var firstSignIn = await client.GetAsync("/");
        firstSignIn.StatusCode.ShouldNotBe(HttpStatusCode.Unauthorized);

        client.DefaultRequestHeaders.Remove(ProxyEmailHeader);
        client.DefaultRequestHeaders.Remove(ProxyNameHeader);
        client.DefaultRequestHeaders.Add(ProxyEmailHeader, secondEmail);
        client.DefaultRequestHeaders.Add(ProxyNameHeader, "Second");

        using var page = await client.GetAsync("/");
        using var me = await client.GetAsync("/api/me");

        page.Headers.GetValues("Set-Cookie").ShouldContain(c => c.StartsWith($"{AuthSetup.SESSION_COOKIE}=", StringComparison.Ordinal) && !c.StartsWith($"{AuthSetup.SESSION_COOKIE}=;", StringComparison.Ordinal));
        (await me.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("email").GetString().ShouldBe(secondEmail);
        (await CountUsersAsync(firstEmail)).ShouldBe(1);
        (await CountUsersAsync(secondEmail)).ShouldBe(1);
    }

    [Test]
    public async Task Paths_WhenRequestIsUnderApi_ShouldNotReadProxyIdentity()
    {
        using var client = ProxyClient(NewEmail());

        using var response = await client.GetAsync("/api/me");

        Factory.Services.GetRequiredService<IProxyIdentityReader>().ShouldBeOfType<RecordingProxyIdentityReader>().WasRead.ShouldBeFalse();
        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    // D28, C10: a language-prefixed anonymous guest read is an API read like the unprefixed one: the proxy identity is not
    // read, so it neither redirects to sign-in nor adopts an account nor sets a session cookie.
    [TestCase("/api/join/ABC123")]
    [TestCase("/th/api/join/ABC123")]
    [TestCase("/ZH-HANT/api/join/ABC123")]
    public async Task Paths_WhenGuestReadIsUnderApiWithOrWithoutLanguage_ShouldNotReadProxyIdentityOrSetCookie(string path)
    {
        var email = NewEmail();
        using var client = ProxyClient(email);

        using var response = await client.GetAsync(path);

        Factory.Services.GetRequiredService<IProxyIdentityReader>().ShouldBeOfType<RecordingProxyIdentityReader>().WasRead.ShouldBeFalse();
        ((int)response.StatusCode).ShouldNotBeInRange(300, 399);
        response.Headers.Contains("Set-Cookie").ShouldBeFalse();
        (await CountUsersAsync(email)).ShouldBe(0);
    }

    // C10: a guest page under a language prefix keeps the exclusions of its unprefixed twin; an unknown prefix is no language, so
    // the path is an ordinary page and the proxy identity is read.
    [TestCase("/j/482913", false)]
    [TestCase("/join", false)]
    [TestCase("/th/join", false)]
    [TestCase("/th/j/482913", false)]
    [TestCase("/zh-Hant/j/482913", false)]
    [TestCase("/ZH-HANT/d/abc/slug", false)]
    [TestCase("/xx/j/482913", true)]
    public async Task Paths_WhenGuestPageHasLanguagePrefix_ShouldSkipProxyIdentityOnlyForCatalogueLanguages(string path, bool read)
    {
        var email = NewEmail();
        using var client = ProxyClient(email);

        using var response = await client.GetAsync(path);

        Factory.Services.GetRequiredService<IProxyIdentityReader>().ShouldBeOfType<RecordingProxyIdentityReader>().WasRead.ShouldBe(read);
        if (!read)
        {
            response.Headers.Contains("Set-Cookie").ShouldBeFalse();
            (await CountUsersAsync(email)).ShouldBe(0);
        }
    }

    private HttpClient ProxyClient(string email, string? name = null)
    {
        // The reader is one instance for the fixture, so each test starts with a clean record of what it read.
        Factory.Services.GetRequiredService<IProxyIdentityReader>().ShouldBeOfType<RecordingProxyIdentityReader>().Reset();
        var client = Factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
        client.DefaultRequestHeaders.Add("Origin", PublicUrl);
        client.DefaultRequestHeaders.Add(ProxyEmailHeader, email);
        if (name != null)
        {
            client.DefaultRequestHeaders.Add(ProxyNameHeader, name);
        }

        return client;
    }

    private static string NewEmail() => $"proxy-{Guid.NewGuid():N}@example.test";

    private async Task SeedRejectedAsync(string email, string name)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.Users.Add(new User
        {
            Id = Guid.NewGuid(),
            Email = email,
            Name = name,
            GoogleSubject = TestUser.NewApproved().GoogleSubject,
            Access = UserAccess.Rejected,
            CreatedAt = scope.ServiceProvider.GetRequiredService<TimeProvider>().GetUtcNow(),
        });
        await db.SaveChangesAsync();
    }

    private async Task<int> CountUsersAsync(string email)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.Users.CountAsync(u => u.Email == email);
    }

    private sealed class RecordingProxyIdentityReader : IProxyIdentityReader
    {
        public bool WasRead { get; private set; }

        public void Reset() => WasRead = false;

        public Task<ProxyIdentity?> ReadAsync(HttpRequest request, CancellationToken cancellationToken)
        {
            if (ProxySignInPaths.IsSkipped(request.Path))
            {
                return Task.FromResult<ProxyIdentity?>(null);
            }

            WasRead = true;

            if (!request.Headers.TryGetValue(ProxyEmailHeader, out var emailValues) || emailValues.Count != 1)
            {
                return Task.FromResult<ProxyIdentity?>(null);
            }

            var email = emailValues[0]?.Trim().ToLowerInvariant();
            if (string.IsNullOrEmpty(email))
            {
                return Task.FromResult<ProxyIdentity?>(null);
            }

            string? name = null;
            if (request.Headers.TryGetValue(ProxyNameHeader, out var nameValues) && nameValues.Count == 1)
            {
                name = nameValues[0];
            }

            return Task.FromResult<ProxyIdentity?>(new ProxyIdentity(email, name));
        }
    }
}
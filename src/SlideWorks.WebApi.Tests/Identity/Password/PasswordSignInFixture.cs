using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Infrastructure.Identity.Password;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Identity.Password;

// An app with the review account on, through fake settings: a test address and password, never the real ones. Each test
// signs in through a browser of its own (an anonymous client with its own cookie jar). Every test-server request has the
// same caller key, so each test starts a fresh rate-limit window by stepping the clock past the last one.
public abstract class PasswordSignInFixture : ApiTestFixture
{
    protected const string EMAIL = "review@example.com";
    protected const string PASSWORD = "test-password";
    protected const string ROUTE = "/api/signin/password";

    protected CapturingLoggerProvider SignInLog { get; private set; } = null!;

    protected CapturingLoggerProvider SettingsLog { get; private set; } = null!;

    protected override TestUser SignedInAs => TestUser.Anonymous;

    protected override Dictionary<string, string?> ExtraConfig => new()
    {
        [TestAccountSettings.EMAIL_KEY] = EMAIL,
        [TestAccountSettings.PASSWORD_KEY] = PASSWORD,
    };

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        SignInLog = CapturingLoggerProvider.Replace<PasswordSignIn>(services);
        SettingsLog = CapturingLoggerProvider.Replace<TestAccountSettings>(services);
    };

    [SetUp]
    public void StartAFreshRateLimitWindow() => Clock.Advance(TimeSpan.FromMinutes(2));

    protected HttpClient Browser() => ClientFor(TestUser.Anonymous);

    protected static Task<HttpResponseMessage> SignInAsync(HttpClient browser, string? email, string? password, string? returnTo = "/decks")
        => browser.PostAsJsonAsync(ROUTE, new { email, password, returnTo });

    protected static async Task<JsonElement> BodyAsync(HttpResponseMessage response)
        => JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement.Clone();
}

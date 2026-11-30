using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Infrastructure.Identity.Password;
using SlideWorks.WebApi.Infrastructure.Setup;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.ScaleOut;

// Sign-in cookies across pods (D4): the session cookie is encrypted with the data-protection key ring, so on Postgres the
// ring is shared through the DataProtectionKeys table and a cookie one pod issues opens on every pod. On SQLite the ring
// stays in key files next to the database.
[TestFixture]
[CancelAfter(120000)]
public class SignInAcrossInstancesTests : ApiTestFixture
{
    private const string EMAIL = "review@example.com";
    private const string PASSWORD = "test-password";

    protected override Action<IServiceCollection>? ConfigureTestServices => services => services.AddSingleton<IDeckAccess, UnavailableDeckAccess>();

    // Two hosts with different data folders and the same database and Redis, as TwoInstances builds them, but started one
    // after the other: both creating the review account on a cold start at once is a race on the account, not on the key
    // ring. The cookie is the real one: password sign-in on A issues it, and it is replayed on B by hand, so nothing but the
    // key ring lets B read it.
    [Test]
    public async Task Me_WhenCookieIssuedByInstanceA_ShouldBeSignedInOnInstanceB()
    {
        var database = TestDb.Clone();
        var dbPathA = TestAppFactory.NewDatabasePath();
        var dbPathB = TestAppFactory.NewDatabasePath();
        try
        {
            var storage = TestDb.SharedSettings(database, redis: true);
            var settings = new Dictionary<string, string?>
            {
                [TestAccountSettings.EMAIL_KEY] = EMAIL,
                [TestAccountSettings.PASSWORD_KEY] = PASSWORD,
            };
            await using var instanceA = TestAppFactory.Create(dbPathA, Clock, settings, configureServices: ConfigureTestServices, storage: storage);
            using var onA = instanceA.CreateClient();
            onA.DefaultRequestHeaders.Add("Origin", TestAppFactory.PUBLIC_URL);
            using var signedIn = await onA.PostAsJsonAsync("/api/signin/password", new { email = EMAIL, password = PASSWORD, returnTo = "/decks" });
            signedIn.StatusCode.ShouldBe(HttpStatusCode.OK, await signedIn.Content.ReadAsStringAsync());
            var cookie = signedIn.Headers.GetValues("Set-Cookie")
                .Single(c => c.StartsWith(AuthSetup.SESSION_COOKIE + "=", StringComparison.Ordinal))
                .Split(';')[0];

            await using var instanceB = TestAppFactory.Create(dbPathB, Clock, settings, configureServices: ConfigureTestServices, storage: storage);
            using var onB = instanceB.CreateClient();
            onB.DefaultRequestHeaders.Add("Origin", TestAppFactory.PUBLIC_URL);
            using var withoutCookie = await onB.GetAsync("/api/me");
            withoutCookie.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);

            using var request = new HttpRequestMessage(HttpMethod.Get, "/api/me");
            request.Headers.Add("Cookie", cookie);
            using var me = await onB.SendAsync(request);

            me.StatusCode.ShouldBe(HttpStatusCode.OK, await me.Content.ReadAsStringAsync());
            JsonDocument.Parse(await me.Content.ReadAsStringAsync()).RootElement.GetProperty("email").GetString().ShouldBe(EMAIL);
            await using var scope = instanceB.Services.CreateAsyncScope();
            var keyRing = scope.ServiceProvider.GetRequiredService<PostgresAppDbContext>();
            (await keyRing.DataProtectionKeys.CountAsync()).ShouldBeGreaterThan(0, "the key ring is in the database");
        }
        finally
        {
            TestDb.Drop(database);
            TestAppFactory.DeleteDatabase(dbPathA);
            TestAppFactory.DeleteDatabase(dbPathB);
        }
    }

    // Outside Development a SQLite host keeps its key ring in files next to the database, as before, so a self-hoster is not
    // signed out. The host runs as Production, whatever tier the run is on.
    [Test]
    public async Task Keys_WhenSqliteMode_ShouldStayInTheKeysFolder()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            var settings = new Dictionary<string, string?>
            {
                [TestAccountSettings.EMAIL_KEY] = EMAIL,
                [TestAccountSettings.PASSWORD_KEY] = PASSWORD,
                ["RenderTokens:Key"] = "sign-in-keys-render-token-key-0123456789",
            };
            await using var factory = TestAppFactory.Create(dbPath, Clock, settings, storage: new Dictionary<string, string?>())
                .WithWebHostBuilder(builder => builder.UseEnvironment("Production"));
            using var client = factory.CreateClient();
            client.DefaultRequestHeaders.Add("Origin", TestAppFactory.PUBLIC_URL);

            using var signedIn = await client.PostAsJsonAsync("/api/signin/password", new { email = EMAIL, password = PASSWORD, returnTo = "/decks" });

            signedIn.StatusCode.ShouldBe(HttpStatusCode.OK, await signedIn.Content.ReadAsStringAsync());
            var keys = Directory.GetFiles(Path.Combine(Path.GetDirectoryName(dbPath)!, "slide-works-keys"), "key-*.xml");
            keys.ShouldNotBeEmpty();
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
            var keysFolder = Path.Combine(Path.GetDirectoryName(dbPath)!, "slide-works-keys");
            if (Directory.Exists(keysFolder))
            {
                Directory.Delete(keysFolder, recursive: true);
            }
        }
    }
}

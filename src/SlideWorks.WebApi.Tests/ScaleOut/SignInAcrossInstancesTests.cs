using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.AspNetCore.DataProtection.KeyManagement;
using Microsoft.AspNetCore.DataProtection.Repositories;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Options;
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

    // Two hosts with different data folders and content roots (so no key store and no default application name is shared) and
    // the same database and Redis, as TwoInstances builds them, started together
    // with the review account on (both pods create it on a cold start; the next test pins that race). The cookie is the real
    // one: password sign-in on A issues it, and it is replayed on B by hand, so nothing but the key ring lets B read it.
    [Test]
    public async Task Me_WhenCookieIssuedByInstanceA_ShouldBeSignedInOnInstanceB()
    {
        var settings = new Dictionary<string, string?>
        {
            [TestAccountSettings.EMAIL_KEY] = EMAIL,
            [TestAccountSettings.PASSWORD_KEY] = PASSWORD,
        };
        await using var pods = await TwoInstances.StartAsync(Clock, extraConfig: settings, configureServices: ConfigureTestServices, separateContentRoots: true);
        using var onA = pods.A.Factory.CreateClient();
        onA.DefaultRequestHeaders.Add("Origin", TestAppFactory.PUBLIC_URL);
        using var signedIn = await onA.PostAsJsonAsync("/api/signin/password", new { email = EMAIL, password = PASSWORD, returnTo = "/decks" });
        signedIn.StatusCode.ShouldBe(HttpStatusCode.OK, await signedIn.Content.ReadAsStringAsync());
        var cookie = signedIn.Headers.GetValues("Set-Cookie")
            .Single(c => c.StartsWith(AuthSetup.SESSION_COOKIE + "=", StringComparison.Ordinal))
            .Split(';')[0];

        using var onB = pods.B.Factory.CreateClient();
        onB.DefaultRequestHeaders.Add("Origin", TestAppFactory.PUBLIC_URL);
        using var withoutCookie = await onB.GetAsync("/api/me");
        withoutCookie.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);

        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/me");
        request.Headers.Add("Cookie", cookie);
        using var me = await onB.SendAsync(request);

        me.StatusCode.ShouldBe(HttpStatusCode.OK, await me.Content.ReadAsStringAsync());
        JsonDocument.Parse(await me.Content.ReadAsStringAsync()).RootElement.GetProperty("email").GetString().ShouldBe(EMAIL);
        await using var scope = pods.B.Services.CreateAsyncScope();
        var keyRing = scope.ServiceProvider.GetRequiredService<PostgresAppDbContext>();
        (await keyRing.DataProtectionKeys.CountAsync()).ShouldBeGreaterThan(0, "the key ring is in the database");
    }

    // What makes the round trip above prove the Postgres ring: each pod has its own data folder (so no key file is shared; a
    // file key store would put A's keys where B cannot read them), the ring repository is the database on both, and the
    // protector's application discriminator is the fixed name on both. Without a fixed discriminator the framework falls back to
    // the content root path, and two pods only share a cookie when they happen to run from the same folder; the pods of a real
    // deployment do not, so the fixed name is what lets a cookie open on another pod.
    [Test]
    public async Task Keys_WhenTwoPodsRun_ShouldUseTheDatabaseRingAndOneFixedApplicationName()
    {
        await using var pods = await TwoInstances.StartAsync(Clock, configureServices: ConfigureTestServices, separateContentRoots: true);

        var onA = KeyRingOf(pods.A);
        var onB = KeyRingOf(pods.B);

        pods.A.Services.GetRequiredService<IWebHostEnvironment>().ContentRootPath
            .ShouldNotBe(pods.B.Services.GetRequiredService<IWebHostEnvironment>().ContentRootPath, "each pod has its own content root");
        StoredFiles.DataPath(pods.A.Services).ShouldNotBe(StoredFiles.DataPath(pods.B.Services), "each pod has its own data folder");
        onA.Repository.ShouldBeOfType<EntityFrameworkCoreXmlRepository<PostgresAppDbContext>>();
        onB.Repository.ShouldBeOfType<EntityFrameworkCoreXmlRepository<PostgresAppDbContext>>();
        onA.Discriminator.ShouldBe(AuthSetup.DATA_PROTECTION_APPLICATION);
        onB.Discriminator.ShouldBe(AuthSetup.DATA_PROTECTION_APPLICATION);
    }

    private static (IXmlRepository? Repository, string? Discriminator) KeyRingOf(TwoInstances.Instance pod)
        => (pod.Services.GetRequiredService<IOptions<KeyManagementOptions>>().Value.XmlRepository,
            pod.Services.GetRequiredService<IOptions<DataProtectionOptions>>().Value.ApplicationDiscriminator);

    // Two pods start together with the review account on. Both look for the account and find nothing; the rendezvous holds
    // each at its insert until the other is there too, so both insert and one hits IX_Users_Email. The loser must treat that
    // as "already created" and start, leaving one person.
    [Test]
    public async Task ColdStart_WhenTwoPodsCreateTheReviewAccountAtOnce_ShouldStartBothWithOnePerson()
    {
        var rendezvous = new UserInsertRendezvous();
        var settings = new Dictionary<string, string?>
        {
            [TestAccountSettings.EMAIL_KEY] = EMAIL,
            [TestAccountSettings.PASSWORD_KEY] = PASSWORD,
        };

        await using var pods = await TwoInstances.StartAsync(
            Clock,
            extraConfig: settings,
            configureServices: services => services.ConfigureAppDbContext(options => options.AddInterceptors(rendezvous)));

        rendezvous.BothArrived.ShouldBeTrue("both pods read before either wrote");
        await using var scope = pods.A.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await db.Users.CountAsync(u => u.Email == EMAIL)).ShouldBe(1);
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

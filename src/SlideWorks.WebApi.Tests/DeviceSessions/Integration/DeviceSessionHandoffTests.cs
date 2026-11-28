using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.DeviceSessions;
using SlideWorks.WebApi.Features.DeviceSessions.Data;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.RateLimits;
using SlideWorks.WebApi.Tests.Realtime;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.DeviceSessions.Integration;

// Where S1's sign-in meets S2's bearer (K4, K5): every phone here is signed in the way the app does it, a code minted with
// the web cookie and exchanged anonymously with the PKCE verifier, and the secret that comes back is then used as the
// bearer. Nothing is seeded through IDeviceSessions, so a secret the exchange returns but the bearer scheme can't read, or
// a session id the list and revoke routes don't match to the bearer caller, fails here. Each test signs in its own person.
[TestFixture]
public class DeviceSessionHandoffTests : ApiTestFixture
{
    private const string DEVICES = "/api/auth/device-sessions";

    private int _nextAddress;

    protected override Action<IServiceCollection>? ConfigureTestServices => TestRemoteAddress.AddTo;

    [Test]
    public async Task Codes_WhenBearer_ShouldReturn403CookieRequired()
    {
        var person = TestUser.NewApproved();
        using var web = ClientFor(person);
        var phone = await SignInPhoneAsync(web, "Phone");
        using var bearer = BearerClient(phone.Secret);

        using var response = await bearer.PostAsJsonAsync($"{DEVICES}/codes", Code(Pkce.S256(Pkce.NewVerifier()), "Second phone"));

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await response.Content.ReadAsStringAsync()).ShouldBe("""{"error":"cookie_required","message":"Sign in on the web to approve a phone."}""");
    }

    [Test]
    public async Task List_WhenBearer_ShouldMarkCallerCurrent()
    {
        var person = TestUser.NewApproved();
        using var web = ClientFor(person);
        var first = await SignInPhoneAsync(web, "First phone");
        var second = await SignInPhoneAsync(web, "Second phone");
        using var bearer = BearerClient(first.Secret);

        var byBearer = await DevicesAsync(bearer);
        var byCookie = await DevicesAsync(web);

        byBearer.Select(d => (d.GetProperty("id").GetString(), d.GetProperty("current").GetBoolean()))
            .ShouldBe([(second.SessionId, false), (first.SessionId, true)], ignoreOrder: true);
        byCookie.ShouldAllBe(d => !d.GetProperty("current").GetBoolean());
        byCookie.Count.ShouldBe(2);
    }

    [Test]
    public async Task Revoke_WhenBearer_ShouldEndItAsAppSignOut()
    {
        var person = TestUser.NewApproved();
        using var web = ClientFor(person);
        var first = await SignInPhoneAsync(web, "First phone");
        var second = await SignInPhoneAsync(web, "Second phone");
        using var firstBearer = BearerClient(first.Secret);
        using var secondBearer = BearerClient(second.Secret);

        using var revoke = await firstBearer.DeleteAsync($"{DEVICES}/{second.SessionId}");
        using var secondMe = await secondBearer.GetAsync("/api/me");
        using var firstMe = await firstBearer.GetAsync("/api/me");

        revoke.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await StoredAsync(second.Secret)).EndReason.ShouldBe(DeviceSessionEndReason.AppSignOut);
        secondMe.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await secondMe.Content.ReadAsStringAsync()).ShouldBe("""{"error":"session_ended"}""");
        firstMe.StatusCode.ShouldBe(HttpStatusCode.OK, await firstMe.Content.ReadAsStringAsync());
        (await DevicesAsync(web)).Select(d => d.GetProperty("id").GetString()).ShouldBe([first.SessionId]);
    }

    [Test]
    public async Task Exchange_WhenSecretUsed_ShouldAuthenticateApiAndHub()
    {
        var person = TestUser.NewApproved();
        using var web = ClientFor(person);
        var deck = await SharingApi.CreateDeckAsync(web, "Phone deck");
        var phone = await SignInPhoneAsync(web, "Phone");
        using var bearer = BearerClient(phone.Secret);

        var me = await bearer.GetFromJsonAsync<JsonElement>("/api/me");
        await using var hub = await HubReceiver.StartAsync(Factory, new HubReceiverOptions { AccessToken = phone.Secret });
        await hub.Connection.InvokeAsync("JoinDeck", deck);
        await Factory.Services.GetRequiredService<IDeckEvents>().PublishAsync(new DeckChanged(deck));

        me.GetProperty("email").GetString().ShouldBe(person.Email);
        (await hub.NextAsync()).GetProperty("deckId").GetString().ShouldBe(deck);
    }

    private static object Code(string challenge, string deviceName) => new { challenge, state = "state-1234567890abcdef", deviceName };

    // The app's sign-in: the confirm page mints with the cookie, then the app exchanges the code with its verifier, with no
    // cookie and no Origin, from an address of its own.
    private async Task<(string SessionId, string Secret)> SignInPhoneAsync(HttpClient web, string deviceName)
    {
        var verifier = Pkce.NewVerifier();
        using var minted = await web.PostAsJsonAsync($"{DEVICES}/codes", Code(Pkce.S256(verifier), deviceName));
        minted.StatusCode.ShouldBe(HttpStatusCode.OK, await minted.Content.ReadAsStringAsync());
        var openAppUrl = new Uri((await minted.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("openAppUrl").GetString().ShouldNotBeNull());
        var code = System.Web.HttpUtility.ParseQueryString(openAppUrl.Query)["code"].ShouldNotBeNull();

        using var anonymous = Factory.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Post, $"{DEVICES}/exchange") { Content = JsonContent.Create(new { code, verifier }) };
        request.Headers.Add(TestRemoteAddress.HEADER, $"203.0.113.{Interlocked.Increment(ref _nextAddress)}");
        using var exchanged = await anonymous.SendAsync(request);
        exchanged.StatusCode.ShouldBe(HttpStatusCode.Created, await exchanged.Content.ReadAsStringAsync());
        var body = await exchanged.Content.ReadFromJsonAsync<JsonElement>();
        return (body.GetProperty("session").GetProperty("id").GetString().ShouldNotBeNull(), body.GetProperty("secret").GetString().ShouldNotBeNull());
    }

    private HttpClient BearerClient(string secret)
    {
        var client = Factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", secret);
        return client;
    }

    private static async Task<List<JsonElement>> DevicesAsync(HttpClient client)
        => (await client.GetFromJsonAsync<JsonElement>(DEVICES)).GetProperty("devices").EnumerateArray().ToList();

    private async Task<DeviceSession> StoredAsync(string secret)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return (await scope.ServiceProvider.GetRequiredService<IDeviceSessions>().FindBySecretAsync(secret)).ShouldNotBeNull();
    }
}

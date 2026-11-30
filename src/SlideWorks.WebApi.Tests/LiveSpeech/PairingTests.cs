using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Features.LiveSpeech.Pairing;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Tests.RateLimits;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.LiveSpeech;

// Signing a phone in with the laptop's QR (L6, D39): the code is one use, two minutes, stored hashed, and a refused pair
// signs nobody in. Each pair comes from its own remote address so the shared rate budget never leaks between tests.
[TestFixture]
public class PairingTests : ApiTestFixture
{
    private const string PAIRINGS = "/api/auth/device-sessions/pairings";
    private const string PAIR = "/api/auth/device-sessions/pair";
    private const string PAIR_EXPIRED = """{"error":"pair_expired","message":"This code has expired or was already used. Show a new one on your laptop."}""";

    private int _nextAddress;

    protected override Action<IServiceCollection>? ConfigureTestServices => TestRemoteAddress.AddTo;

    [Test]
    public async Task Mint_WhenApproved_ShouldReturnOriginUrlWithCodeInTheFragment()
    {
        var pairing = await MintAsync(Client);

        pairing.GetProperty("expiresInSeconds").GetInt32().ShouldBe(120);
        pairing.GetProperty("pairUrl").GetString().ShouldNotBeNull().ShouldMatch($"^{System.Text.RegularExpressions.Regex.Escape(PublicUrl)}/app/pair#code=[A-Za-z0-9_-]{{43}}$");
    }

    [Test]
    public async Task Mint_WhenStored_ShouldKeepOnlyTheHash()
    {
        var code = CodeOf(await MintAsync(Client));

        var hashes = await Rows(db => db.DevicePairingCodes.Select(c => c.CodeHash).ToListAsync());

        hashes.ShouldContain(SecretTokens.Hash(code));
        hashes.ShouldNotContain(code);
    }

    [Test]
    public async Task Mint_WhenPending_ShouldBeRefused()
    {
        using var pending = ClientFor(TestUser.NewPending());

        using var response = await pending.PostAsJsonAsync(PAIRINGS, new { });

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task Pair_WhenCodeValid_ShouldCreateDeviceSessionForThePersonWhoShowedIt()
    {
        var code = CodeOf(await MintAsync(Client));
        var before = await SessionCount();

        using var response = await PairAsync(code, "  Sam's Pixel  ");

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        response.Headers.CacheControl.ShouldNotBeNull().NoStore.ShouldBeTrue();
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        body.GetProperty("secret").GetString().ShouldNotBeNull().ShouldMatch("^swd_[A-Za-z0-9_-]{43}$");
        body.GetProperty("session").GetProperty("deviceName").GetString().ShouldBe("Sam's Pixel");
        body.GetProperty("me").GetProperty("email").GetString().ShouldBe(TestUser.Sam.Email);
        (await SessionCount()).ShouldBe(before + 1);
    }

    // Postgres refuses a NUL in a text column (22021): the name is cleaned before it is checked, so the pair succeeds and the
    // code is not burned by a 500.
    [Test]
    public async Task Pair_WhenDeviceNameHasNul_ShouldStoreTheNameWithoutIt()
    {
        var code = CodeOf(await MintAsync(Client));

        using var response = await PairAsync(code, "Pixel\0 9");

        response.StatusCode.ShouldBe(HttpStatusCode.Created, await response.Content.ReadAsStringAsync());
        (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("session").GetProperty("deviceName").GetString().ShouldBe("Pixel 9");
    }

    [Test]
    public async Task Pair_WhenUsedTwice_ShouldRefusePairExpired()
    {
        var code = CodeOf(await MintAsync(Client));
        var before = await SessionCount();
        using var first = await PairAsync(code);

        using var second = await PairAsync(code);

        first.StatusCode.ShouldBe(HttpStatusCode.Created);
        second.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await second.Content.ReadAsStringAsync()).ShouldBe(PAIR_EXPIRED);
        (await SessionCount()).ShouldBe(before + 1);
    }

    [Test]
    public async Task Pair_WhenOlderThanTwoMinutes_ShouldRefusePairExpiredAndSpendTheCode()
    {
        var code = CodeOf(await MintAsync(Client));
        var before = await SessionCount();
        Clock.Advance(TimeSpan.FromMinutes(2) + TimeSpan.FromSeconds(1));

        using var late = await PairAsync(code);

        late.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await late.Content.ReadAsStringAsync()).ShouldBe(PAIR_EXPIRED);
        var hash = SecretTokens.Hash(code);
        (await Rows(db => db.DevicePairingCodes.Where(c => c.CodeHash == hash).Select(c => c.UsedAt).SingleAsync())).ShouldNotBeNull();
        (await SessionCount()).ShouldBe(before);
    }

    [Test]
    public async Task Pair_WhenExactlyTwoMinutesOld_ShouldStillPair()
    {
        var code = CodeOf(await MintAsync(Client));
        Clock.Advance(TimeSpan.FromMinutes(2));

        using var response = await PairAsync(code);

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
    }

    [Test]
    public async Task Pair_WhenCodeUnknownOrMissing_ShouldRefusePairExpired()
    {
        var before = await SessionCount();
        using var unknown = await PairAsync("not-a-code");
        using var missing = await PairRawAsync(new { deviceName = "Phone" });

        unknown.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await unknown.Content.ReadAsStringAsync()).ShouldBe(PAIR_EXPIRED);
        missing.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await missing.Content.ReadAsStringAsync()).ShouldBe(PAIR_EXPIRED);
        (await SessionCount()).ShouldBe(before);
    }

    [Test]
    public async Task Pair_WhenDeviceNameInvalid_ShouldRefuseInvalidRequest()
    {
        var code = CodeOf(await MintAsync(Client));
        var before = await SessionCount();

        using var response = await PairAsync(code, new string('x', 81));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadAsStringAsync()).ShouldBe("""{"error":"invalid_request","message":"deviceName must be 1 to 80 characters."}""");
        (await SessionCount()).ShouldBe(before);
    }

    [Test]
    public async Task Pair_WhenTooManyAttempts_ShouldReturn429()
    {
        const string caller = "203.0.113.201";
        for (var i = 0; i < PairingLimiter.PER_MINUTE; i++)
        {
            using var attempt = await PairAsync("unknown-code", "Phone", caller);
            attempt.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        }

        using var over = await PairAsync("unknown-code", "Phone", caller);

        over.StatusCode.ShouldBe(HttpStatusCode.TooManyRequests);
        // The fake clock does not move, so the caller's window has its whole minute left.
        over.Headers.RetryAfter?.Delta.ShouldBe(TimeSpan.FromMinutes(1));
        (await over.Content.ReadAsStringAsync()).ShouldBe("""{"error":"too_many_attempts","message":"Too many tries. Wait a minute, then scan again."}""");
    }

    [Test]
    public async Task Pair_WhenApprovalRevokedAfterMint_ShouldRefusePairExpiredAndSpendTheCode()
    {
        var person = TestUser.NewApproved();
        using var personClient = ClientFor(person);
        var code = CodeOf(await MintAsync(personClient));
        await Rows(db => db.Users.Where(u => u.Email == person.Email).ExecuteUpdateAsync(set => set.SetProperty(u => u.Access, UserAccess.Rejected)));
        var before = await SessionCount();

        using var response = await PairAsync(code);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadAsStringAsync()).ShouldBe(PAIR_EXPIRED);
        var hash = SecretTokens.Hash(code);
        (await Rows(db => db.DevicePairingCodes.Where(c => c.CodeHash == hash).Select(c => c.UsedAt).SingleAsync())).ShouldNotBeNull();
        (await SessionCount()).ShouldBe(before);
    }

    private static async Task<JsonElement> MintAsync(HttpClient client)
    {
        using var response = await client.PostAsJsonAsync(PAIRINGS, new { });
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private static string CodeOf(JsonElement pairing)
    {
        var url = pairing.GetProperty("pairUrl").GetString()!;
        return url[(url.IndexOf("#code=", StringComparison.Ordinal) + "#code=".Length)..];
    }

    private Task<HttpResponseMessage> PairAsync(string code, string deviceName = "Phone", string? remote = null)
        => PairRawAsync(new { code, deviceName }, remote);

    private async Task<HttpResponseMessage> PairRawAsync(object body, string? remote = null)
    {
        using var anonymous = Factory.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Post, PAIR) { Content = JsonContent.Create(body) };
        request.Headers.Add(TestRemoteAddress.HEADER, remote ?? $"198.51.100.{Interlocked.Increment(ref _nextAddress)}");
        return await anonymous.SendAsync(request);
    }

    private Task<int> SessionCount() => Rows(db => db.DeviceSessions.CountAsync());

    private async Task<T> Rows<T>(Func<AppDbContext, Task<T>> read)
    {
        using var scope = Factory.Services.CreateScope();
        return await read(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }
}

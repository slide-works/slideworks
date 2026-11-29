using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.AcceptanceTests.Pages;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.AcceptanceTests.Journeys;

// SW-884 L6 end to end: the presenter opens the phone dialog and clicks Show code; the test stands in for the app, reads the
// QR's URL from the DOM and exchanges its code exactly as the app does (anonymous, no cookie). The page, the minting call,
// the exchange, the bearer scheme and the device store are all real.
public class PairingJourneyTests : AcceptanceTest
{
    private const string DEVICE_NAME = "Journey Pixel";

    [Test]
    public async Task Presenter_WhenPairingCodeUsed_ShouldCreatePhoneSession()
    {
        var owner = TestUser.NewApproved();
        var dialog = await ShowCodeForAsync(owner);
        var pairUrl = await dialog.ShowCodeAsync();

        pairUrl.ShouldNotContain("deck");
        using var exchanged = await PairAsync(CodeOf(pairUrl));

        exchanged.StatusCode.ShouldBe(HttpStatusCode.Created, await exchanged.Content.ReadAsStringAsync());
        var body = await exchanged.Content.ReadFromJsonAsync<JsonElement>();
        body.GetProperty("me").GetProperty("email").GetString().ShouldBe(owner.Email);
        body.GetProperty("session").GetProperty("deviceName").GetString().ShouldBe(DEVICE_NAME);
        using var asPhone = await AsPhoneAsync(body.GetProperty("secret").GetString().ShouldNotBeNull());
        asPhone.StatusCode.ShouldBe(HttpStatusCode.OK, await asPhone.Content.ReadAsStringAsync());
    }

    [Test]
    public async Task Presenter_WhenPairingCodeReused_ShouldBeRefused()
    {
        var dialog = await ShowCodeForAsync(TestUser.NewApproved());
        var code = CodeOf(await dialog.ShowCodeAsync());
        using var first = await PairAsync(code);
        first.StatusCode.ShouldBe(HttpStatusCode.Created, await first.Content.ReadAsStringAsync());

        using var second = await PairAsync(code);

        second.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        var body = await second.Content.ReadFromJsonAsync<JsonElement>();
        body.GetProperty("error").GetString().ShouldBe("pair_expired");
        body.GetProperty("message").GetString().ShouldBe("This code has expired or was already used. Show a new one on your laptop.");
    }

    // A one-slide deck made the way an agent makes one, its presenter window open as the owner, and the phone dialog open
    // with no code shown yet.
    private async Task<PhoneDialog> ShowCodeForAsync(TestUser owner)
    {
        string id;
        await using (var agent = await AgentSeed.ConnectAsync(owner))
        {
            id = (await AgentSeed.CallAsync(agent, "create_deck", new() { ["title"] = $"Pairing {Guid.NewGuid():N}" })).GetProperty("deck").GetString()!;
        }
        await AgentSeed.AddQuotesAsync(owner, id, "Point 1: sign in once, present from anywhere.");
        await SignIn.AsAsync(Page, owner);
        var presenter = new PresenterPage(Page);
        await presenter.GotoAsync(id);
        await presenter.IsLoadedAsync();
        await presenter.IsLiveAsync();
        await presenter.PhoneTool.ClickAsync();
        var dialog = new PhoneDialog(Page);
        await dialog.IsOpenAsync();
        await Expect(dialog.Qr).ToHaveCountAsync(0);
        return dialog;
    }

    // The whole QR text must be exactly {origin}/app/pair#code=<code>: no deck, no other parameter, nothing after the code.
    private static string CodeOf(string pairUrl)
    {
        var prefix = $"{AcceptanceApp.BaseUrl.TrimEnd('/')}/app/pair#code=";
        pairUrl.ShouldStartWith(prefix);
        var code = pairUrl[prefix.Length..];
        code.ShouldMatch("^[A-Za-z0-9_-]+$");
        return code;
    }

    // As the app pairs: anonymous, with no cookie and no Origin.
    private static async Task<HttpResponseMessage> PairAsync(string code)
    {
        using var http = new HttpClient { BaseAddress = new Uri(AcceptanceApp.BaseUrl) };
        return await http.PostAsJsonAsync("/api/auth/device-sessions/pair", new { code, deviceName = DEVICE_NAME });
    }

    private static async Task<HttpResponseMessage> AsPhoneAsync(string secret)
    {
        using var http = new HttpClient { BaseAddress = new Uri(AcceptanceApp.BaseUrl) };
        http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", secret);
        return await http.GetAsync("/api/me");
    }
}

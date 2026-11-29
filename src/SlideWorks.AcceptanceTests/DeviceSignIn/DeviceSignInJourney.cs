using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using SlideWorks.AcceptanceTests.Pages;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.AcceptanceTests.DeviceSignIn;

// The phone sign-in handoff end to end (K4, K5, K6), with the test standing in for the app: it makes the PKCE verifier and
// state, opens the confirm page the app would open in the system browser, and exchanges the code the page minted exactly
// as the app does (anonymous, no cookie). Then the web's Signed-in devices panel signs that phone out, and the phone's
// bearer is refused. The page, the API client, the controllers, the bearer scheme and the device store are all real.
public class DeviceSignInJourney : AcceptanceTest
{
    private const string STATE = "journey-state-0123456789";

    [Test]
    public async Task DeviceSignIn_WhenPersonConfirms_ShouldShowOpenTheAppWithACode()
    {
        var person = TestUser.NewApproved();
        var confirm = new DeviceSignInPage(Page);
        var verifier = Pkce.NewVerifier();
        await SignIn.AsAsync(Page, person);

        await confirm.GotoAsync(Pkce.S256(verifier), STATE, "Journey Pixel");
        await Expect(confirm.Heading).ToContainTextAsync("Journey Pixel");
        await Expect(confirm.Email).ToContainTextAsync(person.Email);
        await confirm.ContinueAsync();

        await Expect(confirm.OpenAppLink).ToHaveAttributeAsync("href", OpenAppUrl());
        using var exchanged = await ExchangeAsync(await CodeAsync(confirm), verifier);
        exchanged.StatusCode.ShouldBe(HttpStatusCode.Created, await exchanged.Content.ReadAsStringAsync());
        var body = await exchanged.Content.ReadFromJsonAsync<JsonElement>();
        body.GetProperty("me").GetProperty("email").GetString().ShouldBe(person.Email);
        body.GetProperty("session").GetProperty("deviceName").GetString().ShouldBe("Journey Pixel");
    }

    [Test]
    public async Task DeviceSignIn_WhenPersonCancels_ShouldRedirectWithCancelled()
    {
        var confirm = new DeviceSignInPage(Page);
        await SignIn.AsAsync(Page, TestUser.NewApproved());

        await confirm.GotoAsync(Pkce.S256(Pkce.NewVerifier()), STATE, "Journey Pixel");

        // Chromium hands a slideworks: link to the OS and stays on the page, so the redirect is read from the link itself.
        await Expect(confirm.CancelLink).ToHaveAttributeAsync("href", CancelUrl());
        await Expect(confirm.OpenAppLink).ToHaveCountAsync(0);
    }

    [Test]
    public async Task SignedInDevices_WhenPersonRevokesAPhone_ShouldRemoveItAndEndItsSession()
    {
        var person = TestUser.NewApproved();
        var confirm = new DeviceSignInPage(Page);
        var profile = new ProfilePage(Page);
        var verifier = Pkce.NewVerifier();
        await SignIn.AsAsync(Page, person);
        await confirm.GotoAsync(Pkce.S256(verifier), STATE, "Revoked Pixel");
        await confirm.ContinueAsync();
        await Expect(confirm.OpenAppLink).ToHaveAttributeAsync("href", OpenAppUrl());
        using var exchanged = await ExchangeAsync(await CodeAsync(confirm), verifier);
        exchanged.StatusCode.ShouldBe(HttpStatusCode.Created, await exchanged.Content.ReadAsStringAsync());
        var secret = (await exchanged.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("secret").GetString().ShouldNotBeNull();
        using (var before = await AsPhoneAsync(secret))
        {
            before.StatusCode.ShouldBe(HttpStatusCode.OK, await before.Content.ReadAsStringAsync());
        }

        await Page.GotoAsync(ProfilePage.PATH);
        await Expect(profile.DeviceRows).ToHaveCountAsync(1);
        await Expect(ProfilePage.DeviceName(profile.DeviceRows)).ToHaveTextAsync("Revoked Pixel");
        await ProfilePage.SignOutDevice(profile.DeviceRows).ClickAsync();
        await profile.ConfirmSignOutDevice.ClickAsync();

        await Expect(profile.DeviceRows).ToHaveCountAsync(0);
        await Expect(profile.DevicesEmpty).ToBeVisibleAsync();
        using var after = await AsPhoneAsync(secret);
        after.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        (await after.Content.ReadAsStringAsync()).ShouldBe("""{"error":"session_ended"}""");
    }

    private static async Task<string> CodeAsync(DeviceSignInPage confirm)
    {
        var href = (await confirm.OpenAppLink.GetAttributeAsync("href")).ShouldNotBeNull();
        return System.Web.HttpUtility.ParseQueryString(new Uri(href).Query)["code"].ShouldNotBeNull();
    }

    // As the app exchanges: anonymous, with no cookie and no Origin.
    private static async Task<HttpResponseMessage> ExchangeAsync(string code, string verifier)
    {
        using var http = new HttpClient { BaseAddress = new Uri(AcceptanceApp.BaseUrl) };
        return await http.PostAsJsonAsync("/api/auth/device-sessions/exchange", new { code, verifier });
    }

    private static async Task<HttpResponseMessage> AsPhoneAsync(string secret)
    {
        using var http = new HttpClient { BaseAddress = new Uri(AcceptanceApp.BaseUrl) };
        http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", secret);
        return await http.GetAsync("/api/me");
    }

    private static Regex OpenAppUrl() => new(
        $"^slideworks://signed-in\\?code=[A-Za-z0-9_-]{{43}}&state={STATE}&iss={Regex.Escape(Uri.EscapeDataString(Origin()))}$");

    private static Regex CancelUrl() => new(
        $"^slideworks://signed-in\\?error=cancelled&state={STATE}&iss={Regex.Escape(Uri.EscapeDataString(Origin()))}$");

    private static string Origin() => new Uri(AcceptanceApp.BaseUrl).GetLeftPart(UriPartial.Authority);
}

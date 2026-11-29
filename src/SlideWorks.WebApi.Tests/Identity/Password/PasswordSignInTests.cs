using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.WebApi.Infrastructure.Identity.Password;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Identity.Password;

// Password sign-in for the review account (SW-1147): the startup creates the person, the right email and password get
// the same session cookie Google sign-in gives, and every wrong answer gets the same 401.
[TestFixture]
public class PasswordSignInTests : PasswordSignInFixture
{
    [Test]
    public async Task Startup_WhenBothSettingsSet_ShouldCreateApprovedNonAdminPerson()
    {
        using var ada = ClientFor(TestUser.Ada);

        var users = await ada.GetFromJsonAsync<JsonElement>("/api/admin/users");

        var review = users.GetProperty("users").EnumerateArray().Single(u => u.GetProperty("email").GetString() == EMAIL);
        review.GetProperty("access").GetString().ShouldBe("approved");
        review.GetProperty("isAdmin").GetBoolean().ShouldBeFalse();
        review.GetProperty("name").GetString().ShouldBe(TestAccountStartup.DISPLAY_NAME);
    }

    [Test]
    public async Task Options_WhenBothSettingsSet_ShouldOfferPassword()
    {
        var options = JsonDocument.Parse(await Client.GetStringAsync("/api/signin/options")).RootElement;

        options.GetProperty("password").GetBoolean().ShouldBeTrue();
    }

    [Test]
    public async Task SignIn_WhenEmailAndPasswordMatch_ShouldStartSessionAndSayWhereToGo()
    {
        using var browser = Browser();
        const string returnTo = "/app/sign-in?challenge=abc&state=xyz&device=Phone";

        using var response = await SignInAsync(browser, EMAIL, PASSWORD, returnTo);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await BodyAsync(response)).GetProperty("returnTo").GetString().ShouldBe(returnTo);
        response.Headers.CacheControl!.NoStore.ShouldBeTrue();
        response.Headers.GetValues("Set-Cookie").ShouldContain(c => c.StartsWith("sw-session=", StringComparison.Ordinal));
        using var me = await browser.GetAsync("/api/me");
        me.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = await BodyAsync(me);
        body.GetProperty("email").GetString().ShouldBe(EMAIL);
    }

    [Test]
    public async Task SignIn_WhenEmailHasOtherCaseAndSpaces_ShouldStartSession()
    {
        using var browser = Browser();

        using var response = await SignInAsync(browser, "  Review@Example.COM ", PASSWORD);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        using var me = await browser.GetAsync("/api/me");
        me.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [TestCase("https://evil.example/")]
    [TestCase("//evil.example")]
    [TestCase(null)]
    public async Task SignIn_WhenReturnToIsNotALocalPath_ShouldSendHome(string? returnTo)
    {
        using var browser = Browser();

        using var response = await SignInAsync(browser, EMAIL, PASSWORD, returnTo);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await BodyAsync(response)).GetProperty("returnTo").GetString().ShouldBe("/");
    }

    [TestCase("someone@example.com", PASSWORD)]
    [TestCase("sam@team.example", PASSWORD)]
    [TestCase(EMAIL, "wrong-password")]
    [TestCase(EMAIL, "TEST-PASSWORD")]
    [TestCase(EMAIL, "test-password ")]
    [TestCase(EMAIL, "")]
    [TestCase(EMAIL, null)]
    [TestCase(null, PASSWORD)]
    public async Task SignIn_WhenEmailOrPasswordWrong_ShouldRefuseWithTheSame401(string? email, string? password)
    {
        using var browser = Browser();

        using var response = await SignInAsync(browser, email, password);

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        var body = await BodyAsync(response);
        body.GetProperty("error").GetString().ShouldBe(PasswordSignIn.REFUSED_CODE);
        body.GetProperty("message").GetString().ShouldBe(PasswordSignIn.REFUSED_MESSAGE);
        response.Headers.Contains("Set-Cookie").ShouldBeFalse();
        using var me = await browser.GetAsync("/api/me");
        me.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task SignIn_WhenOverTheRateLimit_ShouldReturn429EvenForTheRightPassword()
    {
        using var browser = Browser();
        for (var i = 0; i < PasswordSignInLimiter.PER_MINUTE; i++)
        {
            using var wrong = await SignInAsync(browser, EMAIL, "wrong-password");
            wrong.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        }

        using var response = await SignInAsync(browser, EMAIL, PASSWORD);

        response.StatusCode.ShouldBe(HttpStatusCode.TooManyRequests);
        (await BodyAsync(response)).GetProperty("error").GetString().ShouldBe("too_many_attempts");
        response.Headers.RetryAfter.ShouldNotBeNull();
        using var me = await browser.GetAsync("/api/me");
        me.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task SignIn_WhenFromAnotherSite_ShouldBeRefusedByTheWriteGuard()
    {
        using var browser = Browser();
        using var request = new HttpRequestMessage(HttpMethod.Post, ROUTE) { Content = JsonContent.Create(new { email = EMAIL, password = PASSWORD }) };
        request.Headers.Remove("Origin");
        request.Headers.Add("Origin", "https://evil.example");
        browser.DefaultRequestHeaders.Remove("Origin");

        using var response = await browser.SendAsync(request);

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task SignIn_WhenRefusedOrAccepted_ShouldNeverLogTheEmailOrPassword()
    {
        using var browser = Browser();
        using var wrong = await SignInAsync(browser, EMAIL, "wrong-password");
        using var right = await SignInAsync(browser, EMAIL, PASSWORD);

        right.StatusCode.ShouldBe(HttpStatusCode.OK);
        var lines = SignInLog.Lines.Concat(SettingsLog.Lines).ToList();
        lines.ShouldNotContain(line => line.Contains(EMAIL, StringComparison.OrdinalIgnoreCase));
        lines.ShouldNotContain(line => line.Contains(PASSWORD, StringComparison.Ordinal));
        lines.ShouldNotContain(line => line.Contains("wrong-password", StringComparison.Ordinal));
    }
}

using System.Net;
using System.Text.Json;
using SlideWorks.WebApi.Infrastructure.Identity.Password;

namespace SlideWorks.WebApi.Tests.Identity.Password;

// Without both SLIDEWORKS_TEST_USER_EMAIL and _PASSWORD, password sign-in is off: the sign-in page isn't offered it,
// every attempt gets the same 401 as a wrong password, and a lone setting is named in a warning, never its value.
[TestFixture(null, null)]
[TestFixture(EMAIL, null)]
[TestFixture(null, PASSWORD)]
public class PasswordSignInOffTests(string? email, string? password) : PasswordSignInFixture
{
    protected override Dictionary<string, string?> ExtraConfig => new()
    {
        [TestAccountSettings.EMAIL_KEY] = email,
        [TestAccountSettings.PASSWORD_KEY] = password,
    };

    [Test]
    public async Task Options_WhenNotBothSet_ShouldNotOfferPassword()
    {
        var options = JsonDocument.Parse(await Client.GetStringAsync("/api/signin/options")).RootElement;

        options.GetProperty("password").GetBoolean().ShouldBeFalse();
    }

    [Test]
    public async Task SignIn_WhenNotBothSet_ShouldRefuseWithTheSame401()
    {
        using var browser = Browser();

        using var response = await SignInAsync(browser, EMAIL, PASSWORD);

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        var body = await BodyAsync(response);
        body.GetProperty("error").GetString().ShouldBe(PasswordSignIn.REFUSED_CODE);
        body.GetProperty("message").GetString().ShouldBe(PasswordSignIn.REFUSED_MESSAGE);
        using var me = await browser.GetAsync("/api/me");
        me.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task Settings_WhenOnlyOneSet_ShouldWarnNamingTheMissingOneButNoValue()
    {
        using var options = await Client.GetAsync("/api/signin/options");

        options.StatusCode.ShouldBe(HttpStatusCode.OK);
        var lines = SettingsLog.Lines;
        if (email == null && password == null)
        {
            lines.ShouldBeEmpty();
            return;
        }
        var missing = email == null ? TestAccountSettings.EMAIL_KEY : TestAccountSettings.PASSWORD_KEY;
        lines.ShouldContain(line => line.Contains(missing, StringComparison.Ordinal) && line.Contains("Password sign-in is off", StringComparison.Ordinal));
        lines.ShouldNotContain(line => line.Contains(EMAIL, StringComparison.OrdinalIgnoreCase) || line.Contains(PASSWORD, StringComparison.Ordinal));
    }
}

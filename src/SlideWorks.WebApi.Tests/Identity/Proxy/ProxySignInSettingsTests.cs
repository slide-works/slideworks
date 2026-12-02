using System.Text.RegularExpressions;
using Microsoft.Extensions.Configuration;
using SlideWorks.WebApi.Infrastructure.Identity.Google;
using SlideWorks.WebApi.Infrastructure.Identity.Proxy;

namespace SlideWorks.WebApi.Tests.Identity.Proxy;

[TestFixture]
public class ProxySignInSettingsTests
{
    [Test]
    public void Parse_WhenTokenAndEmailHeadersAreBothSet_ShouldThrowNamingBoth()
    {
        var configuration = Config(new()
        {
            [ProxySignInSettings.TokenHeaderKey] = "Authorization",
            [ProxySignInSettings.EmailHeaderKey] = "Remote-Email",
        });

        var exception = Should.Throw<InvalidOperationException>(() => ProxySignInSettings.Parse(configuration));

        exception.Message.ShouldContain(ProxySignInSettings.TokenHeaderKey);
        exception.Message.ShouldContain(ProxySignInSettings.EmailHeaderKey);
    }

    [Test]
    public void Parse_WhenTokenHeaderHasNoIssuer_ShouldThrowNamingTheIssuer()
    {
        var configuration = Config(new() { [ProxySignInSettings.TokenHeaderKey] = "Authorization" });

        var exception = Should.Throw<InvalidOperationException>(() => ProxySignInSettings.Parse(configuration));

        exception.Message.ShouldContain(ProxySignInSettings.IssuerKey);
    }

    [Test]
    public void Parse_WhenIssuerIsNotAbsoluteHttpsOrLoopback_ShouldThrowNamingTheIssuer()
    {
        var configuration = Config(new()
        {
            [ProxySignInSettings.TokenHeaderKey] = "Authorization",
            [ProxySignInSettings.IssuerKey] = "ftp://files.example",
        });

        var exception = Should.Throw<InvalidOperationException>(() => ProxySignInSettings.Parse(configuration));

        exception.Message.ShouldContain(ProxySignInSettings.IssuerKey);
        exception.Message.ShouldNotContain("ftp://");
    }

    [Test]
    public void Parse_WhenSignOutUrlHasUserInfo_ShouldThrowNamingTheSignOutUrl()
    {
        var configuration = Config(new()
        {
            [ProxySignInSettings.EmailHeaderKey] = "Remote-Email",
            [ProxySignInSettings.SignOutUrlKey] = "https://user:pass@localhost/signout",
        });

        var exception = Should.Throw<InvalidOperationException>(() => ProxySignInSettings.Parse(configuration));

        exception.Message.ShouldContain(ProxySignInSettings.SignOutUrlKey);
        exception.Message.ShouldNotContain("user:pass");
    }

    [Test]
    public void Parse_WhenProxyHeaderAndGoogleClientAreSet_ShouldThrowNamingTheProxySetting()
    {
        var configuration = Config(new()
        {
            [ProxySignInSettings.EmailHeaderKey] = "Remote-Email",
            [GoogleSignInSettings.CLIENT_ID_KEY] = "client-id",
        });

        var exception = Should.Throw<InvalidOperationException>(() => ProxySignInSettings.Parse(configuration));

        exception.Message.ShouldContain(ProxySignInSettings.EmailHeaderKey);
        exception.Message.ShouldNotContain("client-id");
    }

    [Test]
    public void Parse_WhenNoIdentitySetting_ShouldBeOff()
    {
        var configuration = Config(new() { [ProxySignInSettings.SignOutUrlKey] = "/signout" });

        var settings = ProxySignInSettings.Parse(configuration);

        settings.Mode.ShouldBe(ProxySignInMode.Off);
        settings.IsConfigured.ShouldBeFalse();
    }

    [Test]
    public void Guard_WhenProxyCodeContainsAForeignHost_ShouldFail()
    {
        var proxyDir = Path.GetFullPath(Path.Combine(
            TestContext.CurrentContext.TestDirectory,
            "..", "..", "..", "..",
            "SlideWorks.WebApi",
            "Infrastructure", "Identity", "Proxy"));
        var foreignUrl = new Regex(
            @"https?://(?!(?:127\.0\.0\.1|localhost|\[::1\])(?:[:/]|$))[^""'\s]+",
            RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
        var violations = new List<string>();
        foreach (var file in Directory.GetFiles(proxyDir, "*.cs"))
        {
            foreach (Match match in foreignUrl.Matches(File.ReadAllText(file)))
            {
                violations.Add($"{Path.GetFileName(file)}: {match.Value}");
            }
        }

        violations.ShouldBeEmpty();
    }

    private static IConfiguration Config(Dictionary<string, string?> values)
        => new ConfigurationBuilder().AddInMemoryCollection(values).Build();
}
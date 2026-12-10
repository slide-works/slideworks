using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Tests;

[TestFixture]
public class PublicUrlsTests : ApiTestFixture
{
    [Test]
    public void Deck_ShouldBuildHashLink()
    {
        var urls = Factory.Services.GetRequiredService<IPublicUrls>();

        urls.Deck("Ab3dEf6hIj9k", "ship-smaller", 3, 1).ShouldBe("http://localhost/d/Ab3dEf6hIj9k/ship-smaller#3.1");
        urls.Deck("Ab3dEf6hIj9k", "ship-smaller", 3).ShouldBe("http://localhost/d/Ab3dEf6hIj9k/ship-smaller#3");
        urls.Deck("Ab3dEf6hIj9k", "ship-smaller").ShouldBe("http://localhost/d/Ab3dEf6hIj9k/ship-smaller");
        urls.Mcp.ShouldBe("http://localhost/mcp");
        urls.AdvertisedMcp.ShouldBe("http://localhost/mcp");
    }

    [Test]
    public void Deck_WhenStepWithoutSlide_ShouldThrow()
    {
        var urls = Factory.Services.GetRequiredService<IPublicUrls>();

        Should.Throw<ArgumentException>(() => urls.Deck("Ab3dEf6hIj9k", "ship-smaller", step: 1));
    }

    [Test]
    public void Base_WhenPublicUrlConfigured_ShouldIgnoreAForgedHost()
    {
        var urls = Factory.Services.GetRequiredService<IPublicUrls>();
        var accessor = Factory.Services.GetRequiredService<IHttpContextAccessor>();
        accessor.HttpContext = RequestTo("attacker.example");
        try
        {
            urls.Base.ShouldBe("http://localhost");
            urls.Mcp.ShouldBe("http://localhost/mcp");
            urls.AdvertisedMcp.ShouldBe("http://localhost/mcp");
        }
        finally
        {
            accessor.HttpContext = null;
        }
    }

    [Test]
    public void Startup_WhenProductionWithoutPublicUrl_ShouldFail()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            using var factory = HostWithoutPublicUrl(dbPath, "Production");

            var error = Should.Throw<Exception>(() => factory.Services);

            AllMessages(error).ShouldContain("SLIDEWORKS_PUBLIC_URL is required outside Development");
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    [Test]
    public void Base_WhenDevelopmentWithoutPublicUrl_ShouldTrustOnlyALocalHost()
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            using var factory = HostWithoutPublicUrl(dbPath, "Development");
            var urls = factory.Services.GetRequiredService<IPublicUrls>();
            var accessor = factory.Services.GetRequiredService<IHttpContextAccessor>();

            accessor.HttpContext = RequestTo("127.0.0.1:5510");
            urls.Base.ShouldBe("http://127.0.0.1:5510");

            accessor.HttpContext = RequestTo("attacker.example");
            Should.Throw<InvalidOperationException>(() => urls.Base).Message.ShouldContain("SLIDEWORKS_PUBLIC_URL");
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    [TestCase("https://mcp-gateway.example/slide-works/mcp")]
    [TestCase("  https://mcp-gateway.example/slide-works/mcp/  ")]
    [TestCase("https://mcp.example:8443/mcp")]
    public void AdvertisedMcp_WhenMcpUrlSet_ShouldCopyThatAddressAndLeaveTheResource(string value)
    {
        var (mcp, advertised) = Resolve(value);

        mcp.ShouldBe("http://localhost/mcp");
        advertised.ShouldBe(value.Trim().TrimEnd('/'));
    }

    [TestCase("")]
    [TestCase("   ")]
    public void AdvertisedMcp_WhenMcpUrlBlank_ShouldStayTheResource(string value)
    {
        var (mcp, advertised) = Resolve(value);

        advertised.ShouldBe(mcp);
    }

    [TestCase("https://mcp.example/mcp?x=1")]
    [TestCase("https://mcp.example/mcp#frag")]
    [TestCase("ftp://mcp.example/mcp")]
    [TestCase("mcp.example/mcp")]
    [TestCase("https://u:p@mcp.example/mcp")]
    public void Startup_WhenMcpUrlIsNotAnAddress_ShouldRefuse(string value)
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            using var factory = TestAppFactory.Create(dbPath, new(), new() { [PublicUrls.MCP_URL_KEY] = value });

            var error = Should.Throw<Exception>(() => factory.Services);

            AllMessages(error).ShouldContain(PublicUrls.MCP_URL_KEY);
            AllMessages(error).ShouldNotContain("u:p");
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    private static (string Mcp, string AdvertisedMcp) Resolve(string mcpUrl)
    {
        var dbPath = TestAppFactory.NewDatabasePath();
        try
        {
            using var factory = TestAppFactory.Create(dbPath, new(), new() { [PublicUrls.MCP_URL_KEY] = mcpUrl });
            var urls = factory.Services.GetRequiredService<IPublicUrls>();
            return (urls.Mcp, urls.AdvertisedMcp);
        }
        finally
        {
            TestAppFactory.DeleteDatabase(dbPath);
        }
    }

    private static Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactory<ApiMarker> HostWithoutPublicUrl(string dbPath, string environment) =>
        TestAppFactory.Create(dbPath, new FakeTimeProvider(), new() { ["SLIDEWORKS_PUBLIC_URL"] = "" })
            .WithWebHostBuilder(builder => builder.UseEnvironment(environment));

    private static DefaultHttpContext RequestTo(string host)
    {
        var context = new DefaultHttpContext();
        context.Request.Scheme = "http";
        context.Request.Host = new HostString(host);
        return context;
    }

    private static string AllMessages(Exception error)
    {
        var messages = new List<string>();
        for (Exception? current = error; current != null; current = current.InnerException)
        {
            messages.Add(current.Message);
        }
        return string.Join(" | ", messages);
    }
}

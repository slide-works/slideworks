using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Mcp;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Identity.Proxy;

// /mcp with SLIDEWORKS_MCP_GATEWAY_EMAIL_HEADER set: that header is the person, whatever bearer comes with it. With no
// header a bearer token still signs its own user in.
[TestFixture]
public class McpGatewayTests : ApiTestFixture
{
    private const string Header = "x-caller-email";
    private const string RESOURCE_METADATA = "Bearer resource_metadata=\"http://localhost/.well-known/oauth-protected-resource\"";

    protected override Dictionary<string, string?> ExtraConfig => new()
    {
        [McpGatewaySettings.EmailHeaderKey] = Header,
    };

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        services.AddSingleton<IStartupFilter, McpGatewayTestRawTargetStartupFilter>();
        services.AddMcpServer().WithTools<McpProbeTools>();
    };

    [Test]
    public async Task Mcp_WhenGatewayHeaderIsOneEmail_ShouldActAsThatPersonAndIgnoreBearer()
    {
        using (var scope = Factory.Services.CreateScope())
        {
            await TestPeople.SignInAsync(scope.ServiceProvider, TestUser.Sam);
        }
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Alex);
        var result = await CallToolAsync(
            agent.Tokens.AccessToken,
            "probe_whoami",
            "{}",
            request => request.Headers.TryAddWithoutValidation(Header, TestUser.Sam.Email).ShouldBeTrue());

        var structured = result.GetProperty("structuredContent");
        structured.GetProperty("email").GetString().ShouldBe(TestUser.Sam.Email);
        structured.GetProperty("name").GetString().ShouldBe(TestUser.Sam.Name);
        structured.GetProperty("kind").GetString().ShouldBe("agent");
    }

    [Test]
    public async Task Mcp_WhenHeaderMissing_ShouldKeepTheAgentBearer()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Mira);
        var result = await CallToolAsync(agent.Tokens.AccessToken, "probe_whoami", "{}");

        result.GetProperty("structuredContent").GetProperty("email").GetString().ShouldBe(TestUser.Mira.Email);
    }

    [Test]
    public async Task Mcp_WhenPersonIsRejected_ShouldRefuseAndLeaveAccess()
    {
        const string email = "gateway.rejected@approved.test";
        const string name = "Rejected Gateway";
        using (var scope = Factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Users.Add(new User
            {
                Id = Guid.NewGuid(),
                Email = email,
                Name = name,
                GoogleSubject = TestUser.NewApproved().GoogleSubject,
                Access = UserAccess.Rejected,
                CreatedAt = scope.ServiceProvider.GetRequiredService<TimeProvider>().GetUtcNow(),
            });
            await db.SaveChangesAsync();
        }

        using var response = await PostInitializeAsync("/mcp", request =>
            request.Headers.TryAddWithoutValidation(Header, email).ShouldBeTrue());

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        response.Headers.WwwAuthenticate.ToString().ShouldBe(RESOURCE_METADATA);
        using (var scope = Factory.Services.CreateScope())
        {
            (await scope.ServiceProvider.GetRequiredService<AppDbContext>().Users.SingleAsync(u => u.Email == email)).Access
                .ShouldBe(UserAccess.Rejected);
        }
    }

    [Test]
    public async Task Mcp_WhenPersonIsPending_ShouldRefuseAndLeavePending()
    {
        var person = TestUser.NewPending();
        using (var scope = Factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Users.Add(new User
            {
                Id = Guid.NewGuid(),
                Email = person.Email,
                Name = person.Name,
                GoogleSubject = person.GoogleSubject,
                Access = UserAccess.Pending,
                CreatedAt = scope.ServiceProvider.GetRequiredService<TimeProvider>().GetUtcNow(),
            });
            await db.SaveChangesAsync();
        }

        using var response = await PostInitializeAsync("/mcp", request =>
            request.Headers.TryAddWithoutValidation(Header, person.Email).ShouldBeTrue());

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        response.Headers.WwwAuthenticate.ToString().ShouldBe(RESOURCE_METADATA);
        using (var scope = Factory.Services.CreateScope())
        {
            (await scope.ServiceProvider.GetRequiredService<AppDbContext>().Users.SingleAsync(u => u.Email == person.Email)).Access
                .ShouldBe(UserAccess.Pending);
        }
    }

    [Test]
    public async Task Gateway_WhenRawTargetIncludesQuery_ShouldTrustTheGatewayHeader()
    {
        using (var scope = Factory.Services.CreateScope())
        {
            await TestPeople.SignInAsync(scope.ServiceProvider, TestUser.Sam);
        }
        using var response = await PostInitializeAsync(
            "/mcp",
            request => request.Headers.TryAddWithoutValidation(Header, TestUser.Sam.Email).ShouldBeTrue(),
            rawTarget: "/mcp?x=1");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Gateway_WhenRawTargetIsAbsoluteForm_ShouldIgnoreTheHeader()
    {
        using var response = await PostInitializeAsync(
            "/mcp",
            request => request.Headers.TryAddWithoutValidation(Header, TestUser.Sam.Email).ShouldBeTrue(),
            rawTarget: "http://localhost/mcp");

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        response.Headers.WwwAuthenticate.ToString().ShouldBe(RESOURCE_METADATA);
    }

    [Test]
    public async Task Gateway_WhenRawTargetIsEmpty_ShouldIgnoreTheHeader()
    {
        using var response = await PostInitializeAsync(
            "/mcp",
            request =>
            {
                request.Headers.TryAddWithoutValidation(Header, TestUser.Sam.Email).ShouldBeTrue();
                request.Headers.TryAddWithoutValidation(McpGatewayTestRawTargetStartupFilter.ForceEmptyRawTargetHeader, "1")
                    .ShouldBeTrue();
            },
            sendRawTargetHeader: false);

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        response.Headers.WwwAuthenticate.ToString().ShouldBe(RESOURCE_METADATA);
    }

    [TestCase("/MCP")]
    [TestCase("/Mcp")]
    [TestCase("/mcp/")]
    [TestCase("/%6Dcp")]
    public async Task Gateway_WhenPathIsNotExactlyMcp_ShouldIgnoreTheHeader(string path)
    {
        using var response = await PostInitializeAsync(path, request =>
            request.Headers.TryAddWithoutValidation(Header, TestUser.Sam.Email).ShouldBeTrue());

        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
        response.Headers.WwwAuthenticate.ToString().ShouldBe(RESOURCE_METADATA);
    }

    [Test]
    public async Task Mcp_WhenHeaderIsRepeated_ShouldFallThroughToTheBearer()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var result = await CallToolAsync(
            agent.Tokens.AccessToken,
            "probe_whoami",
            "{}",
            request => request.Headers.TryAddWithoutValidation(Header, [TestUser.Alex.Email, TestUser.Mira.Email]).ShouldBeTrue());

        result.GetProperty("structuredContent").GetProperty("email").GetString().ShouldBe(TestUser.Sam.Email);
    }

    private async Task<JsonElement> CallToolAsync(
        string accessToken,
        string tool,
        string argumentsJson,
        Action<HttpRequestMessage>? configure = null)
    {
        using var http = Factory.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Post, "/mcp")
        {
            Content = new StringContent(
                $$$"""{"jsonrpc":"2.0","id":7,"method":"tools/call","params":{"name":"{{{tool}}}","arguments":{{{argumentsJson}}}}}""",
                Encoding.UTF8,
                "application/json"),
        };
        request.Headers.TryAddWithoutValidation(McpGatewayTestRawTargetStartupFilter.RawTargetHeader, "/mcp").ShouldBeTrue();
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
        request.Headers.Accept.ParseAdd("application/json");
        request.Headers.Accept.ParseAdd("text/event-stream");
        configure?.Invoke(request);

        using var response = await http.SendAsync(request);
        var body = await response.Content.ReadAsStringAsync();
        response.StatusCode.ShouldBe(HttpStatusCode.OK, body);
        var message = response.Content.Headers.ContentType?.MediaType == "text/event-stream"
            ? body.Split('\n').Select(line => line.TrimEnd('\r')).Last(line => line.StartsWith("data:", StringComparison.Ordinal))["data:".Length..]
            : body;
        using var document = JsonDocument.Parse(message);
        var root = document.RootElement;
        root.GetProperty("id").GetInt32().ShouldBe(7);
        root.TryGetProperty("result", out var result).ShouldBeTrue(root.GetRawText());
        return result.Clone();
    }

    private async Task<HttpResponseMessage> PostInitializeAsync(
        string path = "/mcp",
        Action<HttpRequestMessage>? configure = null,
        string? rawTarget = null,
        bool sendRawTargetHeader = true)
    {
        using var http = Factory.CreateClient();
        using var request = new HttpRequestMessage(HttpMethod.Post, path)
        {
            Content = new StringContent(
                """{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"test","version":"1"}}}""",
                Encoding.UTF8,
                "application/json"),
        };
        if (sendRawTargetHeader)
        {
            request.Headers.TryAddWithoutValidation(
                McpGatewayTestRawTargetStartupFilter.RawTargetHeader,
                rawTarget ?? path).ShouldBeTrue();
        }
        request.Headers.Accept.ParseAdd("application/json");
        request.Headers.Accept.ParseAdd("text/event-stream");
        configure?.Invoke(request);
        return await http.SendAsync(request);
    }
}
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.TeamDirectory.Listener;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.TeamDirectory;

// What the listener makes of what a handler does, with a handler of the test's own behind the production pipeline.
[TestFixture]
public class ListenerPipelineTests : ApiTestFixture
{
    [Test]
    public async Task Request_WhenTheHandlerFails_ShouldAnswer500WithoutDetailAndLogItOnce()
    {
        var log = new CollectedLogger<ListenerPipelineTests>();

        var (status, body) = await RunAsync(log, _ => throw new InvalidOperationException("sam@example.com is secret"));

        status.ShouldBe(500);
        body.GetProperty("status").GetString().ShouldBe("500");
        body.GetRawText().ShouldNotContain("secret");
        var line = log.Messages.Items.ShouldHaveSingleItem();
        line.ShouldContain("InvalidOperationException");
        line.ShouldNotContain("secret");
    }

    [Test]
    public async Task Request_WhenTheHandlerRefuses_ShouldAnswerItsScimError()
    {
        var log = new CollectedLogger<ListenerPipelineTests>();

        var (status, body) = await RunAsync(log, _ => throw new ScimException(409, "Already there.", "uniqueness"));

        status.ShouldBe(409);
        body.GetProperty("status").GetString().ShouldBe("409");
        body.GetProperty("scimType").GetString().ShouldBe("uniqueness");
        body.GetProperty("detail").GetString().ShouldBe("Already there.");
        log.Messages.Items.ShouldBeEmpty();
    }

    [Test]
    public async Task Request_WhenItReachesAHandler_ShouldResolveFromAScopeOfTheApp()
    {
        var log = new CollectedLogger<ListenerPipelineTests>();

        var (status, body) = await RunAsync(log, context => ScimJson.WriteAsync(context.Response,
            new { Found = context.RequestServices.GetRequiredService<WebApi.Data.AppDbContext>() != null }));

        status.ShouldBe(200);
        body.GetProperty("found").GetBoolean().ShouldBeTrue();
    }

    private async Task<(int Status, JsonElement Body)> RunAsync(CollectedLogger<ListenerPipelineTests> log, RequestDelegate handler)
    {
        var builder = new ApplicationBuilder(Factory.Services);
        ListenerPipeline.Use(builder, Factory.Services.GetRequiredService<IServiceScopeFactory>(), log);
        builder.Run(handler);
        var context = new DefaultHttpContext();
        context.Request.Host = new HostString("127.0.0.1", 1);
        context.Request.Method = HttpMethods.Get;
        using var response = new MemoryStream();
        context.Response.Body = response;

        await builder.Build()(context);

        using var document = JsonDocument.Parse(response.ToArray());
        return (context.Response.StatusCode, document.RootElement.Clone());
    }
}

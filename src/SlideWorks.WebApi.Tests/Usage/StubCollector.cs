using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Usage;

// Stands in for ShipLean: keeps every batch of feature counts it is sent, and answers 204 as the real collector does.
public sealed class StubCollector : IAsyncDisposable
{
    private readonly WebApplication _app;

    // Listening as soon as it is made: a fixture's ExtraConfig needs the address before the app under test starts.
    public StubCollector()
    {
        var builder = WebApplication.CreateSlimBuilder();
        builder.Logging.ClearProviders();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        _app = builder.Build();
        _app.MapPost("/v1/findings", async (HttpRequest request) =>
        {
            using var batch = await JsonDocument.ParseAsync(request.Body);
            Batches.Add(batch.RootElement.Clone());
            return Microsoft.AspNetCore.Http.Results.NoContent();
        });
        _app.Start();
    }

    public CollectedItems<JsonElement> Batches { get; } = new();

    public string Url => _app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.Single() + "/v1/findings";

    public ValueTask DisposeAsync() => _app.DisposeAsync();
}

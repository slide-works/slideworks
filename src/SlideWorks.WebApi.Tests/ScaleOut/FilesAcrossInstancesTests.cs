using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Features.Images;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Images;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.ScaleOut;

// Uploaded files as two pods serve them: one Postgres blob store, a data folder of its own for each pod. A file put on
// instance A is read on instance B because both read the blob database, not either pod's folder. Always on Postgres and
// Redis (TwoInstances), whatever tier the run is on.
[TestFixture]
[CancelAfter(120000)]
public class FilesAcrossInstancesTests
{
    private const string MANIFEST = """{"name":"Northwind"}""";

    private readonly FakeTimeProvider _clock = new(DateTimeOffset.FromUnixTimeSeconds(1_800_000_000));

    [Test]
    public async Task Image_WhenUploadedOnInstanceA_ShouldServeOnInstanceB()
    {
        await using var pods = await TwoInstances.StartAsync(_clock);
        await using var agent = await McpTestClient.ConnectAsAsync(pods.A.Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        var bytes = ImageSeed.SamplePng();

        var image = await ImageSeed.UploadAsync(agent, pods.A.Factory, deck, bytes);

        pods.B.Services.GetRequiredService<IBlobStore>().ShouldBeOfType<PostgresBlobStore>();
        using var onB = pods.B.ClientFor(TestUser.Sam);
        using var served = await onB.GetAsync($"/api/images/{image}");
        served.StatusCode.ShouldBe(HttpStatusCode.OK);
        served.Content.Headers.ContentType!.MediaType.ShouldBe("image/png");
        (await served.Content.ReadAsByteArrayAsync()).ShouldBe(bytes);
        Directory.Exists(Path.Combine(StoredFiles.DataPath(pods.B.Services), "images", deck)).ShouldBeFalse("the file is not on B's disk");
    }

    [Test]
    public async Task TemplateAsset_WhenUploadedOnInstanceA_ShouldServeOnInstanceB()
    {
        await using var pods = await TwoInstances.StartAsync(_clock);
        var template = await TemplateRowSeed.DraftAsync(pods.A.Factory, TestUser.Sam, MANIFEST);
        var font = FontFixtures.Normal();
        using var onA = pods.A.ClientFor(TestUser.Sam);
        using var start = await onA.PostAsJsonAsync($"/api/templates/{template}/assets", new { kind = "font", fileName = "Inter Regular.woff2", rightsConfirmed = false });
        start.StatusCode.ShouldBe(HttpStatusCode.Created, await start.Content.ReadAsStringAsync());
        var uploadUrl = (await start.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("uploadUrl").GetString()!;

        using var http = pods.A.Factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
        using var content = new ByteArrayContent(font);
        using var put = await http.PutAsync(uploadUrl, content);
        var stored = await put.Content.ReadFromJsonAsync<JsonElement>();
        put.StatusCode.ShouldBe(HttpStatusCode.OK, stored.ToString());

        using var onB = pods.B.ClientFor(TestUser.Sam);
        using var served = await onB.GetAsync($"/api/templates/{template}/assets/{stored.GetProperty("assetId").GetString()}");
        served.StatusCode.ShouldBe(HttpStatusCode.OK);
        served.Content.Headers.ContentType!.MediaType.ShouldBe("font/woff2");
        (await served.Content.ReadAsByteArrayAsync()).ShouldBe(font);
        Directory.Exists(Path.Combine(StoredFiles.DataPath(pods.B.Services), "templates", template)).ShouldBeFalse("the file is not on B's disk");
    }

    // A sweep on A judges rows by the database: an image B finished is complete, so A's sweep leaves its row and its blob.
    [Test]
    public async Task ImageSweeper_WhenInstanceBCompletedAnImage_ShouldLeaveItOnInstanceA()
    {
        await using var pods = await TwoInstances.StartAsync(_clock);
        await using var agent = await McpTestClient.ConnectAsAsync(pods.B.Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        var bytes = ImageSeed.SamplePng();
        var image = await ImageSeed.UploadAsync(agent, pods.B.Factory, deck, bytes);
        var abandoned = (await ImageSeed.StartAsync(agent, deck)).GetProperty("image").GetString().ShouldNotBeNull();

        _clock.Advance(TimeSpan.FromHours(2));
        await pods.A.Services.GetServices<IHostedService>().OfType<ImageSweeper>().Single().SweepAsync(CancellationToken.None);

        using var onA = pods.A.ClientFor(TestUser.Sam);
        (await onA.GetByteArrayAsync($"/api/images/{image}")).ShouldBe(bytes);
        using var gone = await onA.GetAsync($"/api/images/{abandoned}");
        gone.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }
}

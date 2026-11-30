using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Data;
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
    public async Task ProfilePhoto_WhenUploadedOnInstanceA_ShouldServeOnInstanceB()
    {
        await using var pods = await TwoInstances.StartAsync(_clock);
        var person = TestUser.Sam;
        var bytes = ImageSeed.SamplePng();
        using var onA = pods.A.ClientFor(person);
        using var body = new ByteArrayContent(bytes);
        body.Headers.ContentType = MediaTypeHeaderValue.Parse("image/png");

        using var posted = await onA.PostAsync("/api/me/photo", body);

        posted.StatusCode.ShouldBe(HttpStatusCode.OK, await posted.Content.ReadAsStringAsync());
        var pictureUrl = (await posted.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("identity").GetProperty("avatar").GetProperty("pictureUrl").GetString().ShouldNotBeNull();
        using var onB = pods.B.ClientFor(person);
        using var served = await onB.GetAsync(pictureUrl);
        served.StatusCode.ShouldBe(HttpStatusCode.OK);
        served.Content.Headers.ContentType!.MediaType.ShouldBe("image/png");
        (await served.Content.ReadAsByteArrayAsync()).ShouldBe(bytes);
        Directory.Exists(Path.Combine(StoredFiles.DataPath(pods.B.Services), "avatars")).ShouldBeFalse("the file is not on B's disk");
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

    // Two pods take the same bytes for one template at the same moment. Both ask whether the blob is there before either puts
    // it (the rendezvous holds them), so without a per-template save lock both place it and the loser's insert deletes the
    // winner's blob. With the lock the second answers the first's asset: one row, the blob still there.
    [Test]
    [NeedsRedis]
    public async Task TemplateAsset_WhenBothInstancesUploadTheSameBytesAtOnce_ShouldKeepTheBlobAndOneRow()
    {
        var meeting = new RendezvousBlobStore.Rendezvous(2, TimeSpan.FromSeconds(2));
        await using var pods = await TwoInstances.StartAsync(_clock, configureServices: services =>
        {
            var real = services.Last(d => d.ServiceType == typeof(IBlobStore));
            services.Remove(real);
            services.AddSingleton<IBlobStore>(provider => new RendezvousBlobStore(
                (IBlobStore)(real.ImplementationFactory?.Invoke(provider) ?? throw new InvalidOperationException("The blob store is registered by a factory.")),
                meeting,
                "templates/"));
        });
        var template = await TemplateRowSeed.DraftAsync(pods.A.Factory, TestUser.Sam, MANIFEST);
        var font = FontFixtures.Normal();
        var urlA = await StartUploadAsync(pods.A, template, "from-a.woff2");
        var urlB = await StartUploadAsync(pods.B, template, "from-b.woff2");

        var both = await Task.WhenAll(PutAsync(pods.A, urlA, font), PutAsync(pods.B, urlB, font));

        both[0].Status.ShouldBe(HttpStatusCode.OK, both[0].Body);
        both[1].Status.ShouldBe(HttpStatusCode.OK, both[1].Body);
        meeting.Arrivals.ShouldBeGreaterThanOrEqualTo(2);
        var assetId = Convert.ToHexStringLower(System.Security.Cryptography.SHA256.HashData(font))[..32];
        using var onB = pods.B.ClientFor(TestUser.Sam);
        (await onB.GetByteArrayAsync($"/api/templates/{template}/assets/{assetId}")).ShouldBe(font);
        (await StoredFiles.TemplateBlobExistsAsync(pods.A.Services, template, font)).ShouldBeTrue("the winner's blob must survive the loser");
        await using var scope = pods.A.Services.CreateAsyncScope();
        (await scope.ServiceProvider.GetRequiredService<AppDbContext>().TemplateAssets.CountAsync(a => a.TemplateId == template)).ShouldBe(1);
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

    private static async Task<string> StartUploadAsync(TwoInstances.Instance pod, string template, string fileName)
    {
        using var client = pod.ClientFor(TestUser.Sam);
        using var start = await client.PostAsJsonAsync($"/api/templates/{template}/assets", new { kind = "font", fileName, rightsConfirmed = false });
        start.StatusCode.ShouldBe(HttpStatusCode.Created, await start.Content.ReadAsStringAsync());
        return (await start.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("uploadUrl").GetString()!;
    }

    private static async Task<(HttpStatusCode Status, string Body)> PutAsync(TwoInstances.Instance pod, string uploadUrl, byte[] bytes)
    {
        using var http = pod.Factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
        using var content = new ByteArrayContent(bytes);
        using var put = await http.PutAsync(uploadUrl, content);
        return (put.StatusCode, await put.Content.ReadAsStringAsync());
    }
}

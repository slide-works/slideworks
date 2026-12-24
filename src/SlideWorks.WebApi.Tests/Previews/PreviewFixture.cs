using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Hosting;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Features.Previews;
using SlideWorks.WebApi.Features.Previews.Sweep;
using SlideWorks.WebApi.Infrastructure.Rendering;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.PreviewStorage;

// What the preview tests share: the seams a tool calls, each in a scope of its own as a request would have.
public abstract class PreviewFixture : PreviewsOnFixture
{
    protected static readonly string PLAIN = Slide("Release 4.2 shipped");
    protected static readonly string OTHER = Slide("What is next");

    protected PreviewBlobStore.Log Blobs { get; } = new();

    // These tests move the clock past expiry to see what a call does with an expired preview, so the sweeper's timer,
    // which would delete it first, is stopped. PreviewSweeperTests covers the sweep.
    [OneTimeSetUp]
    public Task StopTheSweeperAsync()
        => Factory.Services.GetServices<IHostedService>().OfType<PreviewSweeper>().Single().StopAsync(default);

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices!(services);
        services.Decorate<IBlobStore>((_, inner) => new PreviewBlobStore(inner, Blobs));
    };

    protected static string Slide(string headline)
        => JsonSerializer.Serialize(new { layout = "statement", slots = new { statement = headline } });

    protected static string Pictured(string image)
        => JsonSerializer.Serialize(new { layout = "image", slots = new { headline = "Chart", figure = new { image, alt = "A chart" } } });

    protected static PreviewSlides Sent(params string[] slides) => new(
        "Release numbers",
        "talk",
        0,
        "Talk",
        "[" + string.Join(",", slides) + "]",
        [.. slides.Select((_, index) => new SentSlide(index + 1, "statement", $"Slide {index + 1}", null, null))]);

    protected static RenderedSlide Drawn() => new(FakeRenderEngine.PNG.ToArray(), []);

    protected async Task<PreviewActor> ActorAsync(TestUser user)
    {
        using var client = ClientFor(user);
        using var response = await client.GetAsync("/api/decks");
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PostgresAppDbContext>();
        return new PreviewActor(await db.Users.Where(u => u.Email == user.Email).Select(u => u.Id).SingleAsync());
    }

    protected async Task<T> InScopeAsync<TService, T>(Func<TService, Task<T>> call) where TService : notnull
    {
        using var scope = Factory.Services.CreateScope();
        return await call(scope.ServiceProvider.GetRequiredService<TService>());
    }

    protected Task<T> PreviewsAsync<T>(Func<IPreviews, Task<T>> call) => InScopeAsync(call);

    protected async Task<PreviewRef> OpenAsync(string key, TestUser? user = null)
    {
        var actor = await ActorAsync(user ?? TestUser.Sam);
        return await PreviewsAsync(previews => previews.OpenAsync(actor, key, key == "pictures" ? null : "Release numbers", default));
    }

    protected Task<PreviewRun> StartAsync(string id, params string[] slides)
        => PreviewsAsync(previews => previews.StartAsync(id, Sent(slides), default));

    // Draws every slide the run asks for and ends it.
    protected async Task DrawAsync(PreviewRun run)
    {
        foreach (var number in run.ToDraw)
        {
            (await PreviewsAsync(previews => previews.SlideDrawnAsync(run, number, Drawn(), default))).ShouldBeTrue();
        }
        await PreviewsAsync(previews => previews.EndAsync(run, true, default));
    }

    protected async Task<JsonElement> ViewAsync(string id)
        => JsonSerializer.Deserialize<JsonElement>(await Client.GetStringAsync($"/api/previews/{id}"));

    // The blob keys the preview's rows name: its pictures and its files.
    protected async Task<List<string>> KeysAsync(string id)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<PostgresAppDbContext>();
        var keys = await db.PreviewSlides.Where(s => s.PreviewId == id && s.PictureKey != null).OrderBy(s => s.Number)
            .Select(s => s.PictureKey!).ToListAsync();
        keys.AddRange(await db.PreviewFiles.Where(f => f.PreviewId == id).OrderBy(f => f.Name).Select(f => f.BlobKey).ToListAsync());
        return keys;
    }

    protected Task<bool> StoredAsync(string key) => Factory.Services.GetRequiredService<IBlobStore>().ExistsAsync(key, default);

    // Every blob ever put for the preview.
    protected List<string> PutsFor(string id) => [.. Blobs.Puts.Where(key => key.StartsWith($"previews/{id}/", StringComparison.Ordinal))];

    // Those of them the store still has.
    protected async Task<List<string>> StoredForAsync(string id)
    {
        var stored = new List<string>();
        foreach (var key in PutsFor(id))
        {
            if (await StoredAsync(key))
            {
                stored.Add(key);
            }
        }
        return stored;
    }

    // As curl --data-binary sends it, with no cookie and no Origin.
    protected async Task<(HttpStatusCode Status, string Error)> PutAsync(string uploadUrl, string name, byte[] bytes)
    {
        using var agent = Factory.CreateClient();
        using var body = new ByteArrayContent(bytes);
        body.Headers.ContentType = new MediaTypeHeaderValue("application/x-www-form-urlencoded");
        using var response = await agent.PutAsync($"{uploadUrl}/{name}", body);
        var text = await response.Content.ReadAsStringAsync();
        return (response.StatusCode, text.Length == 0 ? "" : JsonSerializer.Deserialize<JsonElement>(text).GetProperty("error").GetString()!);
    }
}

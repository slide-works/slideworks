using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.LiveSpeech;

// The manifest of L4 over the real SpeechModels table: seeded once from the seed file, active models only.
[TestFixture]
public class SpeechModelsTests : ApiTestFixture
{
    // Order: the table starts empty only until the first read of this fixture's database.
    [Test, Order(1)]
    public async Task GetManifest_WhenTableEmpty_ShouldSeedAndListActiveOnly()
    {
        using (var before = Factory.Services.CreateScope())
        {
            (await before.ServiceProvider.GetRequiredService<AppDbContext>().SpeechModels.CountAsync()).ShouldBe(0);
        }

        var manifest = await Client.GetFromJsonAsync<JsonElement>("/api/speech/models");

        var models = manifest.GetProperty("models").EnumerateArray().ToList();
        models.Where(m => m.GetProperty("purpose").GetString() == "vad").ShouldHaveSingleItem().GetProperty("languages").GetArrayLength().ShouldBe(0);
        models.Where(m => m.GetProperty("purpose").GetString() == "stt")
            .SelectMany(m => m.GetProperty("languages").EnumerateArray().Select(l => l.GetString()))
            .ShouldBe(["en"]);
        models.ShouldAllBe(m => m.GetProperty("bytes").GetInt64() == m.GetProperty("files").EnumerateArray().Sum(f => f.GetProperty("bytes").GetInt64()));
        using var after = Factory.Services.CreateScope();
        var rows = await after.ServiceProvider.GetRequiredService<AppDbContext>().SpeechModels.ToListAsync();
        rows.Count.ShouldBe(SlideWorks.WebApi.Features.LiveSpeech.SpeechModelSeed.Load().Count);
    }

    [Test, Order(2)]
    public async Task GetManifest_WhenReadTwice_ShouldSeedOnlyOnce()
    {
        await Client.GetFromJsonAsync<JsonElement>("/api/speech/models");
        await Client.GetFromJsonAsync<JsonElement>("/api/speech/models");

        using var scope = Factory.Services.CreateScope();
        var count = await scope.ServiceProvider.GetRequiredService<AppDbContext>().SpeechModels.CountAsync();
        count.ShouldBe(SlideWorks.WebApi.Features.LiveSpeech.SpeechModelSeed.Load().Count);
    }

    [Test]
    public async Task GetManifest_WhenInactiveModelAdded_ShouldNotListIt()
    {
        using var ada = ClientFor(TestUser.Ada);
        using var added = await ada.PostAsJsonAsync("/api/admin/speech/models", SpeechModelBodies.Model("hidden-ja", "ja"));
        added.EnsureSuccessStatusCode();

        var manifest = await Client.GetFromJsonAsync<JsonElement>("/api/speech/models");

        manifest.GetProperty("models").EnumerateArray().Select(m => m.GetProperty("id").GetString()).ShouldNotContain("hidden-ja");
    }
}

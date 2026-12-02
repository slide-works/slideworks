using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;

namespace SlideWorks.WebApi.Tests.LiveSpeech;

// The first read of L4 over a database of its own: the table starts empty only until the first read, so nothing else
// may share this fixture.
[TestFixture]
public class SpeechModelSeedingTests : ApiTestFixture
{
    [Test]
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
            .ShouldBe(["en", "th"]);
        models.ShouldAllBe(m => m.GetProperty("bytes").GetInt64() == m.GetProperty("files").EnumerateArray().Sum(f => f.GetProperty("bytes").GetInt64()));
        using var after = Factory.Services.CreateScope();
        var rows = await after.ServiceProvider.GetRequiredService<AppDbContext>().SpeechModels.ToListAsync();
        rows.Count.ShouldBe(SlideWorks.WebApi.Features.LiveSpeech.SpeechModelSeed.Load().Count);

        await Client.GetFromJsonAsync<JsonElement>("/api/speech/models");

        using var again = Factory.Services.CreateScope();
        (await again.ServiceProvider.GetRequiredService<AppDbContext>().SpeechModels.CountAsync()).ShouldBe(rows.Count);
    }
}

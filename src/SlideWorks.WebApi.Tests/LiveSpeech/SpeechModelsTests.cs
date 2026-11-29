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

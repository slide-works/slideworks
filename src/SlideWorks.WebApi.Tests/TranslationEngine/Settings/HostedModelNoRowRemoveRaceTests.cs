using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine.Data;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.ApiOnly.TranslationEngine;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.TranslationEngine.Settings;

[TestFixture]
[CancelAfter(120000)]
public class HostedModelNoRowRemoveRaceTests : NoSettingsRowFixture
{
    [Test]
    public async Task Remove_WhenNoRowExistsAndSetDefaultCommitsFirst_ShouldAnswer409()
    {
        await HostedModelSeed.AddAsync(Client, "openai/gpt-4.1-nano", "Nano", ["en", "th"]);
        _reads.Gate.Arm(HostedModelReadHook.READ_DONE);
        var removing = Client.DeleteAsync($"{BASE}/models/or-gpt-4.1-nano");
        await _reads.Gate.EnteredAsync();

        (await PutDefaultAsync("or-gpt-4.1-nano")).EnsureSuccessStatusCode();
        _reads.Gate.Release();
        using var response = await removing;

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await CurrentAsync()).DefaultModelId.ShouldBe("or-gpt-4.1-nano");
        (await SettingsRowsAsync()).Single().DefaultModelId.ShouldBe("or-gpt-4.1-nano");
    }
}

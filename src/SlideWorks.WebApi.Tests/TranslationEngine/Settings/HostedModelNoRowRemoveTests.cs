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
public class HostedModelNoRowRemoveTests : NoSettingsRowFixture
{
    [Test]
    public async Task Remove_WhenNoSettingsRowExists_ShouldRemoveTheModelAndWriteNoRow()
    {
        await HostedModelSeed.AddAsync(Client, "google/gemini-2.5-flash-lite", "Gemini", ["en", "th"]);
        (await SettingsRowsAsync()).ShouldBeEmpty();

        (await Client.DeleteAsync($"{BASE}/models/or-gemini-2.5-flash-lite")).EnsureSuccessStatusCode();

        (await SettingsRowsAsync()).ShouldBeEmpty();
    }
}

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
public class HostedModelNoRowSetDefaultRaceTests : NoSettingsRowFixture
{
    [Test]
    public async Task SetDefault_WhenNoRowExistsAndRemoveCommitsFirst_ShouldRefuseAndWriteNoRow()
    {
        await HostedModelSeed.AddAsync(Client, "anthropic/claude-haiku-5.5", "Haiku", ["en", "th"]);
        _transactions.Gate.Arm(TransactionStartGate.START);
        var setting = PutDefaultAsync("or-claude-haiku-5.5");
        await _transactions.Gate.EnteredAsync();

        (await Client.DeleteAsync($"{BASE}/models/or-claude-haiku-5.5")).EnsureSuccessStatusCode();
        _transactions.Gate.Release();
        using var response = await setting;

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await SettingsRowsAsync()).ShouldBeEmpty();
    }
}

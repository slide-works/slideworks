using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Playwright;
using SlideWorks.AcceptanceTests.Pages;

namespace SlideWorks.AcceptanceTests.Journeys;

// OpenRouter models on the admin page (SW-1261): a card says speech leaves the server, and Try it compares every model.
// Ada adds openai/gpt-4.1-nano through the public route, against the FakeOpenRouter behind the named openrouter client.
public class OpenRouterCardsJourneys : AcceptanceTest
{
    private const string REMOTE_MODEL = "openai/gpt-4.1-nano";
    private const string MODELS_ROUTE = "/api/admin/translations/models";

    private string? _addedId;

    // Removes the model through the public route and puts the seams back, so the next journey starts without it.
    [TearDown]
    public async Task RemoveModelAndResetSeamsAsync()
    {
        if (_addedId is not null)
        {
            var removed = await Page.APIRequest.DeleteAsync($"{MODELS_ROUTE}/{_addedId}", new APIRequestContextOptions
            {
                Headers = SameOrigin(),
            });
            removed.Status.ShouldBe(200, await removed.TextAsync());
            _addedId = null;
        }

        AcceptanceApp.ResetSeams();
    }

    [Test]
    public async Task AdminSeesOpenRouterCard_WhenModelAdded_ShouldSaySpeechLeavesTheServer()
    {
        var translations = await OpenAsAdminAsync();

        await AddModelAsync();
        await translations.GotoAsync();

        var card = translations.ModelCard.Filter(new LocatorFilterOptions { HasTextRegex = new Regex("GPT-4.1 nano") });
        await Expect(card).ToHaveCountAsync(1);
        await Expect(card.GetByTestId("admin-translations-model-openrouter-chip")).ToHaveTextAsync("OpenRouter");
        await Expect(card.GetByTestId("admin-translations-model-endpoint")).ToHaveTextAsync($"OpenRouter · {REMOTE_MODEL}");
        await Expect(card.GetByTestId("admin-translations-model-leaves-server")).ToBeVisibleAsync();
        await Expect(translations.DefaultSelect.Locator("option").Filter(new LocatorFilterOptions
        {
            HasTextRegex = new Regex("^\\s*GPT-4.1 nano · OpenRouter\\s*$"),
        })).ToHaveCountAsync(1);
    }

    [Test]
    public async Task AdminTriesAllModels_WhenThreeModels_ShouldShowThreeResults()
    {
        var translations = await OpenAsAdminAsync();

        await AddModelAsync();
        await translations.GotoAsync();

        await translations.TabTry.ClickAsync();
        await translations.TryFrom.SelectOptionAsync("en");
        await translations.TryTo.SelectOptionAsync("th");
        await translations.TryText.FillAsync("Next, how the team ships smaller changes");
        await translations.TryModeChoice("All 3, side by side").ClickAsync();
        await translations.TryTranslate.ClickAsync();

        await Expect(translations.TryResult).ToHaveCountAsync(3);
        await Expect(translations.TryResultText).ToHaveCountAsync(3);
        await Expect(translations.TryResultOpenRouter).ToHaveCountAsync(1);
    }

    private static Dictionary<string, string> SameOrigin() => new() { ["Origin"] = AcceptanceApp.BaseUrl };

    private async Task<AdminTranslationsPage> OpenAsAdminAsync()
    {
        await SignIn.AsAsync(Page, TestUser.Ada);
        var translations = new AdminTranslationsPage(Page);
        await translations.GotoAsync();
        await Expect(translations.PairsTable).ToBeVisibleAsync();
        return translations;
    }

    private async Task AddModelAsync()
    {
        var response = await Page.APIRequest.PostAsync(MODELS_ROUTE, new APIRequestContextOptions
        {
            Headers = SameOrigin(),
            DataObject = new
            {
                remoteModel = REMOTE_MODEL,
                displayName = "GPT-4.1 nano",
                languages = new[] { "en", "th", "ja" },
                timeoutMs = 3000,
                parallel = 8,
                denyDataCollection = true,
                reasoningOff = true,
            },
        });
        var body = await response.TextAsync();
        response.Status.ShouldBe(200, body);
        _addedId = JsonDocument.Parse(body).RootElement.GetProperty("openRouterModels").EnumerateArray()
            .Single(model => model.GetProperty("remoteModel").GetString() == REMOTE_MODEL).GetProperty("id").GetString();
    }
}

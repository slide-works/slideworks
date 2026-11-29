using Microsoft.Extensions.DependencyInjection;
using SlideWorks.AcceptanceTests.Pages;
using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.AcceptanceTests.Journeys;

// The translation engine on the real app (SW-943): Ada picks which model translates a pair on the admin page, and Try it
// as live shows the model the engine really used, through the real translator and routing, with AcceptanceApp.Llama
// standing in for the llama-servers. The journeys share one app and database, so each one uses a pair of its own:
// English and Thai, English and Japanese, Thai and Japanese. The default model is Hy-MT2 1.8B and the second is
// TranslateGemma 4B (see AcceptanceApp).
public class TranslationAdminJourneys : AcceptanceTest
{
    private const string GEMMA_ID = "translategemma-4b";
    private const string GEMMA_NAME = "TranslateGemma 4B";
    private const string DEFAULT_NAME = "Hy-MT2 1.8B";
    private const string HY_HOST = "llm-hymt2.test";
    private const string GEMMA_HOST = "llm-translategemma.test";

    // Puts Llama's scripts back, and the poller's view of the models with them, so the next journey starts with both up.
    [TearDown]
    public async Task ResetSeamsAndPollAsync()
    {
        AcceptanceApp.ResetSeams();
        await AcceptanceApp.Services.GetRequiredService<ModelHealthPoller>().PollOnceAsync(CancellationToken.None);
    }

    [Test]
    public async Task AdminSetsOverride_WhenTryingAsLive_ShouldUseOverrideModel()
    {
        var translations = await OpenAsAdminAsync();
        await AddOverrideAsync(translations, "en", "th", GEMMA_ID);
        await Expect(translations.PairRowFor("English", "Thai")).ToHaveCountAsync(1);

        await TryAsLiveAsync(translations, "en", "th");

        await Expect(translations.TryResult).ToHaveCountAsync(1);
        await Expect(translations.TryResult).ToContainTextAsync(GEMMA_NAME);
        await Expect(translations.TryResultMeta).ToContainTextAsync("Pair override");
        AcceptanceApp.Llama.RequestsTo(GEMMA_HOST).Count.ShouldBe(1);
        AcceptanceApp.Llama.RequestsTo(HY_HOST).Count.ShouldBe(0);
    }

    [Test]
    public async Task AdminRemovesOverride_WhenTryingAsLive_ShouldUseDefault()
    {
        var translations = await OpenAsAdminAsync();
        await AddOverrideAsync(translations, "en", "ja", GEMMA_ID);
        var row = translations.PairRowFor("English", "Japanese");
        await Expect(row).ToHaveCountAsync(1);

        await AdminTranslationsPage.Remove(row).ClickAsync();
        await Expect(row).ToHaveCountAsync(0);

        await TryAsLiveAsync(translations, "en", "ja");

        await Expect(translations.TryResult).ToContainTextAsync(DEFAULT_NAME);
        await Expect(translations.TryResultMeta).ToContainTextAsync("Default model");
        await Expect(translations.TryResultMeta).Not.ToContainTextAsync("Pair override");
        AcceptanceApp.Llama.RequestsTo(HY_HOST).Count.ShouldBe(1);
        AcceptanceApp.Llama.RequestsTo(GEMMA_HOST).Count.ShouldBe(0);
    }

    [Test]
    public async Task ModelGoesDown_WhenTryingAsLive_ShouldUseDefaultAndShowWarning()
    {
        var translations = await OpenAsAdminAsync();
        await AddOverrideAsync(translations, "th", "ja", GEMMA_ID);
        await Expect(translations.PairRowFor("Japanese", "Thai")).ToHaveCountAsync(1);

        AcceptanceApp.Llama.Down(GEMMA_HOST);
        await AcceptanceApp.Services.GetRequiredService<ModelHealthPoller>().PollOnceAsync(CancellationToken.None);

        await translations.GotoAsync();
        var row = translations.PairRowFor("Japanese", "Thai");
        await Expect(AdminTranslationsPage.Warning(row)).ToContainTextAsync($"{GEMMA_NAME} is down");

        await TryAsLiveAsync(translations, "th", "ja");

        await Expect(translations.TryResult).ToContainTextAsync(DEFAULT_NAME);
        await Expect(translations.TryResultMeta).ToContainTextAsync("Default model (the override's model is down)");
        AcceptanceApp.Llama.RequestsTo(HY_HOST).Count.ShouldBe(1);
    }

    private async Task<AdminTranslationsPage> OpenAsAdminAsync()
    {
        await SignIn.AsAsync(Page, TestUser.Ada);
        var translations = new AdminTranslationsPage(Page);
        await translations.GotoAsync();
        await Expect(translations.PairsTable).ToBeVisibleAsync();
        return translations;
    }

    private static async Task AddOverrideAsync(AdminTranslationsPage translations, string first, string second, string modelId)
    {
        await translations.PairAddFirst.SelectOptionAsync(first);
        await translations.PairAddSecond.SelectOptionAsync(second);
        await translations.PairAddModel.SelectOptionAsync(modelId);
        await translations.PairAdd.ClickAsync();
    }

    private static async Task TryAsLiveAsync(AdminTranslationsPage translations, string from, string to)
    {
        await translations.TabTry.ClickAsync();
        await translations.TryFrom.SelectOptionAsync(from);
        await translations.TryTo.SelectOptionAsync(to);
        await translations.TryText.FillAsync("Next, how the team ships smaller changes");
        await translations.TryModeOption("As live").CheckAsync();
        await translations.TryTranslate.ClickAsync();
        await Expect(translations.TryResultText).ToBeVisibleAsync();
    }
}

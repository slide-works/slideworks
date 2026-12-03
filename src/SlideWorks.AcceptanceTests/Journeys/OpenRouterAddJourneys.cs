using System.Text.RegularExpressions;
using SlideWorks.AcceptanceTests.Pages;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.AcceptanceTests.Journeys;

// Adding and removing an OpenRouter model on the admin translations page (SW-1261): Ada fills the Add OpenRouter model
// form and a card appears, then removes it behind the inline confirm. The journeys share one app and database and both
// add the same model, so the TearDown removes it through the route when a journey failed before its own remove.
public class OpenRouterAddJourneys : AcceptanceTest
{
    private const string REMOTE_MODEL = "mistralai/mistral-small-3.2-24b-instruct";
    private const string MODEL_ID = "or-mistral-small-3.2-24b-instruct";
    private const string NAME = "Mistral Small";

    [TearDown]
    public async Task RemoveWhatTheJourneyAddedAsync()
    {
        // Unsafe methods need the app's Origin. A 404 means the journey removed it already; anything else would leave the
        // model for the next journey, which then can't add it again, so it fails here.
        var response = await Page.APIRequest.DeleteAsync($"/api/admin/translations/models/{MODEL_ID}", new APIRequestContextOptions
        {
            Headers = new Dictionary<string, string> { ["Origin"] = AcceptanceApp.BaseUrl },
        });
        Assert.That(response.Status, Is.EqualTo(200).Or.EqualTo(404), await response.TextAsync());
    }

    [Test]
    public async Task AdminAddsOpenRouterModel_WhenFormFilled_ShouldShowItsCard()
    {
        var translations = await OpenAsAdminAsync();

        await AddModelAsync(translations);

        var card = translations.ModelCard.Filter(new LocatorFilterOptions { HasTextRegex = new Regex(NAME) });
        await Expect(card).ToHaveCountAsync(1);
        await Expect(translations.OpenRouterDialog).ToHaveCountAsync(0);
        await Expect(translations.OpenRouterAdd).ToBeFocusedAsync();
    }

    [Test]
    public async Task AdminRemovesOpenRouterModel_WhenConfirmed_ShouldDropItsCard()
    {
        var translations = await OpenAsAdminAsync();
        await AddModelAsync(translations);
        await Expect(translations.OpenRouterDialog).ToHaveCountAsync(0);
        var card = translations.ModelCard.Filter(new LocatorFilterOptions { HasTextRegex = new Regex(NAME) });
        await Expect(card).ToHaveCountAsync(1);

        await card.GetByTestId("admin-translations-model-remove").ClickAsync();
        await card.GetByTestId("admin-translations-model-remove-confirm").ClickAsync();

        await Expect(card).ToHaveCountAsync(0);
        await Expect(translations.OpenRouterAdd).ToBeFocusedAsync();
    }

    private async Task<AdminTranslationsPage> OpenAsAdminAsync()
    {
        await SignIn.AsAsync(Page, TestUser.Ada);
        var translations = new AdminTranslationsPage(Page);
        await translations.GotoAsync();
        await Expect(translations.PairsTable).ToBeVisibleAsync();
        return translations;
    }

    private static async Task AddModelAsync(AdminTranslationsPage translations)
    {
        await translations.OpenRouterAdd.ClickAsync();
        await translations.OpenRouterModel.FillAsync(REMOTE_MODEL);
        await translations.OpenRouterName.FillAsync(NAME);
        foreach (var language in new[] { "English en", "Thai th" })
        {
            await translations.OpenRouterLanguage.Filter(new LocatorFilterOptions
            {
                HasTextRegex = new Regex($"^\\s*{Regex.Escape(language)}\\s*$"),
            }).CheckAsync();
        }

        await translations.OpenRouterSave.ClickAsync();
    }
}

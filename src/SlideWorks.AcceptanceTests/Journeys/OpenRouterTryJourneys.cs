using System.Text.Json;
using SlideWorks.AcceptanceTests.Pages;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.AcceptanceTests.Journeys;

// An OpenRouter model on the real app (SW-1261 C6): Ada adds one and routes Korean and Thai to it through the admin API,
// then Try it as live translates through it, with AcceptanceApp.OpenRouter standing in for OpenRouter. No other journey
// uses ko/th. TearDown puts back the pair first (removing a model keeps the rows that name it), then removes the model.
public class OpenRouterTryJourneys : AcceptanceTest
{
    private const string BASE = "/api/admin/translations";
    private const string REMOTE_MODEL = "anthropic/claude-haiku-5.5";
    private const string DISPLAY_NAME = "Haiku try journey";
    private const string KEY = "sk-or-v1-acceptance";

    private string? _priorModelId;
    private bool _pairRouted;
    private string? _addedModelId;

    [TearDown]
    public async Task TearDownAsync()
    {
        var failures = new List<Exception>();
        await Step(async () =>
        {
            if (!_pairRouted)
            {
                return;
            }
            var response = _priorModelId == null
                ? await Page.APIRequest.DeleteAsync($"{BASE}/pairs/ko/th", Options())
                : await Page.APIRequest.PutAsync($"{BASE}/pairs/ko/th", Options(new { modelId = _priorModelId }));
            response.Status.ShouldBe(200, await response.TextAsync());
        });
        await Step(async () =>
        {
            if (_addedModelId == null)
            {
                return;
            }
            var response = await Page.APIRequest.DeleteAsync($"{BASE}/models/{_addedModelId}", Options());
            response.Status.ShouldBe(200, await response.TextAsync());
        });
        await Step(() =>
        {
            AcceptanceApp.ResetSeams();
            return Task.CompletedTask;
        });
        if (failures.Count > 0)
        {
            throw new AggregateException(failures);
        }

        async Task Step(Func<Task> step)
        {
            try
            {
                await step();
            }
            catch (Exception exception)
            {
                failures.Add(exception);
            }
        }
    }

    [Test]
    public async Task AdminTriesAsLive_WhenPairRoutedToOpenRouter_ShouldUseIt()
    {
        await SignIn.AsAsync(Page, TestUser.Ada);
        await RouteKoreanThaiToHostedModelAsync();
        var translations = new AdminTranslationsPage(Page);
        await translations.GotoAsync();
        await Expect(translations.PairsTable).ToBeVisibleAsync();

        await translations.TabTry.ClickAsync();
        await translations.TryFrom.SelectOptionAsync("ko");
        await translations.TryTo.SelectOptionAsync("th");
        await translations.TryText.FillAsync("Next, how the team ships smaller changes");
        await translations.TryModeChoice("As live").ClickAsync();
        await translations.TryTranslate.ClickAsync();

        await Expect(translations.TryResultText).ToContainTextAsync("Next, how the team ships smaller changes [Thai]");
        await Expect(translations.TryResultMeta).ToContainTextAsync("Pair override");
        var chats = AcceptanceApp.OpenRouter.Requests.Where(request => request.Path == "/api/v1/chat/completions").ToList();
        chats.ShouldNotBeEmpty();
        chats.ShouldAllBe(request => request.Authorization == $"Bearer {KEY}");
    }

    private async Task RouteKoreanThaiToHostedModelAsync()
    {
        var view = await Page.APIRequest.GetAsync(BASE, Options());
        view.Status.ShouldBe(200, await view.TextAsync());
        var current = JsonDocument.Parse(await view.TextAsync()).RootElement;
        var prior = current.GetProperty("pairs").EnumerateArray().FirstOrDefault(pair => IsKoreanThai(pair));
        _priorModelId = prior.ValueKind == JsonValueKind.Object ? prior.GetProperty("modelId").GetString() : null;

        var added = await Page.APIRequest.PostAsync($"{BASE}/models", Options(new
        {
            remoteModel = REMOTE_MODEL,
            displayName = DISPLAY_NAME,
            languages = new[] { "ko", "th" },
            timeoutMs = 3000,
            parallel = 8,
            denyDataCollection = true,
            reasoningOff = true,
        }));
        added.Status.ShouldBe(200, await added.TextAsync());
        _addedModelId = JsonDocument.Parse(await added.TextAsync()).RootElement.GetProperty("models").EnumerateArray()
            .Single(model => model.GetProperty("displayName").GetString() == DISPLAY_NAME).GetProperty("id").GetString().ShouldNotBeNull();

        var routed = _priorModelId == null
            ? await Page.APIRequest.PostAsync($"{BASE}/pairs", Options(new { a = "ko", b = "th", modelId = _addedModelId }))
            : await Page.APIRequest.PutAsync($"{BASE}/pairs/ko/th", Options(new { modelId = _addedModelId }));
        routed.Status.ShouldBe(200, await routed.TextAsync());
        _pairRouted = true;
    }

    private static bool IsKoreanThai(JsonElement pair)
    {
        var (a, b) = (pair.GetProperty("a").GetString(), pair.GetProperty("b").GetString());
        return (a, b) is ("ko", "th") or ("th", "ko");
    }

    private static APIRequestContextOptions Options(object? body = null) => new()
    {
        Headers = new Dictionary<string, string> { ["Origin"] = AcceptanceApp.BaseUrl },
        DataObject = body,
    };
}

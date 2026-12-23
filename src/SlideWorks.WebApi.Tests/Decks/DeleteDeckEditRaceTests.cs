using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.ApiOnly.TranslationEngine;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Decks;

[TestFixture]
public class DeleteDeckEditRaceTests : ApiTestFixture
{
    private readonly TransactionStartGate _transactions = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => _transactions.AddTo;

    [SetUp]
    public void NewGate() => _transactions.NewGate();

    [TearDown]
    public void ReleaseGate() => _transactions.Gate.Release();

    [TestCase("set_title")]
    [TestCase("set_talk_length")]
    [TestCase("set_parts")]
    [TestCase("set_look")]
    [TestCase("add_slide")]
    [TestCase("add_slides")]
    [TestCase("update_slide")]
    [TestCase("move_slide")]
    [TestCase("delete_slide")]
    [TestCase("set_notes")]
    [TestCase("translate_slides")]
    [TestCase("set_translations")]
    public async Task EditTool_WhenDeletionWinsAfterAccessCheck_ShouldReturnDeckNotFoundAndWriteNothing(string tool)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        var slide = await DeckSeed.AddQuoteAsync(agent, deck, "Original quote");
        if (tool == "translate_slides")
        {
            await SlideCalls.OkAsync(agent, "set_translations", new { deck, enabled = true, languages = new[] { "th" } });
        }
        var args = Arguments(tool, deck, slide.GetProperty("revision").GetInt64());
        _transactions.Gate.Arm(TransactionStartGate.START);
        var editing = agent.CallToolAsync(tool, args);
        try
        {
            await _transactions.Gate.EnteredAsync();
            using var deleted = await DeleteAsync(deck);
            deleted.StatusCode.ShouldBe(HttpStatusCode.NoContent, await deleted.Content.ReadAsStringAsync());
            var before = await StoredAsync(deck);
            using var events = DeckEventsUntilMarker.Subscribe(Factory.Services.GetRequiredService<IDeckEvents>(), deck);

            _transactions.Gate.Release();
            var (isError, result) = await editing;

            isError.ShouldBeTrue(result.ToString());
            result.GetString().ShouldBe("Deck not found");
            (await StoredAsync(deck)).ShouldBe(before);
            (await events.BeforeMarkerAsync()).ShouldBeEmpty();
        }
        finally
        {
            _transactions.Gate.Release();
        }
    }

    [TestCase("talk-length")]
    [TestCase("look")]
    [TestCase("translations")]
    public async Task EditHttp_WhenDeletionWinsAfterAccessCheck_ShouldReturnNotFoundAndWriteNothing(string route)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        object body = route switch
        {
            "talk-length" => new { minutes = 20 },
            "look" => new { palette = "ember" },
            "translations" => new { enabled = false },
            _ => throw new ArgumentOutOfRangeException(nameof(route)),
        };
        _transactions.Gate.Arm(TransactionStartGate.START);
        var editing = Client.PutAsJsonAsync($"/api/decks/{deck}/{route}", body);
        try
        {
            await _transactions.Gate.EnteredAsync();
            using var deleted = await DeleteAsync(deck);
            deleted.StatusCode.ShouldBe(HttpStatusCode.NoContent, await deleted.Content.ReadAsStringAsync());
            var before = await StoredAsync(deck);
            using var events = DeckEventsUntilMarker.Subscribe(Factory.Services.GetRequiredService<IDeckEvents>(), deck);

            _transactions.Gate.Release();
            using var edited = await editing;

            edited.StatusCode.ShouldBe(HttpStatusCode.NotFound, await edited.Content.ReadAsStringAsync());
            (await edited.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString().ShouldBe("Deck not found");
            (await StoredAsync(deck)).ShouldBe(before);
            (await events.BeforeMarkerAsync()).ShouldBeEmpty();
        }
        finally
        {
            _transactions.Gate.Release();
        }
    }

    private static object Arguments(string tool, string deck, long revision) => tool switch
    {
        "set_title" => new { deck, title = "Changed title" },
        "set_talk_length" => new { deck, minutes = 20 },
        "set_parts" => new { deck, parts = new[] { "Changed part" } },
        "set_look" => new { deck, palette = "ember" },
        "add_slide" => new { deck, layout = "quote", slots = new { quote = "Added", attribution = "Sam" } },
        "add_slides" => new { deck, slides = new[] { new { layout = "quote", slots = new { quote = "Added", attribution = "Sam" } } } },
        "update_slide" => new { deck, slide = 1, revision, slots = new { quote = "Changed", attribution = "Sam" } },
        "move_slide" => new { deck, slide = 1, to = 1 },
        "delete_slide" => new { deck, slide = 1 },
        "set_notes" => new { deck, notes = new[] { new { slide = 1, text = "Changed notes" } } },
        "translate_slides" => new { deck, language = "th", slides = new[] { new { slide = 1, revision, lines = new Dictionary<string, string> { ["/quote"] = "Changed" } } } },
        "set_translations" => new { deck, enabled = true, languages = new[] { "th" } },
        _ => throw new ArgumentOutOfRangeException(nameof(tool)),
    };

    private async Task<HttpResponseMessage> DeleteAsync(string deck)
    {
        using var request = new HttpRequestMessage(HttpMethod.Delete, $"/api/decks/{deck}")
        {
            Content = JsonContent.Create(new { confirmed = true }),
        };
        return await Client.SendAsync(request);
    }

    private async Task<string> StoredAsync(string deck)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return JsonSerializer.Serialize(new
        {
            Deck = await db.Decks.IgnoreQueryFilters().AsNoTracking().SingleAsync(d => d.Id == deck),
            Slides = await db.Slides.IgnoreQueryFilters().AsNoTracking().Where(s => s.DeckId == deck).OrderBy(s => s.Id).ToListAsync(),
            Activity = await db.ActivityEntries.AsNoTracking().Where(a => a.DeckId == deck).OrderBy(a => a.Id).ToListAsync(),
            Translations = await db.DeckTranslationSettings.AsNoTracking().Where(t => t.DeckId == deck).ToListAsync(),
        });
    }
}

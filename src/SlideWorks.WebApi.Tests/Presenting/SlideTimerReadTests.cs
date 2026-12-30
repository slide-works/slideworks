using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Look;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Decks.Views;
using SlideWorks.WebApi.Features.Slides;
using SlideWorks.WebApi.Features.Templates;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Presenting;

// A slide's stored timer on the four reads that show one (SW-614 C2). No tool sets a timer yet, so the timer is written
// straight to the slide's row. Slide 1 is PresentingSeed's title slide.
[TestFixture]
public class SlideTimerReadTests : ApiTestFixture
{
    private const string LAB = """{"seconds":1500,"label":"Lab 1","start":"manual","chime":true}""";

    [Test]
    public async Task GetPlayPresenterAndDeckPage_WhenSlideHasATimer_ShouldShowItOnThatSlideOnly()
    {
        var deck = await OwnDeckAsync();
        var key = await StoreAsync(deck, LAB);

        var reads = await ViewSlidesAsync(deck);

        foreach (var slides in reads)
        {
            var timer = slides[0].GetProperty("timer");
            timer.EnumerateObject().Select(p => p.Name).ShouldBe(["key", "limitMs", "warnMs", "label", "chime", "start"]);
            timer.GetProperty("key").GetString().ShouldBe(key);
            timer.GetProperty("limitMs").GetInt32().ShouldBe(1500000);
            timer.GetProperty("warnMs").GetInt32().ShouldBe(60000);
            timer.GetProperty("label").GetString().ShouldBe("Lab 1");
            timer.GetProperty("chime").GetBoolean().ShouldBeTrue();
            timer.GetProperty("start").GetString().ShouldBe("manual");
            slides[1].TryGetProperty("timer", out _).ShouldBeFalse();
        }
    }

    [Test]
    public async Task GetDeck_WhenSlideHasATimer_ShouldGiveItAsTheToolsTakeIt()
    {
        var deck = await OwnDeckAsync();
        await StoreAsync(deck, LAB);

        var slides = await GetDeckSlidesAsync(deck);

        var timer = slides[0].GetProperty("timer");
        timer.EnumerateObject().Select(p => p.Name).ShouldBe(["seconds", "label", "start", "chime"]);
        timer.GetProperty("seconds").GetInt32().ShouldBe(1500);
        timer.GetProperty("start").GetString().ShouldBe("manual");
        slides[1].TryGetProperty("timer", out _).ShouldBeFalse();
    }

    [Test]
    public async Task GetPlay_WhenTimerLayout_ShouldLabelTheTimerWithItsHeadline()
    {
        var deck = await OwnDeckAsync();
        await StoreAsync(deck, """{"seconds":300,"start":"onArrival","chime":false}""", "timer", """{"headline":"Lab 2"}""");

        var reads = await ViewSlidesAsync(deck);

        foreach (var slides in reads)
        {
            slides[0].GetProperty("timer").GetProperty("label").GetString().ShouldBe("Lab 2");
        }
    }

    [Test]
    public async Task GetPlay_WhenTimerHasNoLabel_ShouldLeaveTheLabelOff()
    {
        var deck = await OwnDeckAsync();
        await StoreAsync(deck, """{"seconds":90,"start":"onArrival","chime":false}""");

        var play = await Client.GetFromJsonAsync<JsonElement>($"/api/play/{deck}");

        var timer = play.GetProperty("slides")[0].GetProperty("timer");
        timer.TryGetProperty("label", out _).ShouldBeFalse();
        timer.GetProperty("warnMs").GetInt32().ShouldBe(10000);
    }

    [Test]
    public async Task GetPlay_WhenTranslated_ShouldKeepTheTimer()
    {
        var deck = await OwnDeckAsync();
        await StoreAsync(deck, LAB);
        await new TranslationRowSeed(Factory.Services).SettingsAsync(deck, true, "en", "th");

        var play = await Client.GetFromJsonAsync<JsonElement>($"/api/play/{deck}?language=th");

        play.GetProperty("slides")[0].GetProperty("timer").GetProperty("label").GetString().ShouldBe("Lab 1");
    }

    [Test]
    public async Task GetViews_WhenNoTimer_ShouldHaveNoTimerField()
    {
        var deck = await OwnDeckAsync();

        var reads = (await ViewSlidesAsync(deck)).Append(await GetDeckSlidesAsync(deck));

        foreach (var slides in reads)
        {
            slides.EnumerateArray().ShouldAllBe(slide => !slide.EnumerateObject().Any(p => p.Name == "timer"));
        }
    }

    [TestCase("not json")]
    [TestCase("[1]")]
    [TestCase("null")]
    [TestCase("{}")]
    [TestCase("""{"seconds":"soon","start":"manual","chime":false}""")]
    [TestCase("""{"seconds":60,"start":"later","chime":false}""")]
    [TestCase("""{"seconds":60,"start":7,"chime":false}""")]
    [TestCase("""{"seconds":60,"start":"7","chime":false}""")]
    public async Task GetViews_WhenStoredTimerIsMalformed_ShouldReadTheDeckWithNoTimer(string stored)
    {
        var deck = await OwnDeckAsync();
        await StoreAsync(deck, stored);

        var reads = (await ViewSlidesAsync(deck)).Append(await GetDeckSlidesAsync(deck));

        foreach (var slides in reads)
        {
            slides.GetArrayLength().ShouldBe(PresentingSeed.SLIDES);
            slides[0].TryGetProperty("timer", out _).ShouldBeFalse();
        }
    }

    // A translated read passes slots in its language; the timer's label stays the deck's own headline (D14).
    [Test]
    public void From_WhenGivenOtherSlots_ShouldLabelTheTimerWithTheSlidesOwnHeadline()
    {
        var slide = new Slide
        {
            Id = Guid.NewGuid(),
            DeckId = "7Kq2abcdEFGH",
            Layout = "timer",
            SlotsJson = """{"headline":"Lab 2"}""",
            TimerJson = """{"seconds":300,"start":"onArrival","chime":false}""",
        };
        var template = BuiltInTemplates.Resolve(new TemplateCatalogue().Default);
        var translated = JsonSerializer.SerializeToElement(new { headline = "Atelier 2" });

        var view = DeckPlaySlide.From(slide, template, translated);

        view.Slots.GetProperty("headline").GetString().ShouldBe("Atelier 2");
        view.Timer.ShouldNotBeNull().Label.ShouldBe("Lab 2");
    }

    private async Task<string> OwnDeckAsync()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        return await PresentingSeed.CreateDeckAsync(agent);
    }

    // Puts the timer on slide 1, and the layout and slots when given, and returns the slide's key.
    private async Task<string> StoreAsync(string deck, string timerJson, string? layout = null, string? slotsJson = null)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var slide = await db.Slides.SingleAsync(s => s.DeckId == deck && s.DeletedAt == null && s.Position == 0);
        slide.TimerJson = timerJson;
        slide.Layout = layout ?? slide.Layout;
        slide.SlotsJson = slotsJson ?? slide.SlotsJson;
        await db.SaveChangesAsync();
        return slide.Id.ToString("N");
    }

    // The slides of the play view, the presenter view and the deck page.
    private async Task<IReadOnlyList<JsonElement>> ViewSlidesAsync(string deck)
    {
        var slides = new List<JsonElement>();
        foreach (var path in new[] { $"/api/play/{deck}", $"/api/decks/{deck}/presenter", $"/api/decks/{deck}" })
        {
            slides.Add((await Client.GetFromJsonAsync<JsonElement>(path)).GetProperty("slides"));
        }
        return slides;
    }

    private async Task<JsonElement> GetDeckSlidesAsync(string deck)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var (isError, json) = await agent.CallToolAsync("get_deck", new { deck });
        isError.ShouldBeFalse(json.ToString());
        return json.GetProperty("slides");
    }
}

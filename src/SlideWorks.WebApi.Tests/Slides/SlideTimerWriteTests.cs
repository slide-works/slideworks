using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using SlideWorks.Core.Look;
using SlideWorks.Core.Slides;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Presenting;
using SlideWorks.WebApi.Tests.Support;
using static SlideWorks.WebApi.Tests.Slides.SlideCalls;

namespace SlideWorks.WebApi.Tests.Slides;

// The timer argument of add_slide, add_slides and update_slide (SW-614 C1): what is stored and given back, when an update
// keeps, replaces or removes it, and the refusals an agent reads.
[TestFixture]
[CancelAfter(60000)]
public class SlideTimerWriteTests : CountdownFixture
{
    private const string BULLETS = """{"headline":"Write the check before the agent runs","items":["Pairs"]}""";
    private const string QUOTE = """{"quote":"Ship it.","attribution":"Sam Rivera"}""";
    private const string TIMER_SLOTS = """{"headline":"Lab 2"}""";
    private const string FULL = """{"minutes":24,"seconds":60,"label":" Lab 1 ","start":"manual","warn":90,"chime":true}""";
    private const string STORED_FULL = """{"seconds":1500,"label":"Lab 1","start":"manual","warn":90,"chime":true}""";
    private const string REMOVE_IT = "; send \"timer\": null to remove it";
    private const string NEEDS_ONE = "timer: a timer slide needs one, for example {\"minutes\": 5}";

    private static readonly string LONG_HEADLINE = $$"""{"headline":"{{new string('W', 49)}}","items":["Pairs"]}""";

    [TestCase("""{"minutes":25}""", """{"seconds":1500,"start":"onArrival","chime":false}""")]
    [TestCase("""{"seconds":90}""", """{"seconds":90,"start":"onArrival","chime":false}""")]
    [TestCase(FULL, STORED_FULL)]
    public async Task AddSlide_WhenGivenATimer_ShouldStoreItAndGiveItBack(string timer, string expected)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);

        await OkAsync(agent, "add_slide", new { deck, layout = "bullets", slots = Json(BULLETS), timer = Json(timer) });

        (await TimerAsync(agent, deck)).ShouldBe(expected);
        var play = await Client.GetFromJsonAsync<JsonElement>($"/api/play/{deck}");
        play.GetProperty("slides")[0].GetProperty("timer").GetProperty("limitMs").GetInt64()
            .ShouldBe(Json(expected).GetProperty("seconds").GetInt32() * 1000L);
    }

    [TestCase("null")]
    [TestCase(null)]
    public async Task AddSlide_WhenTheTimerIsNullOrLeftOut_ShouldStoreNone(string? timer)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        var given = timer is null ? "" : $$""","timer":{{timer}}""";

        var result = await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, "add_slide", $$"""{"deck":"{{deck}}","layout":"bullets","slots":{{BULLETS}}{{given}}}""");

        (result.TryGetProperty("isError", out var isError) && isError.GetBoolean()).ShouldBeFalse(result.GetRawText());
        (await TimerAsync(agent, deck)).ShouldBeNull();
    }

    [Test]
    public async Task UpdateSlide_WhenTheTimerIsLeftOut_ShouldKeepIt()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var (deck, revision) = await TimedAsync(agent, "bullets", BULLETS, FULL);

        var updated = await OkAsync(agent, "update_slide", new { deck, slide = 1, revision, slots = Json(BULLETS) });

        updated.GetProperty("revision").GetInt64().ShouldBeGreaterThan(revision);
        (await TimerAsync(agent, deck)).ShouldBe(STORED_FULL);
    }

    [Test]
    public async Task UpdateSlide_WhenATimerIsSent_ShouldReplaceTheWholeSetting()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var (deck, revision) = await TimedAsync(agent, "bullets", BULLETS, FULL);

        await OkAsync(agent, "update_slide", new { deck, slide = 1, revision, slots = Json(BULLETS), timer = Json("""{"minutes":5}""") });

        (await TimerAsync(agent, deck)).ShouldBe("""{"seconds":300,"start":"onArrival","chime":false}""");
    }

    // On the wire, where a null argument is a null and not a member left out.
    [Test]
    public async Task UpdateSlide_WhenTheTimerIsNull_ShouldRemoveIt()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var (deck, revision) = await TimedAsync(agent, "bullets", BULLETS, FULL);

        var result = await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, "update_slide", $$"""{"deck":"{{deck}}","slide":1,"revision":{{revision}},"slots":{{BULLETS}},"timer":null}""");

        (result.TryGetProperty("isError", out var isError) && isError.GetBoolean()).ShouldBeFalse(result.GetRawText());
        (await TimerAsync(agent, deck)).ShouldBeNull();
    }

    [Test]
    public async Task UpdateSlide_WhenTheNewLayoutCannotHoldTheKeptTimer_ShouldSayHowToRemoveIt()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var (deck, revision) = await TimedAsync(agent, "bullets", BULLETS, FULL);

        var error = await UpdateErrorAsync(agent, deck, 1, revision, QUOTE, layout: "quote");

        error.ShouldBe("timer: a quote slide can't hold one; use a layout with a headline at the top, or the timer layout" + REMOVE_IT);
        (await TimerAsync(agent, deck)).ShouldBe(STORED_FULL);
    }

    [Test]
    public async Task UpdateSlide_WhenASentTimerDoesNotFitTheLayout_ShouldNotSayHowToRemoveIt()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var (deck, revision) = await TimedAsync(agent, "bullets", BULLETS, FULL);

        var error = await ErrorAsync(agent, "update_slide", new { deck, slide = 1, revision, slots = Json(QUOTE), layout = "quote", timer = Json("""{"minutes":5}""") });

        error.ShouldBe("timer: a quote slide can't hold one; use a layout with a headline at the top, or the timer layout");
    }

    [Test]
    public async Task UpdateSlide_WhenTheLayoutChangesAndTheTimerIsNull_ShouldTakeTheNewLayout()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var (deck, revision) = await TimedAsync(agent, "bullets", BULLETS, FULL);

        var result = await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, "update_slide", $$"""{"deck":"{{deck}}","slide":1,"revision":{{revision}},"layout":"quote","slots":{{QUOTE}},"timer":null}""");

        (result.TryGetProperty("isError", out var isError) && isError.GetBoolean()).ShouldBeFalse(result.GetRawText());
        (await TimerAsync(agent, deck)).ShouldBeNull();
    }

    [Test]
    public async Task UpdateSlide_WhenTheHeadlineNoLongerFitsBesideTheTimer_ShouldRefuseUntilTheTimerGoes()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var (deck, revision) = await TimedAsync(agent, "bullets", BULLETS, FULL);

        var error = await UpdateErrorAsync(agent, deck, 1, revision, LONG_HEADLINE);

        error.ShouldBe("bullets.headline: headline: too much text to fit in 2 lines beside the timer (it wraps to about 3 even at the smallest size); shorten it");
        var result = await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, "update_slide", $$"""{"deck":"{{deck}}","slide":1,"revision":{{revision}},"slots":{{LONG_HEADLINE}},"timer":null}""");
        (result.TryGetProperty("isError", out var isError) && isError.GetBoolean()).ShouldBeFalse(result.GetRawText());
    }

    [Test]
    public async Task UpdateSlide_WhenATimerIsAddedBesideALongHeadline_ShouldRefuse()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await DeckSeed.AddSlideAsync(agent, deck, "bullets", LONG_HEADLINE);
        var revision = (await SlidesAsync(agent, deck))[0].GetProperty("revision").GetInt64();

        var error = await ErrorAsync(agent, "update_slide", new { deck, slide = 1, revision, slots = Json(LONG_HEADLINE), timer = Json("""{"minutes":5}""") });

        error.ShouldStartWith("bullets.headline: headline: too much text to fit in 2 lines beside the timer");
    }

    [Test]
    public async Task UpdateSlide_WhenASlideBecomesATimerSlide_ShouldNeedATimerWithoutALabel()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await DeckSeed.AddSlideAsync(agent, deck, "bullets", BULLETS);
        var revision = (await SlidesAsync(agent, deck))[0].GetProperty("revision").GetInt64();

        var error = await UpdateErrorAsync(agent, deck, 1, revision, TIMER_SLOTS, layout: "timer");
        await OkAsync(agent, "update_slide", new { deck, slide = 1, revision, layout = "timer", slots = Json(TIMER_SLOTS), timer = Json("""{"minutes":5}""") });

        error.ShouldBe(NEEDS_ONE);
        (await TimerAsync(agent, deck)).ShouldBe("""{"seconds":300,"start":"onArrival","chime":false}""");
    }

    [Test]
    public async Task UpdateSlide_WhenAKeptLabelGoesToTheTimerLayout_ShouldSayToLeaveItOut()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var (deck, revision) = await TimedAsync(agent, "bullets", BULLETS, FULL);

        var error = await UpdateErrorAsync(agent, deck, 1, revision, TIMER_SLOTS, layout: "timer");

        error.ShouldBe("timer.label: a timer slide's headline is its label; leave label out; send \"timer\" again without label");
        (await TimerAsync(agent, deck)).ShouldBe(STORED_FULL);
    }

    [Test]
    public async Task UpdateSlide_WhenASentLabelGoesToTheTimerLayout_ShouldOnlySayToLeaveItOut()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var (deck, revision) = await TimedAsync(agent, "bullets", BULLETS, FULL);

        var error = await ErrorAsync(agent, "update_slide", new { deck, slide = 1, revision, slots = Json(TIMER_SLOTS), layout = "timer", timer = Json(FULL) });

        error.ShouldBe("timer.label: a timer slide's headline is its label; leave label out");
    }

    [TestCase("bullets", BULLETS, FULL)]
    [TestCase("bullets", BULLETS, """{"seconds":90}""")]
    [TestCase("timer", TIMER_SLOTS, """{"minutes":5}""")]
    public async Task UpdateSlide_WhenGetDecksTimerIsSentBack_ShouldChangeNothing(string layout, string slots, string timer)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var (deck, revision) = await TimedAsync(agent, layout, slots, timer);
        var given = await TimerAsync(agent, deck);

        await OkAsync(agent, "update_slide", new { deck, slide = 1, revision, slots = Json(slots), timer = Json(given!) });

        (await TimerAsync(agent, deck)).ShouldBe(given);
    }

    [Test]
    public async Task UpdateSlide_WhenATimerSlideBecomesAnotherLayout_ShouldKeepItsTimer()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var (deck, revision) = await TimedAsync(agent, "timer", TIMER_SLOTS, """{"minutes":5}""");

        await OkAsync(agent, "update_slide", new { deck, slide = 1, revision, layout = "bullets", slots = Json(BULLETS) });

        (await TimerAsync(agent, deck)).ShouldBe("""{"seconds":300,"start":"onArrival","chime":false}""");
    }

    [Test]
    public async Task UpdateSlide_WhenATimerSlidesTimerIsRemoved_ShouldRefuse()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var (deck, revision) = await TimedAsync(agent, "timer", TIMER_SLOTS, """{"minutes":5}""");

        var result = await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, "update_slide", $$"""{"deck":"{{deck}}","slide":1,"revision":{{revision}},"slots":{{TIMER_SLOTS}},"timer":null}""");

        McpWire.TextOf(result).ShouldBe(NEEDS_ONE);
    }

    // Database write: no tool stores a value that is not a timer.
    [Test]
    public async Task UpdateSlide_WhenTheStoredTimerIsNotOne_ShouldAcceptTheEdit()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var (deck, revision) = await TimedAsync(agent, "bullets", BULLETS, FULL);
        await StoreTimerAsync(deck, 1, """{"seconds":"soon","start":7,"chime":false}""");

        await OkAsync(agent, "update_slide", new { deck, slide = 1, revision, slots = Json(QUOTE), layout = "quote" });

        (await TimerAsync(agent, deck)).ShouldBeNull();
    }

    [Test]
    public async Task UpdateSlide_WhenTheSlideIsOutsideTheDecksTemplate_ShouldKeepItsTimer()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var template = new TemplateCatalogue().All.First(t => !t.Allows("big-number"));
        var deck = (await OkAsync(agent, "create_deck", new { title = "Guardrails workshop", template = template.Name })).GetProperty("deck").GetString()!;
        var added = await OkAsync(agent, "add_slide", new { deck, layout = "big-number", slots = Json("""{"headline":"Run it","value":"25","caption":"minutes"}"""), timer = Json(FULL) });
        var revision = added.GetProperty("revision").GetInt64();

        var updated = await UpdateAsync(agent, deck, 1, revision, """{"headline":"Run it again","value":"25","caption":"minutes"}""");

        updated.GetProperty("warnings").GetArrayLength().ShouldBe(1);
        (await TimerAsync(agent, deck)).ShouldBe(STORED_FULL);
    }

    [Test]
    public async Task UpdateSlide_WhenTheDeckIsBeingPresented_ShouldAcceptTheEdit()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var (deck, revision) = await TimedAsync(agent, "bullets", BULLETS, FULL);
        await PresentAsync(deck);

        await OkAsync(agent, "update_slide", new { deck, slide = 1, revision, slots = Json(BULLETS), timer = Json("""{"minutes":5}""") });

        (await TimerAsync(agent, deck)).ShouldBe("""{"seconds":300,"start":"onArrival","chime":false}""");
    }

    [Test]
    public async Task UpdateSlide_WhenTheRevisionIsStale_ShouldSaySoBeforeTheTimer()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var (deck, revision) = await TimedAsync(agent, "bullets", BULLETS, FULL);

        var error = await ErrorAsync(agent, "update_slide", new { deck, slide = 1, revision = revision - 1, slots = Json(BULLETS), timer = Json("5") });

        error.ShouldBe($"Slide 1 changed since revision {revision - 1}; read it again with get_deck");
    }

    [Test]
    public async Task Writes_WhenTheCallerCannotEditTheDeck_ShouldSayDeckNotFound()
    {
        await using var alex = await McpTestClient.ConnectAsAsync(Factory, TestUser.Alex);
        var deck = await DeckSeed.CreateDeckAsync(alex);
        await using var sam = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        (await ErrorAsync(sam, "add_slide", new { deck, layout = "bullets", slots = Json(BULLETS), timer = Json("5") })).ShouldBe("Deck not found");
        (await ErrorAsync(sam, "update_slide", new { deck, slide = 1, revision = 1, slots = Json(BULLETS), timer = Json("5") })).ShouldBe("Deck not found");
    }

    [TestCase("5", "timer: must be an object such as {\"minutes\": 25, \"label\": \"Lab 1\"}, or null for none")]
    [TestCase("\"{\\\"minutes\\\": 5}\"", "timer: must be an object such as {\"minutes\": 25, \"label\": \"Lab 1\"}, or null for none")]
    [TestCase("""{"minutes":5,"sound":true}""", "timer.sound: unknown field (known: minutes, seconds, label, start, warn, chime)")]
    [TestCase("""{"minutes":181}""", "timer.minutes: must be a whole number from 0 to 180")]
    [TestCase("""{"seconds":1.5}""", "timer.seconds: must be a whole number from 0 to 10800")]
    [TestCase("""{"seconds":9}""", "timer: must be 10 seconds to 3 hours; give minutes, seconds or both")]
    [TestCase("""{"minutes":5,"label":"A label of twenty-five ch."}""", "timer.label: at most 24 characters, on one line")]
    [TestCase("""{"minutes":5,"start":"now"}""", "timer.start: must be \"onArrival\" or \"manual\"")]
    [TestCase("""{"minutes":5,"warn":301}""", "timer.warn: must be whole seconds, from 5 to the timer's length")]
    [TestCase("""{"minutes":5,"chime":"yes"}""", "timer.chime: must be true or false")]
    [TestCase("""{"minutes":0,"chime":1}""", "timer: must be 10 seconds to 3 hours; give minutes, seconds or both; timer.chime: must be true or false")]
    public async Task AddSlide_WhenTheTimerIsWrong_ShouldSayWhy(string timer, string expected)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);

        var error = await ErrorAsync(agent, "add_slide", new { deck, layout = "bullets", slots = Json(BULLETS), timer = Json(timer) });

        error.ShouldBe(expected);
        (await SlidesAsync(agent, deck)).ShouldBeEmpty();
    }

    // A wrong timer on a timer slide is refused once, not also called missing.
    [Test]
    public async Task AddSlide_WhenATimerSlidesTimerIsWrong_ShouldNotAlsoCallItMissing()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);

        var error = await ErrorAsync(agent, "add_slide", new { deck, layout = "timer", slots = Json(TIMER_SLOTS), timer = Json("""{"minutes":181}""") });

        error.ShouldBe("timer.minutes: must be a whole number from 0 to 180");
    }

    [TestCase("poll", """{"question":"Ready?","options":["Yes","No"]}""", "timer: a poll slide has its own time limit; set poll.limit when you add it, or limit with update_poll")]
    [TestCase("scales", """{"question":"How ready are we?","statements":["We ship weekly"]}""", "timer: a scales slide has its own time limit; set poll.limit when you add it, or limit with update_poll")]
    [TestCase("word-cloud", """{"question":"One word?"}""", "timer: a word-cloud slide has its own time limit; set its limit slot")]
    [TestCase("image", """{"headline":"A picture","position":"right","image":{"image":"img_sample0001","alt":"A chart"}}""", "timer: an image slide with position \"right\" has no room for one; use position \"below\" or another layout")]
    [TestCase("quote", QUOTE, "timer: a quote slide can't hold one; use a layout with a headline at the top, or the timer layout")]
    public async Task AddSlide_WhenTheLayoutCannotHoldATimer_ShouldSayWhy(string layout, string slots, string expected)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);

        var error = await ErrorAsync(agent, "add_slide", new { deck, layout, slots = Json(slots), timer = Json("""{"minutes":5}""") });

        error.ShouldBe(expected);
    }

    [Test]
    public async Task AddSlide_WhenAQuizIsGivenATimer_ShouldSayWhy()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        const string Slots = """{"title":"On-call","questions":[{"question":"Who is paged?","options":["Primary","Secondary"]}]}""";

        var error = await ErrorAsync(agent, "add_slide", new { deck, layout = "quiz", slots = Json(Slots), quiz = new { correct = new[] { 1 } }, timer = Json("""{"minutes":5}""") });

        error.ShouldBe("timer: a quiz slide has its own time limit; set quiz.limit");
    }

    [TestCase("""{"headline":"Lab 2"}""", null, NEEDS_ONE)]
    [TestCase("""{"headline":"Lab 2"}""", """{"minutes":5,"label":"Lab"}""", "timer.label: a timer slide's headline is its label; leave label out")]
    public async Task AddSlide_WhenATimerSlidesTimerIsUnfit_ShouldSayWhy(string slots, string? timer, string expected)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);

        var error = await ErrorAsync(agent, "add_slide", new { deck, layout = "timer", slots = Json(slots), timer = timer is null ? (JsonElement?)null : Json(timer) });

        error.ShouldBe(expected);
    }

    [Test]
    public async Task AddSlide_WhenTheKickerIsTooLongBesideTheTimer_ShouldSayWhy()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        var slots = new { kicker = new string('W', 45), headline = "Pairs", items = new[] { "One" } };

        var error = await ErrorAsync(agent, "add_slide", new { deck, layout = "bullets", slots, timer = Json("""{"minutes":5}""") });

        error.ShouldBe("bullets.kicker: kicker: too much text to fit on one line beside the timer; shorten it");
    }

    [Test]
    public async Task AddSlides_WhenOneTimerIsBad_ShouldReportItAndStoreTheOthers()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        var slides = new object[]
        {
            new { layout = "bullets", slots = Json(BULLETS), timer = Json(FULL) },
            new { layout = "bullets", slots = Json(BULLETS), timer = Json("""{"minutes":181}""") },
            new { layout = "timer", slots = Json(TIMER_SLOTS), timer = Json("""{"minutes":5}""") },
        };

        var added = await OkAsync(agent, "add_slides", new { deck, slides });

        added.GetProperty("added").GetInt32().ShouldBe(2);
        var bad = added.GetProperty("slides")[1];
        (bad.GetProperty("index").GetInt32(), bad.GetProperty("ok").GetBoolean(), bad.GetProperty("error").GetString())
            .ShouldBe((1, false, "timer.minutes: must be a whole number from 0 to 180"));
        var stored = await SlidesAsync(agent, deck);
        stored.Select(s => s.GetProperty("timer").GetRawText()).ShouldBe([STORED_FULL, """{"seconds":300,"start":"onArrival","chime":false}"""]);
    }

    [Test]
    public async Task AddSlides_WhenATimerSlideHasNone_ShouldReportThatItNeedsOne()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);

        var added = await OkAsync(agent, "add_slides", new { deck, slides = new[] { new { layout = "timer", slots = Json(TIMER_SLOTS) } } });

        added.GetProperty("slides")[0].GetProperty("error").GetString().ShouldBe(NEEDS_ONE);
    }

    [Test]
    public void TimerLayouts_WhenListed_ShouldAllBeInTheCatalogue()
    {
        SlideTimerRules.LAYOUTS.Where(name => LayoutCatalogue.Find(name) is null).ShouldBeEmpty();
    }

    [Test]
    public async Task ToolList_WhenDescribed_ShouldTellAnAgentWhatTimerDoes()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var message = await McpWire.SendAsync(Factory, agent.Tokens.AccessToken, """{"jsonrpc":"2.0","id":7,"method":"tools/list","params":{}}""");

        var tools = message.GetProperty("result").GetProperty("tools").EnumerateArray().ToDictionary(t => t.GetProperty("name").GetString()!);
        var described = new[] { "add_slide", "update_slide" }.ToDictionary(
            name => name,
            name => tools[name].GetProperty("inputSchema").GetProperty("properties").GetProperty("timer").GetProperty("description").GetString()!);
        foreach (var timer in described.Values)
        {
            timer.ShouldContain("\"manual\"");
            timer.ShouldContain("poll.limit");
            // The layouts as the argument lists them, so each name of SlideTimerRules.LAYOUTS has to be written there.
            var listed = Regex.Replace(Regex.Match(timer, "Takes these layouts: (.*?)\\. ").Groups[1].Value, @"\([^)]*\)", "")
                .Split(", ", StringSplitOptions.TrimEntries)
                .Select(entry => entry.StartsWith("and ", StringComparison.Ordinal) ? entry[4..] : entry);
            SlideTimerRules.LAYOUTS.Except(listed).ShouldBeEmpty();
        }

        described["update_slide"].ShouldContain("null removes the timer; leave timer out to keep the slide's own");
        described["add_slide"].ShouldContain("Leave it out or send null for none.");
        tools["add_slides"].GetProperty("description").GetString()!.ShouldContain("timer");
    }

    private static JsonElement Json(string text)
    {
        using var document = JsonDocument.Parse(text);
        return document.RootElement.Clone();
    }

    private static async Task<(string Deck, long Revision)> TimedAsync(McpTestClient agent, string layout, string slots, string timer)
    {
        var deck = await DeckSeed.CreateDeckAsync(agent);
        var added = await OkAsync(agent, "add_slide", new { deck, layout, slots = Json(slots), timer = Json(timer) });
        return (deck, added.GetProperty("revision").GetInt64());
    }

    // get_deck's timer of the first slide as JSON text, or null when the slide has none.
    private static async Task<string?> TimerAsync(McpTestClient agent, string deck)
        => (await SlidesAsync(agent, deck))[0].TryGetProperty("timer", out var timer) ? timer.GetRawText() : null;
}

using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Rendering;
using SlideWorks.WebApi.Features.Previews;
using SlideWorks.WebApi.Features.Previews.Mcp;
using SlideWorks.WebApi.Features.Previews.Store;
using SlideWorks.WebApi.Features.Render;
using SlideWorks.WebApi.Features.Render.Draft;
using SlideWorks.WebApi.Features.Templates;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;
using static SlideWorks.WebApi.Tests.Slides.SlideCalls;

namespace SlideWorks.WebApi.Tests.Render;

// A timer on a slide that isn't saved yet: validate_slide, the draft page's slides and the hash of a slide's picture.
[TestFixture]
[CancelAfter(60000)]
public class DraftTimerTests : ApiTestFixture
{
    private const string BULLETS = """{"headline":"Write the check before the agent runs","items":["Pairs"]}""";
    private const string TIMED = """{"layout":"bullets","slots":{"headline":"Write the check before the agent runs","items":["Pairs"]},"timer":{"minutes":25,"label":"Lab 1"}}""";
    private const string UNTIMED = """{"layout":"bullets","slots":{"headline":"Write the check before the agent runs","items":["Pairs"]}}""";
    private const string TIMER_SLOTS = """{"headline":"Lab 2"}""";
    private const string NEEDS_ONE = "timer: a timer slide needs one, for example {\"minutes\": 5}";

    // Two lines at the full width, three beside the ring.
    private static readonly string LONG_HEADLINE = $$"""{"headline":"{{new string('W', 49)}}","items":["Pairs"]}""";

    private static readonly string TOO_LONG_BESIDE =
        "bullets.headline: headline: too much text to fit in 2 lines beside the timer (it wraps to about 3 even at the smallest size); shorten it";

    [TestCase("bullets", BULLETS, """{"minutes":25,"label":"Lab 1"}""")]
    [TestCase("timer", TIMER_SLOTS, """{"seconds":90}""")]
    [TestCase("bullets", BULLETS, "null")]
    public async Task ValidateSlide_WhenTheTimerIsGood_ShouldSayItFits(string layout, string slots, string timer)
    {
        var result = await ValidateAsync(layout, slots, timer);

        result.GetProperty("ok").GetBoolean().ShouldBeTrue(result.GetRawText());
    }

    [TestCase("bullets", BULLETS, """{"minutes":181}""", "timer.minutes: must be a whole number from 0 to 180")]
    [TestCase("bullets", BULLETS, "\"25 min\"", "timer: must be an object such as {\"minutes\": 25, \"label\": \"Lab 1\"}, or null for none")]
    [TestCase("quote", """{"quote":"Ship it.","attribution":"Sam Rivera"}""", """{"minutes":5}""", "timer: a quote slide can't hold one; use a layout with a headline at the top, or the timer layout")]
    [TestCase("timer", TIMER_SLOTS, "null", NEEDS_ONE)]
    public async Task ValidateSlide_WhenTheTimerIsWrongOrMissing_ShouldSayWhy(string layout, string slots, string timer, string expected)
    {
        var result = await ValidateAsync(layout, slots, timer);

        result.GetProperty("ok").GetBoolean().ShouldBeFalse(result.GetRawText());
        result.GetProperty("error").GetString().ShouldBe(expected);
    }

    [Test]
    public async Task ValidateSlide_WhenTheHeadlineFitsOnlyWithoutATimer_ShouldRefuseOnlyWithOne()
    {
        var without = await ValidateAsync("bullets", LONG_HEADLINE, "null");
        var with = await ValidateAsync("bullets", LONG_HEADLINE, """{"minutes":5}""");

        without.GetProperty("ok").GetBoolean().ShouldBeTrue(without.GetRawText());
        with.GetProperty("ok").GetBoolean().ShouldBeFalse(with.GetRawText());
        with.GetProperty("error").GetString().ShouldBe(TOO_LONG_BESIDE);
        with.GetProperty("fit").GetArrayLength().ShouldBeGreaterThan(0);
    }

    [Test]
    public async Task Draft_WhenASlideHasATimer_ShouldGiveItToTheDraftPage()
    {
        const string CLOCK = """{"layout":"timer","slots":{"headline":"Lab 2"},"Timer":{"seconds":90,"start":"manual","chime":true}}""";

        var body = await DraftAsync(TIMED, CLOCK, UNTIMED);

        body.GetProperty("refused").GetArrayLength().ShouldBe(0, body.GetRawText());
        var slides = body.GetProperty("view").GetProperty("slides").EnumerateArray().ToList();
        slides[0].GetProperty("timer").GetRawText().ShouldBe("""{"key":"","limitMs":1500000,"warnMs":60000,"label":"Lab 1","chime":false,"start":"onArrival"}""");
        slides[1].GetProperty("timer").GetRawText().ShouldBe("""{"key":"","limitMs":90000,"warnMs":10000,"label":"Lab 2","chime":true,"start":"manual"}""");
        slides[2].TryGetProperty("timer", out _).ShouldBeFalse();
    }

    [Test]
    public async Task Draft_WhenATimerIsUnfit_ShouldRefuseThatSlideAlone()
    {
        var quote = """{"layout":"quote","slots":{"quote":"Ship it.","attribution":"Sam Rivera"},"timer":{"minutes":5}}""";
        var custom = """{"layout":"agenda","slots":{},"timer":{"minutes":5}}""";

        var body = await DraftAsync(
            UNTIMED,
            """{"layout":"bullets","slots":{"headline":"Lab 1","items":["Pairs"]},"timer":{"Minutes":5}}""",
            $$$"""{"layout":"bullets","slots":{{{LONG_HEADLINE}}},"timer":{"minutes":5}}""",
            """{"layout":"timer","slots":{"headline":"Lab 2"}}""",
            quote,
            custom);

        body.GetProperty("view").GetProperty("slides").GetArrayLength().ShouldBe(1, body.GetRawText());
        var refused = body.GetProperty("refused").EnumerateArray().Select(r => r.GetProperty("error").GetString()!).ToList();
        refused[0].ShouldStartWith("timer.Minutes: unknown field (known: ", Case.Sensitive);
        refused[1].ShouldBe(TOO_LONG_BESIDE);
        refused[2].ShouldBe(NEEDS_ONE);
        refused[3].ShouldStartWith("timer: a quote slide can't hold one", Case.Sensitive);
        refused[4].ShouldStartWith("layout: ", Case.Sensitive);
    }

    // preview_deck sends a saved or local file's text as it is, so a slide's text is what its hash is made of.
    [Test]
    public void Hash_WhenTheTimerChanges_ShouldDifferAndTheOtherSlidesShouldNot()
    {
        var before = Hashes($"[{UNTIMED},{TIMED}]");

        var after = Hashes($"[{UNTIMED},{TIMED.Replace("\"minutes\":25", "\"minutes\":20", StringComparison.Ordinal)}]");

        after[0].ShouldBe(before[0]);
        after[1].ShouldNotBe(before[1]);
    }

    // try_page writes each slide out again from what it read. A picture drawn before timers existed is kept only while that
    // text is what it was, so it is spelled out here.
    [TestCase("""{"layout":"quote","slots":{"quote":"Ship it","attribution":"Sam Rivera"}}""")]
    [TestCase("""{"layout":"quote","slots":{"quote":"Ship it","attribution":"Sam Rivera"},"timer":null}""")]
    public async Task TryPage_WhenASlideHasNoTimer_ShouldSendItAsBefore(string slide)
    {
        var sent = await SentAsync(slide);

        sent.ShouldBe("""[{"layout":"quote","slots":{"quote":"Ship it","attribution":"Sam Rivera"},"part":null,"notes":null,"deep_dive":null,"surface":null}]""");
    }

    [Test]
    public async Task TryPage_WhenASlidesTimerChanges_ShouldSendItAndChangeTheHash()
    {
        var sent = await SentAsync(TIMED);
        var changed = await SentAsync(TIMED.Replace("\"minutes\":25", "\"minutes\":20", StringComparison.Ordinal));

        using var document = JsonDocument.Parse(sent);
        document.RootElement[0].GetProperty("timer").GetProperty("label").GetString().ShouldBe("Lab 1");
        Hashes(changed)[0].ShouldNotBe(Hashes(sent)[0]);
    }

    private async Task<string> SentAsync(string slide)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var template = await scope.ServiceProvider.GetRequiredService<ITemplates>().FindAsync("talk", null, CancellationToken.None);
        using var document = JsonDocument.Parse(slide);
        return (await SentPageSlides.CheckAsync(template!, "Q3 roadmap", [document.RootElement])).Json;
    }

    private static IReadOnlyList<string> Hashes(string json)
    {
        using var document = JsonDocument.Parse(json);
        var slides = Enumerable.Range(1, document.RootElement.GetArrayLength()).Select(number => new SentSlide(number, "bullets", "Lab", null, null)).ToList();
        return SlideHash.Of(new PreviewSlides("Q3 roadmap", "talk", 0, "Talk", json, slides), new Dictionary<string, PreviewImage>());
    }

    private async Task<JsonElement> ValidateAsync(string layout, string slots, string timer)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        var result = await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, "validate_slide", $$"""{"deck":"{{deck}}","layout":"{{layout}}","slots":{{slots}},"timer":{{timer}}}""");
        return result.GetProperty("structuredContent");
    }

    private async Task<JsonElement> DraftAsync(params string[] slides)
    {
        using var headless = ClientFor(TestUser.Anonymous);
        var body = $$"""{"template":"talk","version":0,"title":"Q3 roadmap","slides":[{{string.Join(',', slides)}}],"images":[]}""";
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/render/draft") { Content = new StringContent(body, Encoding.UTF8, "application/json") };
        request.Headers.Add(RenderController.TOKEN_HEADER, Factory.Services.GetRequiredService<IRenderTokens>().Issue(DraftSubject.Of("talk", 0), RenderPurpose.Draft));
        using var response = await headless.SendAsync(request);
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }
}

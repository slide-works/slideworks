using System.Text.Json;
using System.Text.Json.Nodes;
using SlideWorks.Core.Slides;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Slides;

// The code layout through the MCP tools: what an agent sends is what it gets back, spaces and all, and every refusal
// leaves the deck as it was.
[TestFixture]
[CancelAfter(60000)]
public class CodeSlideTests : ApiTestFixture
{
    private const string CODE = "public int Total()\n{\n    var sum = 0;\n\n        return sum;\n}";

    [Test]
    public async Task AddSlide_WhenCodeHasLeadingSpacesAndABlankLine_ShouldReturnItUnchangedFromGetDeck()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);

        var added = await DeckSeed.AddSlideAsync(agent, deck, "code", Slots(CODE));

        added.GetProperty("steps").GetInt32().ShouldBe(0);
        var slide = (await SlideCalls.SlidesAsync(agent, deck)).Single();
        slide.GetProperty("layout").GetString().ShouldBe("code");
        slide.GetProperty("slots").GetProperty("code").GetProperty("text").GetString().ShouldBe(CODE);
    }

    [Test]
    public async Task UpdateSlide_WhenCodeChangesWithLeadingSpaces_ShouldKeepThemAfterTheUpdate()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        var added = await DeckSeed.AddSlideAsync(agent, deck, "code", Slots(CODE));
        const string CHANGED = "  indented();\n\n    deeper();";

        await SlideCalls.UpdateAsync(agent, deck, 1, added.GetProperty("revision").GetInt64(), Slots(CHANGED));

        var slide = (await SlideCalls.SlidesAsync(agent, deck)).Single();
        slide.GetProperty("slots").GetProperty("code").GetProperty("text").GetString().ShouldBe(CHANGED);
    }

    [Test]
    public async Task AddSlide_WhenFocusRangesAndOneByOne_ShouldCountOneStepPerRange()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        var slots = JsonNode.Parse(Slots(CODE))!;
        slots["focus"] = JsonNode.Parse("""[{ "from": 1, "to": 2 }, { "from": 5, "to": 5 }]""");
        slots["reveal"] = "one-by-one";

        var added = await DeckSeed.AddSlideAsync(agent, deck, "code", slots.ToJsonString());

        added.GetProperty("steps").GetInt32().ShouldBe(2);
    }

    [Test]
    public async Task AddSlide_WhenATab_ShouldRefuseAndAddNothing()
    {
        var (error, slides) = await RefusedAsync("a\n\tb");

        error.ShouldBe("code.code.text: use spaces, not tabs");
        slides.ShouldBeEmpty();
    }

    [Test]
    public async Task AddSlide_WhenWindowsLineBreaks_ShouldRefuseAndAddNothing()
    {
        var (error, slides) = await RefusedAsync("a\r\nb");

        error.ShouldBe("code.code.text: use \\n for a line break");
        slides.ShouldBeEmpty();
    }

    [Test]
    public async Task AddSlide_WhenANulCharacter_ShouldRefuseAndAddNothing()
    {
        var (error, slides) = await RefusedAsync("a\u0000b");

        error.ShouldBe("code.code.text: control characters are not allowed");
        slides.ShouldBeEmpty();
    }

    [Test]
    public async Task AddSlide_WhenAThirteenthLine_ShouldRefuseAndAddNothing()
    {
        var (error, slides) = await RefusedAsync(string.Join('\n', Enumerable.Repeat("x", 13)));

        error.ShouldBe("code.code.text: at most 12 lines (got 13)");
        slides.ShouldBeEmpty();
    }

    [Test]
    public async Task AddSlide_WhenALineOf111Characters_ShouldRefuseWithTheFitSentenceAndWhen110ShouldAccept()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await DeckSeed.AddSlideAsync(agent, deck, "code", Slots(new string('x', 110)));

        var error = await Add(agent, deck, Slots(new string('x', 111)));

        error.ShouldBe("code.code.text: too much code to read from the back of a room: 1 lines, longest 111 characters. Cut it to the lines that make the point");
        (await SlideCalls.SlidesAsync(agent, deck)).Count.ShouldBe(1);
    }

    [Test]
    public async Task AddSlide_WhenFocusLineIsPastTheEnd_ShouldRefuseAndAddNothing()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        var slots = JsonNode.Parse(Slots(string.Join('\n', Enumerable.Repeat("x", 8))))!;
        slots["focus"] = JsonNode.Parse("""[{ "from": 9, "to": 9 }]""");

        var error = await Add(agent, deck, slots.ToJsonString());

        error.ShouldContain("code.focus[0].to: at most 8 (the number of lines)");
        (await SlideCalls.SlidesAsync(agent, deck)).ShouldBeEmpty();
    }

    [Test]
    public async Task AddSlide_WhenFocusWithAfter_ShouldRefuseAndAddNothing()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        var slots = JsonNode.Parse(Slots("a\nb"))!;
        slots["after"] = new JsonObject { ["text"] = "a", ["language"] = "csharp" };
        slots["focus"] = JsonNode.Parse("""[{ "from": 1, "to": 1 }]""");

        var error = await Add(agent, deck, slots.ToJsonString());

        error.ShouldBe("code.focus: not allowed with after");
        (await SlideCalls.SlidesAsync(agent, deck)).ShouldBeEmpty();
    }

    [Test]
    public async Task AddSlide_WhenOnTheRawWire_ShouldAnswerWithAnObjectNamingSlideAndSteps()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        var arguments = new JsonObject { ["deck"] = deck, ["layout"] = "code", ["slots"] = JsonNode.Parse(Slots(CODE)) };

        var result = await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, "add_slide", arguments.ToJsonString());

        result.TryGetProperty("isError", out _).ShouldBeFalse(result.GetRawText());
        var structured = result.GetProperty("structuredContent");
        structured.ValueKind.ShouldBe(JsonValueKind.Object);
        structured.GetProperty("slide").GetInt32().ShouldBe(1);
        structured.GetProperty("steps").GetInt32().ShouldBe(0);
    }

    [Test]
    public async Task ListLayouts_WhenCompact_ShouldDescribeCodeAsACodeSlotWithItsLength()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var compact = await SlideCalls.OkAsync(agent, "list_layouts", new { detail = "compact" });

        var layout = compact.GetProperty("layouts").EnumerateArray().Single(l => l.GetProperty("name").GetString() == "code");
        var code = layout.GetProperty("slots").EnumerateArray().Single(s => s.GetProperty("name").GetString() == "code");
        var text = code.GetProperty("slots").EnumerateArray().Single(s => s.GetProperty("name").GetString() == "text");
        text.GetProperty("kind").GetString().ShouldBe("code");
        text.GetProperty("max").GetInt32().ShouldBeGreaterThan(0);
        LayoutCatalogue.LayoutNames[^1].ShouldBe("code");
    }

    // The refusal for adding the code, and the slides the deck holds after it.
    private async Task<(string Error, IReadOnlyList<JsonElement> Slides)> RefusedAsync(string code)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);

        var error = await Add(agent, deck, Slots(code));

        return (error, await SlideCalls.SlidesAsync(agent, deck));
    }

    private static string Slots(string code) =>
        new JsonObject
        {
            ["headline"] = "One pass instead of a loop",
            ["code"] = new JsonObject { ["text"] = code, ["language"] = "csharp", ["file"] = "Total.cs" },
        }.ToJsonString();

    private static async Task<string> Add(McpTestClient agent, string deck, string slotsJson)
    {
        using var slots = JsonDocument.Parse(slotsJson);
        return await SlideCalls.ErrorAsync(agent, "add_slide", new { deck, layout = "code", slots = slots.RootElement });
    }
}

using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.WebApi.Features.Feedback.Mcp;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Feedback.Mcp;

// get_feedback and answer_feedback (SW-2070, SW-2084): the agent's read of a deck's feedback and its write path back,
// gated on edit access (CanCommentAsync is person-only, so an agent reaches these through CanEditAsync instead, the
// same shape as get_questions/update_qa). Both tools are called over the raw JSON-RPC wire at least once (house
// rule), since that's the only way to verify the response is a JSON object and never an array.
[TestFixture]
public class FeedbackMcpWireTests : ApiTestFixture
{
    [Test]
    public async Task GetFeedback_OnTheWire_ShouldGiveOnlyApprovedTextAndCountTheWaiting()
    {
        var deck = await SeedDeckWithSlideAsync();
        await SharingApi.PutOkAsync(Client, deck, "named", TestUser.Alex.Email);
        using var alex = ClientFor(TestUser.Alex);
        await PostOkAsync(Client, deck, new { slide = 1, body = "Looks great." }); // owner: auto-approved
        Clock.Advance(TimeSpan.FromSeconds(1)); // distinct CreatedAt per thread, so oldest-first order is unambiguous
        await PostOkAsync(alex, deck, new { slide = 1, body = "What about contrast?" }); // named viewer: pending
        Clock.Advance(TimeSpan.FromSeconds(1));
        var toReject = await PostOkAsync(alex, deck, new { slide = 1, body = "Rename this slide." });
        await PostOkAsync(Client, deck, "reject", CommentId(toReject, 0, 2), new { reason = "Out of scope" });

        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var result = await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, "get_feedback", $$"""{"deck":"{{deck}}"}""");
        var text = McpWire.TextOf(result);
        (result.TryGetProperty("isError", out var isError) && isError.GetBoolean()).ShouldBeFalse(text);
        using var document = JsonDocument.Parse(text);
        var slide = document.RootElement.GetProperty("slides")[0];

        document.RootElement.GetProperty("waitingForApproval").GetInt32().ShouldBe(1);
        slide.GetProperty("slide").GetInt32().ShouldBe(1);
        slide.GetProperty("threads").EnumerateArray().Select(t => t.GetProperty("body").GetString()).ShouldBe(["Looks great."]);
        text.ShouldNotContain("What about contrast?");
        text.ShouldNotContain("Rename this slide.");
    }

    [Test]
    public async Task GetFeedback_WhenAWaitingCommentIsApproved_ShouldThenGiveItsText()
    {
        var deck = await SeedDeckWithSlideAsync();
        await SharingApi.PutOkAsync(Client, deck, "named", TestUser.Alex.Email);
        using var alex = ClientFor(TestUser.Alex);
        var waiting = await PostOkAsync(alex, deck, new { slide = 1, body = "What about contrast?" });
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var (_, before) = await agent.CallToolAsync("get_feedback", new { deck });
        await PostOkAsync(Client, deck, "approve", CommentId(waiting, 0, 0), null);
        var (_, after) = await agent.CallToolAsync("get_feedback", new { deck });

        before.GetProperty("waitingForApproval").GetInt32().ShouldBe(1);
        before.GetProperty("slides").GetArrayLength().ShouldBe(0);
        after.GetProperty("waitingForApproval").GetInt32().ShouldBe(0);
        after.GetProperty("slides")[0].GetProperty("threads")[0].GetProperty("body").GetString().ShouldBe("What about contrast?");
    }

    [Test]
    public async Task GetFeedback_WhenCallerCannotEdit_ShouldReturn404OnTheWire()
    {
        var deck = await SeedDeckWithSlideAsync();
        await SharingApi.PutOkAsync(Client, deck, "named", TestUser.Alex.Email); // read-only

        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Alex);
        var result = await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, "get_feedback", $$"""{"deck":"{{deck}}"}""");

        result.GetProperty("isError").GetBoolean().ShouldBeTrue();
        McpWire.TextOf(result).ShouldBe("Deck not found");
    }

    [Test]
    public async Task GetFeedback_WithSlide_ShouldReturnOnlyThatSlide()
    {
        var deck = await SeedDeckWithSlideAsync();
        await DeckSeed.AddSlideAsync(await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam), deck, "bullets", """{ "headline": "Second", "items": ["A", "B"] }""");
        await PostOkAsync(Client, deck, new { slide = 1, body = "On slide one." });
        await PostOkAsync(Client, deck, new { slide = 2, body = "On slide two." });

        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var (isError, json) = await agent.CallToolAsync("get_feedback", new { deck, slide = 2 });

        isError.ShouldBeFalse(json.ToString());
        var slides = json.GetProperty("slides");
        slides.GetArrayLength().ShouldBe(1);
        slides[0].GetProperty("slide").GetInt32().ShouldBe(2);
    }

    [Test]
    public async Task AnswerFeedback_OnTheWire_ShouldApplyAChangeAndRefuseAPendingOne()
    {
        var deck = await SeedDeckWithSlideAsync();
        await SharingApi.PutOkAsync(Client, deck, "named", TestUser.Alex.Email);
        using var alex = ClientFor(TestUser.Alex);
        var created = await PostOkAsync(Client, deck, new { slide = 1, body = "Can we make this chart bigger?" }); // owner: auto-approved
        var commentId = CommentId(created, 0, 0).GetString()!;
        Clock.Advance(TimeSpan.FromSeconds(1)); // distinct CreatedAt per thread, so oldest-first order is unambiguous
        var pending = await PostOkAsync(alex, deck, new { slide = 1, body = "Pending one." }); // named viewer: pending
        var pendingId = CommentId(pending, 0, 1).GetString()!;

        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var argumentsJson = $$"""{"deck":"{{deck}}","entries":[{"comment":"{{commentId}}","changed":true,"reply":"Bumped the chart up."},{"comment":"{{pendingId}}","changed":false,"reply":"Can't act on this yet."}]}""";
        var result = await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, "answer_feedback", argumentsJson);
        var text = McpWire.TextOf(result);
        (result.TryGetProperty("isError", out var isError) && isError.GetBoolean()).ShouldBeFalse(text);

        using var document = JsonDocument.Parse(text);
        document.RootElement.ValueKind.ShouldBe(JsonValueKind.Object); // the house rule this test exists for: never an array on the wire
        var outcomes = document.RootElement.GetProperty("outcomes");
        outcomes.ValueKind.ShouldBe(JsonValueKind.Array);
        outcomes[0].GetProperty("comment").GetString().ShouldBe(commentId);
        outcomes[0].GetProperty("applied").GetBoolean().ShouldBeTrue();
        outcomes[1].GetProperty("applied").GetBoolean().ShouldBeFalse();
        outcomes[1].GetProperty("reason").GetString().ShouldBe(AnswerFeedbackTool.NOT_APPROVED);

        var read = await GetOkAsync(Client, deck);
        read.GetProperty("slides")[0].GetProperty("threads")[0].GetProperty("resolved").GetBoolean().ShouldBeTrue();
    }

    [Test]
    public async Task AnswerFeedback_WhenChangedTrue_ShouldResolveAndPostAnAgentReply()
    {
        var deck = await SeedDeckWithSlideAsync();
        var created = await PostOkAsync(Client, deck, new { slide = 1, body = "Can we make this chart bigger?" });
        var commentId = CommentId(created, 0, 0).GetString()!;

        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var (isError, json) = await agent.CallToolAsync("answer_feedback", new { deck, entries = new[] { new { comment = commentId, changed = true, reply = "Bumped the chart up." } } });

        isError.ShouldBeFalse(json.ToString());
        var outcome = json.GetProperty("outcomes")[0];
        outcome.GetProperty("comment").GetString().ShouldBe(commentId);
        outcome.GetProperty("applied").GetBoolean().ShouldBeTrue();

        var read = await GetOkAsync(Client, deck);
        var thread = read.GetProperty("slides")[0].GetProperty("threads")[0];
        thread.GetProperty("resolved").GetBoolean().ShouldBeTrue();
        var reply = thread.GetProperty("replies")[0];
        reply.GetProperty("byAgent").GetBoolean().ShouldBeTrue();
        reply.GetProperty("body").GetString().ShouldBe("Bumped the chart up.");
    }

    [Test]
    public async Task AnswerFeedback_WhenChangedFalse_ShouldReplyAndLeaveItOpen()
    {
        var deck = await SeedDeckWithSlideAsync();
        var created = await PostOkAsync(Client, deck, new { slide = 1, body = "Can we make this chart bigger?" });
        var commentId = CommentId(created, 0, 0).GetString()!;

        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var (isError, json) = await agent.CallToolAsync("answer_feedback", new { deck, entries = new[] { new { comment = commentId, changed = false, reply = "Not doing this one; the size is intentional." } } });

        isError.ShouldBeFalse(json.ToString());
        json.GetProperty("outcomes")[0].GetProperty("applied").GetBoolean().ShouldBeTrue();
        var read = await GetOkAsync(Client, deck);
        var thread = read.GetProperty("slides")[0].GetProperty("threads")[0];
        thread.GetProperty("resolved").GetBoolean().ShouldBeFalse();
        thread.GetProperty("replies")[0].GetProperty("byAgent").GetBoolean().ShouldBeTrue();
    }

    [Test]
    public async Task AnswerFeedback_WhenPendingOrRejected_ShouldRefuseWithTheExactReason()
    {
        var deck = await SeedDeckWithSlideAsync();
        await SharingApi.PutOkAsync(Client, deck, "named", TestUser.Alex.Email);
        using var alex = ClientFor(TestUser.Alex);
        var pending = await PostOkAsync(alex, deck, new { slide = 1, body = "Pending one." });
        var pendingId = CommentId(pending, 0, 0).GetString()!;
        Clock.Advance(TimeSpan.FromSeconds(1)); // distinct CreatedAt per thread, so oldest-first order is unambiguous
        var toReject = await PostOkAsync(alex, deck, new { slide = 1, body = "Rejected one." });
        var rejectedId = CommentId(toReject, 0, 1).GetString()!;
        await PostOkAsync(Client, deck, "reject", CommentId(toReject, 0, 1), new { reason = "Not relevant" });

        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var (isError, json) = await agent.CallToolAsync(
            "answer_feedback",
            new
            {
                deck,
                entries = new[]
                {
                    new { comment = pendingId, changed = false, reply = "Can't act on this yet." },
                    new { comment = rejectedId, changed = false, reply = "Can't act on this." },
                },
            });

        isError.ShouldBeFalse(json.ToString());
        var outcomes = json.GetProperty("outcomes").EnumerateArray().ToList();
        outcomes[0].GetProperty("applied").GetBoolean().ShouldBeFalse();
        outcomes[0].GetProperty("reason").GetString().ShouldBe(AnswerFeedbackTool.NOT_APPROVED);
        outcomes[1].GetProperty("applied").GetBoolean().ShouldBeFalse();
        outcomes[1].GetProperty("reason").GetString().ShouldBe(AnswerFeedbackTool.REJECTED);
    }

    [Test]
    public async Task AnswerFeedback_WhenOneEntryIsNotOnTheDeck_ShouldRefuseItAloneAndStillApplyTheOthers()
    {
        var deck = await SeedDeckWithSlideAsync();
        var created = await PostOkAsync(Client, deck, new { slide = 1, body = "A real comment." });
        var commentId = CommentId(created, 0, 0).GetString()!;
        var unknownId = Guid.NewGuid().ToString();

        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var (isError, json) = await agent.CallToolAsync(
            "answer_feedback",
            new
            {
                deck,
                entries = new[]
                {
                    new { comment = unknownId, changed = false, reply = "N/A" },
                    new { comment = commentId, changed = true, reply = "Fixed it." },
                },
            });

        isError.ShouldBeFalse(json.ToString());
        var outcomes = json.GetProperty("outcomes").EnumerateArray().ToList();
        outcomes[0].GetProperty("applied").GetBoolean().ShouldBeFalse();
        outcomes[0].GetProperty("reason").GetString().ShouldBe(AnswerFeedbackTool.NOT_ON_DECK);
        outcomes[1].GetProperty("applied").GetBoolean().ShouldBeTrue();

        var read = await GetOkAsync(Client, deck);
        read.GetProperty("slides")[0].GetProperty("threads")[0].GetProperty("resolved").GetBoolean().ShouldBeTrue();
    }

    [Test]
    public async Task AnswerFeedback_WhenCommentBelongsToAnotherDeck_ShouldRefuseItAsNotOnThisDeck()
    {
        var deckA = await SeedDeckWithSlideAsync();
        var deckB = await SeedDeckWithSlideAsync();
        var created = await PostOkAsync(Client, deckA, new { slide = 1, body = "On deck A." });
        var commentId = CommentId(created, 0, 0).GetString()!;

        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var (isError, json) = await agent.CallToolAsync("answer_feedback", new { deck = deckB, entries = new[] { new { comment = commentId, changed = false, reply = "N/A" } } });

        isError.ShouldBeFalse(json.ToString());
        json.GetProperty("outcomes")[0].GetProperty("reason").GetString().ShouldBe(AnswerFeedbackTool.NOT_ON_DECK);
    }

    [Test]
    public async Task AnswerFeedback_WhenCallerCannotEdit_ShouldReturn404()
    {
        var deck = await SeedDeckWithSlideAsync();
        await SharingApi.PutOkAsync(Client, deck, "named", TestUser.Alex.Email); // read-only

        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Alex);
        var (isError, json) = await agent.CallToolAsync("answer_feedback", new { deck, entries = Array.Empty<object>() });

        isError.ShouldBeTrue();
        json.ToString().ShouldBe("Deck not found");
    }

    private async Task<string> SeedDeckWithSlideAsync()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await DeckSeed.AddSlideAsync(agent, deck, "bullets", """{ "headline": "Why", "items": ["One", "Two"] }""");
        return deck;
    }

    private static JsonElement CommentId(JsonElement view, int slideIndex, int threadIndex)
        => view.GetProperty("slides")[slideIndex].GetProperty("threads")[threadIndex].GetProperty("id");

    private static Task<JsonElement> PostOkAsync(HttpClient client, string deck, object body)
        => PostPathOkAsync(client, $"/api/decks/{deck}/feedback", body);

    private static Task<JsonElement> PostOkAsync(HttpClient client, string deck, string action, JsonElement commentId, object? body)
        => PostPathOkAsync(client, $"/api/decks/{deck}/feedback/{commentId.GetString()}/{action}", body ?? new { });

    private static async Task<JsonElement> PostPathOkAsync(HttpClient client, string path, object body)
    {
        var response = await client.PostAsJsonAsync(path, body);
        var text = await response.Content.ReadAsStringAsync();
        response.StatusCode.ShouldBe(HttpStatusCode.OK, text);
        return JsonDocument.Parse(text).RootElement.Clone();
    }

    private static async Task<JsonElement> GetOkAsync(HttpClient client, string deck)
    {
        var response = await client.GetAsync($"/api/decks/{deck}/feedback");
        var text = await response.Content.ReadAsStringAsync();
        response.StatusCode.ShouldBe(HttpStatusCode.OK, text);
        return JsonDocument.Parse(text).RootElement.Clone();
    }
}

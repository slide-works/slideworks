using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Feedback;

// The feedback routes (SW-2070), now over the real EF-backed FeedbackCommands/FeedbackReader (SW-2082): who may call
// GET/POST (CanCommentAsync; approve/reject also need CanEditAsync), that every gate failure and every unknown/wrong-
// deck commentId answers 404 never 403, that a write's response matches the GET shape, that a create is visible to a
// read right after it (now persisted, not just within one process's lifetime), and that D4 (auto-approve only when the
// author can edit) and D7 (hide feedback with its deleted slide) hold.
[TestFixture]
public class FeedbackRoutesTests : ApiTestFixture
{
    [Test]
    public async Task Get_WhenCallerCanComment_ShouldMatchTheContractShape()
    {
        var deck = await SeedDeckWithSlideAsync();
        var created = await PostOkAsync(Client, deck, new { slide = 1, body = "Can we make this chart bigger?" });
        var commentId = CommentId(created, 0);
        await PostOkAsync(Client, deck, "reply", commentId, new { body = "Good catch, bumping it up." });

        var response = await Client.GetAsync($"/api/decks/{deck}/feedback");
        var body = await BodyAsync(response);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        JsonShape.AssertMatches(body, "deck-feedback.json", ScreenShapes.Feedback);
        var thread = body.GetProperty("slides")[0].GetProperty("threads")[0];
        thread.GetProperty("replies")[0].GetProperty("body").GetString().ShouldBe("Good catch, bumping it up.");
    }

    [Test]
    public async Task Get_WhenCallerCannotComment_ShouldReturn404()
    {
        var deck = await SeedDeckWithSlideAsync();
        using var alex = ClientFor(TestUser.Alex);

        var response = await alex.GetAsync($"/api/decks/{deck}/feedback");

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Post_WhenOwnerCreates_ShouldAutoApproveAndBeVisibleOnTheNextRead()
    {
        var deck = await SeedDeckWithSlideAsync();

        var created = await PostOkAsync(Client, deck, new { slide = 1, body = "Nice slide." });

        var slide = created.GetProperty("slides")[0];
        slide.GetProperty("slide").GetInt32().ShouldBe(1);
        var thread = slide.GetProperty("threads")[0];
        thread.GetProperty("approvalStatus").GetString().ShouldBe("approved");
        thread.GetProperty("isMe").GetBoolean().ShouldBeTrue();
        thread.GetProperty("byAgent").GetBoolean().ShouldBeFalse();
        thread.GetProperty("resolved").GetBoolean().ShouldBeFalse();
        thread.GetProperty("rejectionReason").ValueKind.ShouldBe(JsonValueKind.Null);
        thread.GetProperty("replies").GetArrayLength().ShouldBe(0);

        // Create-then-read, within this one test run, reflects the create (the acceptance criterion for the temporary
        // in-memory store).
        var read = await GetOkAsync(Client, deck);
        read.GetProperty("slides")[0].GetProperty("threads")[0].GetProperty("id").GetString()
            .ShouldBe(thread.GetProperty("id").GetString());
    }

    [Test]
    public async Task Post_WhenNamedReadOnlyViewerCreates_ShouldStartPending()
    {
        var deck = await SeedDeckWithSlideAsync();
        await SharingApi.PutOkAsync(Client, deck, "named", TestUser.Alex.Email);
        using var alex = ClientFor(TestUser.Alex);

        var created = await PostOkAsync(alex, deck, new { slide = 1, body = "What about the axis labels?" });

        var thread = created.GetProperty("slides")[0].GetProperty("threads")[0];
        thread.GetProperty("approvalStatus").GetString().ShouldBe("pending");
        thread.GetProperty("isMe").GetBoolean().ShouldBeTrue();
    }

    [Test]
    public async Task Post_WhenBodyMissing_ShouldReturn400()
    {
        var deck = await SeedDeckWithSlideAsync();

        var response = await Client.PostAsJsonAsync($"/api/decks/{deck}/feedback", new { slide = 1, body = "   " });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await BodyAsync(response)).GetProperty("error").GetString().ShouldBe("body: required");
    }

    [Test]
    public async Task Post_WhenSlideUnknown_ShouldReturn404()
    {
        var deck = await SeedDeckWithSlideAsync();

        var response = await Client.PostAsJsonAsync($"/api/decks/{deck}/feedback", new { slide = 99, body = "Where is this?" });

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Post_WhenCallerCannotComment_ShouldReturn404()
    {
        var deck = await SeedDeckWithSlideAsync();
        using var alex = ClientFor(TestUser.Alex);

        var response = await alex.PostAsJsonAsync($"/api/decks/{deck}/feedback", new { slide = 1, body = "Hello" });

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Reply_ShouldAlwaysBeApprovedAndRefuseAReplyToAReply()
    {
        var deck = await SeedDeckWithSlideAsync();
        await SharingApi.PutOkAsync(Client, deck, "named", TestUser.Alex.Email);
        using var alex = ClientFor(TestUser.Alex);
        var created = await PostOkAsync(alex, deck, new { slide = 1, body = "What about the axis labels?" });
        var commentId = CommentId(created, 0);

        var replied = await PostOkAsync(Client, deck, "reply", commentId, new { body = "Fixed." });

        var thread = replied.GetProperty("slides")[0].GetProperty("threads")[0];
        thread.GetProperty("approvalStatus").GetString().ShouldBe("pending"); // the reply never changes the parent's own status
        var reply = thread.GetProperty("replies")[0];
        reply.GetProperty("isMe").GetBoolean().ShouldBeTrue();
        reply.GetProperty("atLabel").GetString().ShouldNotBeNullOrEmpty();

        var replyId = reply.GetProperty("id").GetString()!;
        var response = await Client.PostAsJsonAsync($"/api/decks/{deck}/feedback/{replyId}/reply", new { body = "Can't reply to a reply." });
        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Reply_WhenBodyMissing_ShouldReturn400()
    {
        var deck = await SeedDeckWithSlideAsync();
        var created = await PostOkAsync(Client, deck, new { slide = 1, body = "Nice slide." });
        var commentId = CommentId(created, 0);

        var response = await Client.PostAsJsonAsync($"/api/decks/{deck}/feedback/{commentId}/reply", new { body = (string?)null });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [Test]
    public async Task ApproveAndReject_RequireEditAccessAndAreMutuallyExclusive()
    {
        var deck = await SeedDeckWithSlideAsync();
        await SharingApi.PutOkAsync(Client, deck, "named", TestUser.Alex.Email); // read-only
        using var alex = ClientFor(TestUser.Alex);
        var created = await PostOkAsync(alex, deck, new { slide = 1, body = "What about the axis labels?" });
        var commentId = CommentId(created, 0);

        // A read-only viewer cannot approve, even their own comment.
        var forbidden = await alex.PostAsync($"/api/decks/{deck}/feedback/{commentId}/approve", null);
        forbidden.StatusCode.ShouldBe(HttpStatusCode.NotFound);

        var approved = await PostOkAsync(Client, deck, "approve", commentId, null);
        var approvedThread = approved.GetProperty("slides")[0].GetProperty("threads")[0];
        approvedThread.GetProperty("approvalStatus").GetString().ShouldBe("approved");
        approvedThread.GetProperty("rejectionReason").ValueKind.ShouldBe(JsonValueKind.Null);

        var rejected = await PostOkAsync(Client, deck, "reject", commentId, new { reason = "Not relevant to this deck" });
        var rejectedThread = rejected.GetProperty("slides")[0].GetProperty("threads")[0];
        rejectedThread.GetProperty("approvalStatus").GetString().ShouldBe("rejected");
        rejectedThread.GetProperty("rejectionReason").GetString().ShouldBe("Not relevant to this deck");

        // Approving again clears the rejection.
        var reapproved = await PostOkAsync(Client, deck, "approve", commentId, null);
        var reapprovedThread = reapproved.GetProperty("slides")[0].GetProperty("threads")[0];
        reapprovedThread.GetProperty("approvalStatus").GetString().ShouldBe("approved");
        reapprovedThread.GetProperty("rejectionReason").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public async Task Reject_WhenReasonIsBlank_ShouldStoreNull()
    {
        var deck = await SeedDeckWithSlideAsync();
        var created = await PostOkAsync(Client, deck, new { slide = 1, body = "Nice slide." });
        var commentId = CommentId(created, 0);

        var rejected = await PostOkAsync(Client, deck, "reject", commentId, new { reason = "   " });

        rejected.GetProperty("slides")[0].GetProperty("threads")[0].GetProperty("rejectionReason").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [TestCase("reply", /* body */ "Hello")]
    [TestCase("approve", null)]
    [TestCase("reject", null)]
    [TestCase("reopen", null)]
    public async Task Action_WhenCommentIdIsUnknown_ShouldReturn404(string action, string? body)
    {
        var deck = await SeedDeckWithSlideAsync();

        object payload = body is null ? new { } : new { body };
        var response = await Client.PostAsJsonAsync($"/api/decks/{deck}/feedback/{Guid.NewGuid()}/{action}", payload);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [TestCase("reply", /* body */ "Hello")]
    [TestCase("approve", null)]
    [TestCase("reject", null)]
    [TestCase("reopen", null)]
    public async Task Action_WhenCommentIdBelongsToAnotherDeck_ShouldReturn404(string action, string? body)
    {
        var deckA = await SeedDeckWithSlideAsync();
        var deckB = await SeedDeckWithSlideAsync();
        var created = await PostOkAsync(Client, deckA, new { slide = 1, body = "Nice slide." });
        var commentId = CommentId(created, 0);

        object payload = body is null ? new { } : new { body };
        var response = await Client.PostAsJsonAsync($"/api/decks/{deckB}/feedback/{commentId}/{action}", payload);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Reopen_WhenNeverResolved_ShouldBeAnIdempotentNoOp()
    {
        var deck = await SeedDeckWithSlideAsync();
        var created = await PostOkAsync(Client, deck, new { slide = 1, body = "Nice slide." });
        var commentId = CommentId(created, 0);

        var reopened = await PostOkAsync(Client, deck, "reopen", commentId, null);

        var thread = reopened.GetProperty("slides")[0].GetProperty("threads")[0];
        thread.GetProperty("resolved").GetBoolean().ShouldBeFalse();
        thread.GetProperty("approvalStatus").GetString().ShouldBe("approved");
    }

    [Test]
    public async Task Get_WhenASlideIsDeleted_ShouldHideItsFeedback()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await DeckSeed.AddSlideAsync(agent, deck, "bullets", """{ "headline": "Keep", "items": ["One", "Two"] }""");
        await DeckSeed.AddSlideAsync(agent, deck, "bullets", """{ "headline": "Drop", "items": ["One", "Two"] }""");
        await PostOkAsync(Client, deck, new { slide = 1, body = "On the keeper." });
        await PostOkAsync(Client, deck, new { slide = 2, body = "On the one that goes away." });

        var (isError, result) = await agent.CallToolAsync("delete_slide", new { deck, slide = 2 });
        isError.ShouldBeFalse(result.ToString());

        var view = await GetOkAsync(Client, deck);

        view.GetProperty("slides").GetArrayLength().ShouldBe(1);
        view.GetProperty("slides")[0].GetProperty("slide").GetInt32().ShouldBe(1);
    }

    private async Task<string> SeedDeckWithSlideAsync()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        await DeckSeed.AddSlideAsync(agent, deck, "bullets", """{ "headline": "Why", "items": ["One", "Two"] }""");
        return deck;
    }

    private static JsonElement CommentId(JsonElement view, int slideIndex)
        => view.GetProperty("slides")[slideIndex].GetProperty("threads")[0].GetProperty("id");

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

    private static async Task<JsonElement> BodyAsync(HttpResponseMessage response)
    {
        using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return document.RootElement.Clone();
    }
}

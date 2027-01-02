using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Features.Activity;
using SlideWorks.WebApi.Features.Feedback;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Feedback;

// The real EF-backed FeedbackCommands/FeedbackReader (SW-2082), over AppDbContext.FeedbackComments: every write
// publishes exactly one FeedbackChanged and records exactly one activity entry, never bumps Deck.Revision (metadata,
// like activity itself); approve/reject are idempotent on a repeat call; create auto-approves for a named write
// viewer too (D4, not just the owner); and AnswerAsync (SW-2082's own addition to IFeedbackCommands, the only path to
// ResolvedAt per D11) is exercised directly, since no REST route and no MCP tool (Features/Feedback/Mcp, a sibling
// task) call it yet.
[TestFixture]
public class FeedbackPersistenceTests : ApiTestFixture
{
    [Test]
    public async Task Create_WhenNamedWriteViewerCreates_ShouldAutoApprove()
    {
        var deck = await SeedDeckWithSlideAsync();
        (await SharingApi.PutAsync(Client, deck, new { level = "named", people = new[] { new { email = TestUser.Alex.Email, access = "write" } } }))
            .EnsureSuccessStatusCode();
        using var alex = ClientFor(TestUser.Alex);

        var created = await PostOkAsync(alex, deck, new { slide = 1, body = "Looks great." });

        created.GetProperty("slides")[0].GetProperty("threads")[0].GetProperty("approvalStatus").GetString().ShouldBe("approved");
    }

    [Test]
    public async Task Approve_WhenCalledTwiceInARow_ShouldStayApprovedIdempotently()
    {
        var deck = await SeedDeckWithSlideAsync();
        await SharingApi.PutOkAsync(Client, deck, "named", TestUser.Alex.Email); // read-only: starts pending
        using var alex = ClientFor(TestUser.Alex);
        var created = await PostOkAsync(alex, deck, new { slide = 1, body = "What about the axis labels?" });
        var commentId = CommentId(created, 0);
        await PostOkAsync(Client, deck, "approve", commentId, null);

        var approvedAgain = await PostOkAsync(Client, deck, "approve", commentId, null);

        var thread = approvedAgain.GetProperty("slides")[0].GetProperty("threads")[0];
        thread.GetProperty("approvalStatus").GetString().ShouldBe("approved");
        thread.GetProperty("rejectionReason").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public async Task Reject_WhenCalledTwiceInARow_ShouldStayRejectedIdempotently()
    {
        var deck = await SeedDeckWithSlideAsync();
        var created = await PostOkAsync(Client, deck, new { slide = 1, body = "Nice slide." });
        var commentId = CommentId(created, 0);
        await PostOkAsync(Client, deck, "reject", commentId, new { reason = "Not relevant" });

        var rejectedAgain = await PostOkAsync(Client, deck, "reject", commentId, new { reason = "Still not relevant" });

        var thread = rejectedAgain.GetProperty("slides")[0].GetProperty("threads")[0];
        thread.GetProperty("approvalStatus").GetString().ShouldBe("rejected");
        thread.GetProperty("rejectionReason").GetString().ShouldBe("Still not relevant");
    }

    [Test]
    public async Task Create_ShouldPublishOneEventAndOneActivityEntryAndNotBumpRevision()
    {
        var deck = await SeedDeckWithSlideAsync();
        using var marker = Subscribe(deck);
        var before = await ActivityAndRevisionAsync(deck);

        await PostOkAsync(Client, deck, new { slide = 1, body = "Nice slide." });

        (await FeedbackChangedCountAsync(marker, deck)).ShouldBe(1);
        var after = await ActivityAndRevisionAsync(deck);
        (after.Count - before.Count).ShouldBe(1);
        after.Revision.ShouldBe(before.Revision);
    }

    [Test]
    public async Task Reply_ShouldPublishOneEventAndOneActivityEntryAndNotBumpRevision()
    {
        var deck = await SeedDeckWithSlideAsync();
        var created = await PostOkAsync(Client, deck, new { slide = 1, body = "Nice slide." });
        var commentId = CommentId(created, 0);
        using var marker = Subscribe(deck);
        var before = await ActivityAndRevisionAsync(deck);

        await PostOkAsync(Client, deck, "reply", commentId, new { body = "Thanks!" });

        (await FeedbackChangedCountAsync(marker, deck)).ShouldBe(1);
        var after = await ActivityAndRevisionAsync(deck);
        (after.Count - before.Count).ShouldBe(1);
        after.Revision.ShouldBe(before.Revision);
    }

    [Test]
    public async Task Approve_ShouldPublishOneEventAndOneActivityEntryAndNotBumpRevision()
    {
        var deck = await SeedDeckWithSlideAsync();
        await SharingApi.PutOkAsync(Client, deck, "named", TestUser.Alex.Email); // read-only: starts pending
        using var alex = ClientFor(TestUser.Alex);
        var created = await PostOkAsync(alex, deck, new { slide = 1, body = "What about the axis labels?" });
        var commentId = CommentId(created, 0);
        using var marker = Subscribe(deck);
        var before = await ActivityAndRevisionAsync(deck);

        await PostOkAsync(Client, deck, "approve", commentId, null);

        (await FeedbackChangedCountAsync(marker, deck)).ShouldBe(1);
        var after = await ActivityAndRevisionAsync(deck);
        (after.Count - before.Count).ShouldBe(1);
        after.Revision.ShouldBe(before.Revision);
    }

    [Test]
    public async Task Reject_ShouldPublishOneEventAndOneActivityEntryAndNotBumpRevision()
    {
        var deck = await SeedDeckWithSlideAsync();
        var created = await PostOkAsync(Client, deck, new { slide = 1, body = "Nice slide." });
        var commentId = CommentId(created, 0);
        using var marker = Subscribe(deck);
        var before = await ActivityAndRevisionAsync(deck);

        await PostOkAsync(Client, deck, "reject", commentId, new { reason = "Not relevant" });

        (await FeedbackChangedCountAsync(marker, deck)).ShouldBe(1);
        var after = await ActivityAndRevisionAsync(deck);
        (after.Count - before.Count).ShouldBe(1);
        after.Revision.ShouldBe(before.Revision);
    }

    // AnswerAsync (SW-2082's own addition to IFeedbackCommands) is the only path to ResolvedAt (D11). No REST route and
    // no MCP tool (a sibling task) call it, so it is exercised directly here, against the app's own DI-resolved
    // collaborators, acting as the deck's owner (an agent would reach it the same way, through its presenter's id).
    [Test]
    public async Task AnswerAsync_WhenChangedTrue_ShouldResolveAndBeTheOnlyPathToResolvedAt()
    {
        var deck = await SeedDeckWithSlideAsync();
        var created = await PostOkAsync(Client, deck, new { slide = 1, body = "Please enlarge the chart." });
        var commentId = Guid.Parse(CommentId(created, 0).GetString()!);
        var unresolved = await GetOkAsync(Client, deck);
        unresolved.GetProperty("slides")[0].GetProperty("threads")[0].GetProperty("resolved").GetBoolean().ShouldBeFalse();

        await using (var scope = Factory.Services.CreateAsyncScope())
        {
            var commands = await OwnerCommandsAsync(scope);
            using var marker = Subscribe(deck);
            var before = await ActivityAndRevisionAsync(deck);

            var answered = await commands.AnswerAsync(deck, commentId, "Enlarged it.", changed: true);

            var thread = answered.Slides[0].Threads[0];
            thread.Resolved.ShouldBeTrue();
            thread.Replies.ShouldContain(r => r.Body == "Enlarged it." && r.ByAgent);
            (await FeedbackChangedCountAsync(marker, deck)).ShouldBe(1);
            var after = await ActivityAndRevisionAsync(deck);
            (after.Count - before.Count).ShouldBe(1);
            after.Revision.ShouldBe(before.Revision);
        }

        // Reopen (D5: anyone who can comment may reopen a resolved comment) is the only way back, over the REST route.
        var reopened = await PostOkAsync(Client, deck, "reopen", CommentId(await GetOkAsync(Client, deck), 0), null);
        reopened.GetProperty("slides")[0].GetProperty("threads")[0].GetProperty("resolved").GetBoolean().ShouldBeFalse();
    }

    [Test]
    public async Task Reply_WhenNamedReadViewerReplies_ShouldBePending()
    {
        var deck = await SeedDeckWithSlideAsync();
        await SharingApi.PutOkAsync(Client, deck, "named", TestUser.Alex.Email); // read-only: reply starts pending
        using var alex = ClientFor(TestUser.Alex);
        var created = await PostOkAsync(Client, deck, new { slide = 1, body = "Top level comment." });
        var commentId = CommentId(created, 0);

        var replied = await PostOkAsync(alex, deck, "reply", commentId, new { body = "A viewer reply." });

        replied.GetProperty("slides")[0].GetProperty("threads")[0].GetProperty("replies")[0].GetProperty("approvalStatus").GetString().ShouldBe("pending");
    }

    [Test]
    public async Task Approve_WhenCalledOnAReply_ShouldApproveIt()
    {
        var deck = await SeedDeckWithSlideAsync();
        await SharingApi.PutOkAsync(Client, deck, "named", TestUser.Alex.Email); // read-only: reply starts pending
        using var alex = ClientFor(TestUser.Alex);
        var created = await PostOkAsync(Client, deck, new { slide = 1, body = "Top level comment." });
        var commentId = CommentId(created, 0);
        var replied = await PostOkAsync(alex, deck, "reply", commentId, new { body = "A viewer reply." });
        var replyId = replied.GetProperty("slides")[0].GetProperty("threads")[0].GetProperty("replies")[0].GetProperty("id");

        var approved = await PostOkAsync(Client, deck, "approve", replyId, null);

        approved.GetProperty("slides")[0].GetProperty("threads")[0].GetProperty("replies")[0].GetProperty("approvalStatus").GetString().ShouldBe("approved");
    }

    [Test]
    public async Task Reject_WhenCalledOnAReply_ShouldRejectItWithReason()
    {
        var deck = await SeedDeckWithSlideAsync();
        await SharingApi.PutOkAsync(Client, deck, "named", TestUser.Alex.Email); // read-only: reply starts pending
        using var alex = ClientFor(TestUser.Alex);
        var created = await PostOkAsync(Client, deck, new { slide = 1, body = "Top level comment." });
        var commentId = CommentId(created, 0);
        var replied = await PostOkAsync(alex, deck, "reply", commentId, new { body = "A viewer reply." });
        var replyId = replied.GetProperty("slides")[0].GetProperty("threads")[0].GetProperty("replies")[0].GetProperty("id");

        var rejected = await PostOkAsync(Client, deck, "reject", replyId, new { reason = "Off topic" });

        var reply = rejected.GetProperty("slides")[0].GetProperty("threads")[0].GetProperty("replies")[0];
        reply.GetProperty("approvalStatus").GetString().ShouldBe("rejected");
        reply.GetProperty("rejectionReason").GetString().ShouldBe("Off topic");
    }

    // The app's own AppDbContext/IFeedbackReader/IDeckAccess/IActivityLog/IDeckEvents/TimeProvider, with an ICurrentActor
    // built from the same claims HttpCurrentActor would read off a signed-in person's principal — there is no HTTP
    // request here for it to read from, since AnswerAsync has no REST route by design (SW-2070 Contracts, D11).
    private async Task<IFeedbackCommands> OwnerCommandsAsync(AsyncServiceScope scope)
    {
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var ownerId = await db.Users.Where(u => u.Email == SignedInAs.Email).Select(u => u.Id).SingleAsync();
        var claims = new ClaimsPrincipal(new ClaimsIdentity(
        [
            new Claim(SlideWorksClaims.PRESENTER_ID, ownerId.ToString()),
            new Claim(SlideWorksClaims.EMAIL, SignedInAs.Email),
            new Claim(SlideWorksClaims.NAME, SignedInAs.Name),
            new Claim(SlideWorksClaims.ACTOR_KIND, nameof(ActorKind.Person)),
            new Claim(SlideWorksClaims.ACCESS, nameof(UserAccess.Approved)),
        ]));
        // FeedbackReader also needs this same actor: resolving it from DI would get HttpCurrentActor, which reads an
        // anonymous principal outside a real HTTP request.
        var actor = new PrincipalActor(claims);
        var access = scope.ServiceProvider.GetRequiredService<IDeckAccess>();
        var reader = new FeedbackReader(db, actor, access, scope.ServiceProvider.GetRequiredService<IDisplayDates>());
        return new FeedbackCommands(
            db,
            reader,
            actor,
            access,
            scope.ServiceProvider.GetRequiredService<IActivityLog>(),
            scope.ServiceProvider.GetRequiredService<IDeckEvents>(),
            scope.ServiceProvider.GetRequiredService<TimeProvider>());
    }

    private DeckEventsUntilMarker Subscribe(string deck) => DeckEventsUntilMarker.Subscribe(Factory.Services.GetRequiredService<IDeckEvents>(), deck);

    // How many FeedbackChanged events this deck published since the marker's Subscribe call.
    private static async Task<int> FeedbackChangedCountAsync(DeckEventsUntilMarker marker, string deck)
    {
        var seen = await marker.BeforeMarkerAsync();
        return seen.OfType<FeedbackChanged>().Count(e => e.DeckId == deck);
    }

    private async Task<(int Count, long Revision)> ActivityAndRevisionAsync(string deck)
    {
        var response = await Client.GetAsync($"/api/decks/{deck}");
        var body = await response.Content.ReadAsStringAsync();
        response.StatusCode.ShouldBe(HttpStatusCode.OK, body);
        var page = JsonDocument.Parse(body).RootElement;
        return (page.GetProperty("activity").GetArrayLength(), page.GetProperty("revision").GetInt64());
    }

    private async Task<string> SeedDeckWithSlideAsync()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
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
}

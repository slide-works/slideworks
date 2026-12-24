using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Questions;

// PUT /api/join/{code}/poll/answer on a question (SW-10 C2), through the real checks and the batching writer, and read back
// from the answer rows. The app is shared by the fixture, so each test seeds its own deck.
[TestFixture]
[CancelAfter(60000)]
public class QuestionAnswerTests : PollTestFixture
{
    // Not sorted, so that a writer that sorted them would be seen.
    private static readonly int[] _values = [4, 3];

    [Test]
    public async Task Put_WhenScalesAnswerIsSent_ShouldStoreItAndReturnItsRevision()
    {
        var question = await SeedAsync();
        await using var guest = await JoinAsync(question);

        var first = await BodyAsync(await PutAsync(guest, question, new { round = question.RoundId, values = _values, revision = 0 }), HttpStatusCode.OK);
        var second = await BodyAsync(await PutAsync(guest, question, new { round = question.RoundId, values = new[] { 5, 1 }, revision = 1 }), HttpStatusCode.OK);

        first.GetProperty("picks").GetArrayLength().ShouldBe(0);
        Numbers(first.GetProperty("values")).ShouldBe(_values);
        first.GetProperty("revision").GetInt32().ShouldBe(1);
        second.GetProperty("revision").GetInt32().ShouldBe(2);
        var row = (await AnswersAsync(question)).ShouldHaveSingleItem();
        row.Values.ShouldBe([5, 1]);
        row.Picks.ShouldBeEmpty();
        row.Revision.ShouldBe(2);
    }

    [Test]
    public async Task Put_WhenPicksGoToAQuestion_ShouldBeRefusedAndWriteNothing()
    {
        var question = await SeedAsync();
        await using var guest = await JoinAsync(question);

        var refused = await PutAsync(guest, question, new { round = question.RoundId, picks = new[] { 1 }, revision = 0 });

        await ShouldBeRefusedAsync(refused, "values: required");
        (await AnswersAsync(question)).ShouldBeEmpty();
    }

    [Test]
    public async Task Put_WhenValuesGoToAPoll_ShouldBeRefusedAndWriteNothing()
    {
        var poll = await SeedPollAsync();
        var round = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        await using var guest = await GuestClient.ConnectAsync(Factory);
        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", poll.Code);

        var refused = await guest.AnswerAsync(poll.Code, new { round = round.Id.ToString(), values = new[] { 1 }, revision = 0 });

        await ShouldBeRefusedAsync(refused, "picks: required");
        (await AnswersAsync(round.Id)).ShouldBeEmpty();
    }

    [TestCase("""{"picks":[1],"values":[4,3]}""", "body: send picks or values, not both")]
    [TestCase("""{"values":[1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1]}""", "values: at most 16")]
    [TestCase("""{"values":[4,3.5]}""", "body: expected JSON { round, picks, revision }")]
    [TestCase("""{"values":[4]}""", "values: expected 2 numbers")]
    [TestCase("""{"values":[4,6]}""", "values[1]: must be 1 to 5")]
    public async Task Put_WhenTheValuesBreakARule_ShouldNameItAndWriteNothing(string members, string error)
    {
        var question = await SeedAsync();
        await using var guest = await JoinAsync(question);
        var body = JsonSerializer.Deserialize<Dictionary<string, object>>(members)!;
        body["round"] = question.RoundId;
        body["revision"] = 0;

        var refused = await PutAsync(guest, question, body);

        await ShouldBeRefusedAsync(refused, error);
        (await AnswersAsync(question)).ShouldBeEmpty();
    }

    // Two tabs of one guest: the second still holds revision 0.
    [Test]
    public async Task Put_WhenTheRevisionIsOld_ShouldBeStaleWithTheCurrentView()
    {
        var question = await SeedAsync();
        await using var guest = await JoinAsync(question);
        await BodyAsync(await PutAsync(guest, question, new { round = question.RoundId, values = _values, revision = 0 }), HttpStatusCode.OK);

        var stale = await BodyAsync(await PutAsync(guest, question, new { round = question.RoundId, values = new[] { 1, 1 }, revision = 0 }), HttpStatusCode.Conflict);

        var current = stale.GetProperty("current");
        Numbers(current.GetProperty("mine").GetProperty("values")).ShouldBe(_values);
        current.GetProperty("mine").GetProperty("revision").GetInt32().ShouldBe(1);
        current.GetProperty("activity").GetProperty("ask").GetProperty("type").GetString().ShouldBe("scales");
        (await AnswersAsync(question)).ShouldHaveSingleItem().Values.ShouldBe(_values);
    }

    [Test]
    public async Task Put_WhenTheRoundHasClosed_ShouldBeStaleAndKeepTheFinal()
    {
        var question = await SeedAsync();
        await using var guest = await JoinAsync(question);
        await Rows.CloseAsync(question.Round.Id, 1);

        var stale = await BodyAsync(await PutAsync(guest, question, new { round = question.RoundId, values = _values, revision = 0 }), HttpStatusCode.Conflict);

        stale.GetProperty("current").GetProperty("activity").GetProperty("phase").GetString().ShouldBe("closed");
        stale.GetProperty("current").GetProperty("joinedLate").GetBoolean().ShouldBeFalse();
        (await AnswersAsync(question)).ShouldBeEmpty();
    }

    // The slide changed under its open round, to more statements on a longer scale: the round's answers no longer fit it.
    [Test]
    public async Task Put_WhenTheRoundIsOfAnotherShape_ShouldBeStaleAndStoreNothing()
    {
        var question = await SeedAsync();
        await Rows.ValuesAsync(question.Round.Id, "earlier", _values);
        await Rows.LayoutAsync(question.Slide.SlideId, "scales", JsonSerializer.Serialize(new { question = QuestionSeed.QUESTION, statements = new[] { "One", "Two", "Three" }, max = 10 }));
        await RefreshAudienceAsync(question.Slide.DeckId);
        await using var guest = await JoinAsync(question);

        var refused = await PutAsync(guest, question, new { round = question.RoundId, values = new[] { 9, 9, 9 }, revision = 0 });
        var presenter = await Client.GetAsync($"/api/decks/{question.Slide.DeckId}/polls/{question.Slide.Slide}");

        await BodyAsync(refused, HttpStatusCode.Conflict);
        (await AnswersAsync(question)).ShouldHaveSingleItem().Values.ShouldBe(_values);
        (await BodyAsync(presenter, HttpStatusCode.OK)).GetProperty("answered").GetInt32().ShouldBe(0);
    }

    private Task<SeededQuestion> SeedAsync() => QuestionSeed.CreateAsync(Factory, Client, SignedInAs);

    private async Task<GuestClient> JoinAsync(SeededQuestion question)
    {
        var guest = await GuestClient.ConnectAsync(Factory);
        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", question.Slide.Code);
        return guest;
    }

    private static Task<HttpResponseMessage> PutAsync(GuestClient guest, SeededQuestion question, object body) => guest.AnswerAsync(question.Slide.Code, body);

    private static async Task<JsonElement> BodyAsync(HttpResponseMessage response, HttpStatusCode status)
    {
        response.StatusCode.ShouldBe(status, await response.Content.ReadAsStringAsync());
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private static async Task ShouldBeRefusedAsync(HttpResponseMessage response, string error)
        => (await BodyAsync(response, HttpStatusCode.BadRequest)).GetProperty("error").GetString().ShouldBe(error);

    private static IEnumerable<int> Numbers(JsonElement list) => list.EnumerateArray().Select(n => n.GetInt32());

    private Task<List<PollAnswer>> AnswersAsync(SeededQuestion question) => AnswersAsync(question.Round.Id);

    private async Task<List<PollAnswer>> AnswersAsync(Guid roundId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.PollAnswers.AsNoTracking().Where(a => a.RoundId == roundId).ToListAsync();
    }
}

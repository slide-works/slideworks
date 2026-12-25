using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Questions;

// A ranking's answer on the poll's answer route (SW-10 C2). The app is shared by the fixture, so each test seeds its own
// deck.
[TestFixture]
[CancelAfter(60000)]
public class RankingAnswerTests : PollTestFixture
{
    // Neither sorted nor reversed, so that a writer that changed the order would be seen.
    private static readonly int[] _ranking = [2, 0, 1];

    [Test]
    public async Task Put_WhenRankingIsSent_ShouldKeepItsOrder()
    {
        var question = await QuestionSeed.CreateAsync(Factory, Client, SignedInAs, RankingQuestion.LAYOUT);
        await using var guest = await GuestClient.ConnectAsync(Factory);
        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", question.Slide.Code);

        var response = await guest.AnswerAsync(question.Slide.Code, new { round = question.RoundId, values = _ranking, revision = 0 });

        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        var accepted = await response.Content.ReadFromJsonAsync<JsonElement>();
        accepted.GetProperty("values").EnumerateArray().Select(n => n.GetInt32()).ShouldBe(_ranking);
        (await AnswersAsync(question.Round.Id)).ShouldHaveSingleItem().Values.ShouldBe(_ranking);
    }

    [Test]
    public async Task Put_WhenRankingLeavesAnItemOut_ShouldBeRefusedAndWriteNothing()
    {
        var question = await QuestionSeed.CreateAsync(Factory, Client, SignedInAs, RankingQuestion.LAYOUT);
        await using var guest = await GuestClient.ConnectAsync(Factory);
        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", question.Slide.Code);

        var response = await guest.AnswerAsync(question.Slide.Code, new { round = question.RoundId, values = new[] { 2, 0 }, revision = 0 });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest, await response.Content.ReadAsStringAsync());
        var refused = await response.Content.ReadFromJsonAsync<JsonElement>();
        refused.GetProperty("error").GetString().ShouldBe("values: rank every item once");
        (await AnswersAsync(question.Round.Id)).ShouldBeEmpty();
    }

    private async Task<List<PollAnswer>> AnswersAsync(Guid roundId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.PollAnswers.AsNoTracking().Where(a => a.RoundId == roundId).ToListAsync();
    }
}

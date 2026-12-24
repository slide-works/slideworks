using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Questions;

// 100 points through the real routes (SW-10 C2, C3): guests' answers, and what the presenter and the phones are told.
// The app is shared by the fixture, so each test seeds its own deck.
[TestFixture]
[CancelAfter(60000)]
public class PointsAnswerTests : PollTestFixture
{
    [Test]
    public async Task Put_WhenQuadraticVotesAreSent_ShouldCountThem()
    {
        var slots = JsonSerializer.Serialize(new { question = "Where should the next month go?", options = new[] { "Speed", "Tests", "Docs" }, voting = "quadratic" });
        var question = await QuestionSeed.CreateAsync(Factory, Client, SignedInAs, PointsQuestion.LAYOUT, slots);
        await using var first = await JoinAsync(question);
        await using var second = await JoinAsync(question);

        // 36 + 64 is the whole budget; 1 + 9 leaves most of it unspent.
        await PutAsync(first, question, [0, 6, 8]);
        await PutAsync(second, question, [1, 0, 3]);

        var control = await Client.GetFromJsonAsync<JsonElement>($"/api/decks/{question.Slide.DeckId}/polls/{question.Slide.Slide}");
        control.GetProperty("answered").GetInt32().ShouldBe(2);
        control.GetProperty("ask").GetProperty("voting").GetString().ShouldBe("quadratic");
        var results = control.GetProperty("results");
        var rows = results.GetProperty("rows").EnumerateArray().ToList();
        rows.Select(row => row.GetProperty("total").GetInt32()).ShouldBe([1, 6, 11]);
        rows.Select(row => row.GetProperty("average").GetDecimal()).ShouldBe([0.5m, 3m, 5.5m]);
        Numbers(results.GetProperty("order")).ShouldBe([2, 1, 0]);
        var view = await first.GetPollAsync(question.Slide.Code);
        view.EnsureSuccessStatusCode();
        var room = (await view.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("tally").GetProperty("room");
        Numbers(room).ShouldBe([1, 6, 11]);
    }

    private async Task<GuestClient> JoinAsync(SeededQuestion question)
    {
        var guest = await GuestClient.ConnectAsync(Factory);
        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", question.Slide.Code);
        return guest;
    }

    private static async Task PutAsync(GuestClient guest, SeededQuestion question, int[] values)
    {
        var response = await guest.AnswerAsync(question.Slide.Code, new { round = question.RoundId, values, revision = 0 });
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
    }

    private static IEnumerable<int> Numbers(JsonElement list) => list.EnumerateArray().Select(n => n.GetInt32());
}

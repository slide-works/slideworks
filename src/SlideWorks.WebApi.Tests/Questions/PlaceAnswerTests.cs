using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Tests.Images;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Questions;

// A grid and a pin through the real routes (SW-10 C2 to C5), on slides made with the slide tools: guests' answers, the
// presenter's buttons, and what the presenter and the phones are told. The app is shared by the fixture, so each test
// makes its own deck.
[TestFixture]
[CancelAfter(60000)]
public class PlaceAnswerTests : PollTestFixture
{
    [Test]
    public async Task Put_WhenAGridIsSent_ShouldReachThePresenterButNoGuest()
    {
        // Live, the case where phones get the most: they still get nothing of anyone's places.
        var question = await CreateAsync(GridQuestion.LAYOUT, poll: new { results = "live" });
        await question.MoveAsync(LiveQuestion.SLIDE);
        var round = await OpenRoundAsync(question, number: 1);
        await using var guest = await JoinAsync(question);

        await PutAsync(guest, question, round, [300, 800, 700, 750], revision: 0);

        const string RESULTS = """{"type":"grid","rows":[{"x":300,"y":800},{"x":700,"y":750}],"dots":[[0,310,810,1],[1,710,750,1]]}""";
        var open = await ControlAsync(question);
        JsonShape.AssertMatches(open, Sample(GridQuestion.LAYOUT, "control"), "questions.json grid.control", ScreenShapes.PollQuestionControl);
        open.GetProperty("results").GetRawText().ShouldBe(RESULTS);
        await ShouldHoldNoResultsAsync(guest, question, "open");

        await PressAsync(question, "close");

        (await ControlAsync(question)).GetProperty("results").GetRawText().ShouldBe(RESULTS);
        await ShouldHoldNoResultsAsync(guest, question, "closed");
    }

    // A type that can't check or count an answer would leave its round unclosable and its talk unable to end.
    [TestCase(
        "grid",
        new[] { 0, 1000, 500, 500 },
        new[] { 1000, 0, 500, 500 },
        """{"type":"grid","rows":[{"x":1000,"y":0},{"x":500,"y":500}],"dots":[[0,990,10,1],[1,510,510,1]]}""")]
    [TestCase(
        "pin",
        new[] { 0, 0 },
        new[] { 1000, 1000 },
        """{"type":"pin","dots":[[990,990,1]],"busiest":{"region":"bottomRight","count":1}}""")]
    public async Task Round_WhenAnsweredChangedAndClosed_ShouldRunAgainAndLetTheSessionEnd(string layout, int[] first, int[] changed, string results)
    {
        var question = await CreateAsync(layout);
        await question.MoveAsync(LiveQuestion.SLIDE);
        var round = await OpenRoundAsync(question, number: 1);
        await using var guest = await JoinAsync(question);

        await PutAsync(guest, question, round, first, revision: 0);
        await PutAsync(guest, question, round, changed, revision: 1);
        await PressAsync(question, "reveal");
        (await ControlAsync(question)).GetProperty("results").GetRawText().ShouldBe(results);
        await PressAsync(question, "close");

        var closed = await ControlAsync(question);
        closed.GetProperty("phase").GetString().ShouldBe("closed");
        closed.GetProperty("answered").GetInt32().ShouldBe(1);
        closed.GetProperty("results").GetRawText().ShouldBe(results);

        await PressAsync(question, "round");
        var second = await OpenRoundAsync(question, number: 2);
        await PutAsync(guest, question, second, changed, revision: 0);

        (await Client.DeleteAsync($"/api/decks/{question.Deck}/live")).StatusCode.ShouldBe(HttpStatusCode.NoContent);

        var rounds = await question.RoundsAsync();
        rounds.Select(r => (r.Number, Closed: r.ClosedAt != null, r.Final!.Answered)).ShouldBe([(1, true, 1), (2, true, 1)]);
        rounds.Select(r => JsonSerializer.Serialize(r.Final!.Results, JsonSerializerOptions.Web)).ShouldBe([results, results]);
    }

    // A live deck with the type's slide as slide 2. A pin's picture has to be uploaded to the deck first, so its slide starts
    // as a grid and takes the pin layout once the picture is there, before any round.
    private async Task<LiveQuestion> CreateAsync(string layout, object? poll = null)
    {
        var question = await LiveQuestion.CreateAsync(Factory, Client, SignedInAs, GridQuestion.LAYOUT, QuestionSeed.GRID, poll);
        if (layout == GridQuestion.LAYOUT)
        {
            return question;
        }

        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        var image = await ImageSeed.UploadAsync(agent, Factory, question.Deck, ImageSeed.Bytes("image/png"));
        var slots = JsonSerializer.Serialize(new { question = "Where does the office need work?", image = new { image, alt = "A floor plan" } });
        (await question.EditAsync(slots, layout)).ShouldBeNull();
        return question with { Layout = layout };
    }

    private static async Task<string> OpenRoundAsync(LiveQuestion question, int number)
    {
        var round = (await question.RoundsAsync())[number - 1];
        round.OpenedAt.ShouldNotBeNull();
        round.ClosedAt.ShouldBeNull();
        return round.Id.ToString();
    }

    private async Task<GuestClient> JoinAsync(LiveQuestion question)
    {
        var guest = await GuestClient.ConnectAsync(Factory);
        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", question.Code);
        return guest;
    }

    private static async Task PutAsync(GuestClient guest, LiveQuestion question, string round, int[] values, int revision)
    {
        var response = await guest.AnswerAsync(question.Code, new { round, values, revision });
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
    }

    private async Task PressAsync(LiveQuestion question, string button)
    {
        var response = await Client.PostAsync($"/api/decks/{question.Deck}/polls/{LiveQuestion.SLIDE}/{button}", null);
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
    }

    private async Task<JsonElement> ControlAsync(LiveQuestion question)
        => await Client.GetFromJsonAsync<JsonElement>($"/api/decks/{question.Deck}/polls/{LiveQuestion.SLIDE}");

    // The guest's own read of the slide: their answer and how many answered, and nothing of anyone's places.
    private static async Task ShouldHoldNoResultsAsync(GuestClient guest, LiveQuestion question, string phase)
    {
        var response = await guest.GetPollAsync(question.Code);
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var view = await response.Content.ReadFromJsonAsync<JsonElement>();
        view.GetProperty("activity").GetProperty("phase").GetString().ShouldBe(phase);
        view.GetProperty("mine").GetProperty("values").GetArrayLength().ShouldBe(4);
        view.GetProperty("tally").GetProperty("answered").GetInt32().ShouldBe(1);
        view.GetProperty("tally").GetProperty("room").ValueKind.ShouldBe(JsonValueKind.Null);
        view.GetRawText().ShouldNotContain("\"dots\"");
        view.GetRawText().ShouldNotContain("\"rows\"");
    }

    private static JsonElement Sample(string type, string message)
    {
        using var samples = JsonDocument.Parse(File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), "questions.json")));
        return samples.RootElement.GetProperty(type).GetProperty(message).Clone();
    }
}

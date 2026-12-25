using System.Text.Json;
using System.Text.Json.Nodes;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Render.Print;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Questions;

// The poll's records carrying a question (SW-10 C5), against src/contracts/screens/questions.json: each sample is read
// into its record and written back, so the JSON must equal the sample exactly. "type" comes first in ask and results,
// which the reader needs.
[TestFixture]
public class QuestionRecordShapeTests
{
    [Test]
    public void Json_WhenEachSample_ShouldRoundTrip([Values("scales", "ranking", "rankingWinner", "points", "grid", "guess", "guessShown", "pin")] string sample)
    {
        var example = Example(sample);
        var answer = example.GetProperty("answer");
        var view = example.GetProperty("guestView");
        var guestView = new GuestPollView(
            Read<PollActivity>(view.GetProperty("activity")),
            Read<MyAnswer>(view.GetProperty("mine")),
            TallyOf(view.GetProperty("tally")),
            view.GetProperty("joinedLate").GetBoolean(),
            view.TryGetProperty("guess", out var guess) ? Read<GuessStanding>(guess) : null);

        (JsonElement Actual, JsonElement Sample)[] messages =
        [
            (Write(Read<PollActivity>(example.GetProperty("activity"))), example.GetProperty("activity")),
            (Write(Read<PollControlView>(example.GetProperty("control"))), example.GetProperty("control")),
            (Write<AudienceEvent>(TallyOf(example.GetProperty("tally"))), example.GetProperty("tally")),
            (Write(Read<AnswerRequest>(answer.GetProperty("request"))), answer.GetProperty("request")),
            (Write(Read<MyAnswer>(answer.GetProperty("accepted"))), answer.GetProperty("accepted")),
            (Write(guestView), view),
            (Write(Read<PrintPoll>(example.GetProperty("print"))), example.GetProperty("print")),
        ];

        foreach (var (actual, expected) in messages)
        {
            JsonNode.DeepEquals(JsonNode.Parse(actual.GetRawText()), JsonNode.Parse(expected.GetRawText()))
                .ShouldBeTrue($"Record: {actual.GetRawText()}\nSample: {expected.GetRawText()}");
        }
    }

    [Test]
    public void Json_WhenTheSampleTallyHidesItsResults_ShouldRoundTripItsNullRoom()
    {
        var sample = Example("scales").GetProperty("hiddenTally");

        var tally = TallyOf(sample);
        var written = Write<AudienceEvent>(tally);

        tally.Room.ShouldBe(new TallyRoom(null));
        written.GetProperty("room").ValueKind.ShouldBe(JsonValueKind.Null);
        JsonNode.DeepEquals(JsonNode.Parse(written.GetRawText()), JsonNode.Parse(sample.GetRawText()))
            .ShouldBeTrue($"Record: {written.GetRawText()}\nSample: {sample.GetRawText()}");
    }

    [Test]
    public void Json_WhenAskAndResultsAreWritten_ShouldPutTypeFirst()
    {
        var view = Write(Read<PollControlView>(Example("scales").GetProperty("control")));

        view.GetProperty("ask").GetRawText().ShouldStartWith("{\"type\":\"scales\",", Case.Sensitive);
        view.GetProperty("results").GetRawText().ShouldStartWith("{\"type\":\"scales\",", Case.Sensitive);
    }

    [Test]
    public void Json_WhenAPoll_ShouldHaveNoneOfTheQuestionFields()
    {
        var activity = Write(new PollActivity(null, 1, PollPhase.Draft, "Q", ["A", "B"], PollPick.One, null, PollResults.Live, true, null));
        var view = Write(new PollControlView(1, 1, null, 1, PollPhase.Draft, PollSettings.Default, "Q", ["A", "B"], 0, 0, [0, 0], true, false, false, []));
        var tally = Write<AudienceEvent>(new PollTally("deck", PollTallyTarget.Audience, "r1", 1, [1, 0]));
        var mine = Write(new MyAnswer([1], 1));

        Names(activity).ShouldContain("options");
        Names(activity).ShouldNotContain("ask");
        Names(view).ShouldContain("counts");
        Names(view).ShouldNotContain("ask");
        Names(view).ShouldNotContain("results");
        Names(tally).ShouldContain("counts");
        Names(tally).ShouldNotContain("room");
        Names(mine).ShouldBe(["picks", "revision"]);
    }

    [Test]
    public void Json_WhenAQuestionsResultsAreHidden_ShouldWriteANullRoom()
    {
        var tally = Write<AudienceEvent>(new PollTally("deck", PollTallyTarget.Audience, "r1", 1, null, new TallyRoom(null)));

        tally.GetRawText().ShouldBe("""{"type":"pollTally","round":"r1","answered":1,"counts":null,"room":null}""");
    }

    // What a real response holds before anybody answers, against the shapes later tests check responses with.
    [Test]
    public void Shapes_WhenNothingIsInYet_ShouldAllowTheNulls()
    {
        var sample = Example("rankingWinner");
        var control = Read<PollControlView>(sample.GetProperty("control")) with
        {
            Round = null,
            Results = new QuestionResults.Ranking([new(null), new(null), new(null), new(null), new(null)], [], null),
        };
        var activity = Read<PollActivity>(Example("scales").GetProperty("activity")) with
        {
            Round = null,
            Ask = new QuestionAsk.Scales(1, 5, null, null),
        };
        var guestView = new GuestPollView(activity, null, null, false);
        var tally = new PollTally("deck", PollTallyTarget.Audience, "r1", 0, null, new TallyRoom([null, null, null, null]));

        Should.NotThrow(() =>
        {
            JsonShape.AssertMatches(Write(control), sample.GetProperty("control"), "rankingWinner.control", ScreenShapes.PollQuestionControl);
            JsonShape.AssertMatches(Write(activity), Example("scales").GetProperty("activity"), "scales.activity", ScreenShapes.PollQuestionActivity);
            JsonShape.AssertMatches(Write(guestView), Example("scales").GetProperty("guestView"), "scales.guestView", ScreenShapes.PollQuestionGuestView);
            JsonShape.AssertMatches(Write<AudienceEvent>(tally), Example("scales").GetProperty("tally"), "scales.tally", ScreenShapes.PollQuestionTally);
        });
    }

    private static IEnumerable<string> Names(JsonElement json) => json.EnumerateObject().Select(property => property.Name).ToList();

    private static PollTally TallyOf(JsonElement sample) => new(
        "deck",
        PollTallyTarget.Audience,
        sample.GetProperty("round").GetString()!,
        sample.GetProperty("answered").GetInt32(),
        Read<int[]?>(sample.GetProperty("counts")),
        Read<TallyRoom>(sample.GetProperty("room")));

    private static T Read<T>(JsonElement sample) => sample.Deserialize<T>(JsonSerializerOptions.Web)!;

    private static JsonElement Write<T>(T record) => JsonSerializer.SerializeToElement(record, JsonSerializerOptions.Web);

    private static JsonElement Example(string sample) =>
        JsonSerializer.Deserialize<JsonElement>(File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), "questions.json"))).GetProperty(sample);
}

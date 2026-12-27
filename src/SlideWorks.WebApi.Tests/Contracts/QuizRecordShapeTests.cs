using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Quiz.Contracts;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Contracts;

// The quiz's records (C8, C10, C14) against quiz.json and quiz-results.json. Each sample is read into its record and
// written back, so the JSON must equal the sample exactly, and both files are what QuizSamples builds.
[TestFixture]
public class QuizRecordShapeTests
{
    private const string WRITE_VARIABLE = "SLIDEWORKS_WRITE_SAMPLES";

    [TestCase(QuizSamples.STATES_FILE)]
    [TestCase(QuizSamples.RESULTS_FILE)]
    public void Samples_WhenGenerated_ShouldBeTheCheckedInFile(string file)
    {
        var built = file == QuizSamples.STATES_FILE ? QuizSamples.States() : QuizSamples.Results();
        var path = Path.Combine(JsonShape.ScreensDirectory(), file);
        if (Environment.GetEnvironmentVariable(WRITE_VARIABLE) == "1")
        {
            File.WriteAllText(path, built);
        }

        var same = JsonNode.DeepEquals(JsonNode.Parse(File.ReadAllText(path)), JsonNode.Parse(built));

        same.ShouldBeTrue($"{file} differs from QuizSamples. Run this class with {WRITE_VARIABLE}=1 to write it again.");
    }

    [TestCaseSource(nameof(States))]
    public void Json_WhenEachSample_ShouldRoundTrip(string state)
    {
        var sample = Example(QuizSamples.STATES_FILE).GetProperty("states").GetProperty(state);
        var audienceState = sample.GetProperty("audienceState");
        var current = audienceState.GetProperty("current");
        var guestView = sample.GetProperty("guestView");
        var pollControl = sample.GetProperty("pollControl");

        var stateJson = Serialise<AudienceEvent>(new AudienceState(
            "7Kq2xYp9LmQa",
            audienceState.GetProperty("seq").GetInt64(),
            AudiencePhase.Live,
            Read<AudienceSlide>(current),
            audienceState.GetProperty("revision").GetInt64(),
            Serialise(Read<PollActivity>(audienceState.GetProperty("activity"))),
            null,
            null));
        var guestJson = Serialise(Read<GuestPollView>(guestView));
        var controlJson = Serialise<AudienceEvent>(new PollControl("7Kq2xYp9LmQa", Read<PollControlView>(pollControl.GetProperty("control"))));

        SameJson(stateJson, audienceState);
        SameJson(guestJson, guestView);
        SameJson(controlJson, pollControl);
        Read<PollActivity>(audienceState.GetProperty("activity")).Quiz.ShouldNotBeNull();
        Read<GuestPollView>(guestView).Quiz.ShouldNotBeNull();
        Read<PollControlView>(pollControl.GetProperty("control")).Quiz.ShouldNotBeNull();
    }

    [Test]
    public void Json_WhenTheAnswerSamples_ShouldRoundTrip()
    {
        var answer = Example(QuizSamples.STATES_FILE).GetProperty("answer");

        var request = Serialise(Read<AnswerRequest>(answer.GetProperty("request")));
        var accepted = Serialise(Read<MyAnswer>(answer.GetProperty("accepted")));
        var late = Serialise(new StaleAnswer(Read<GuestPollView>(answer.GetProperty("late").GetProperty("current")), answer.GetProperty("late").GetProperty("late").GetBoolean()));

        SameJson(request, answer.GetProperty("request"));
        SameJson(accepted, answer.GetProperty("accepted"));
        SameJson(late, answer.GetProperty("late"));
        Read<MyAnswer>(answer.GetProperty("accepted")).ElapsedMs.ShouldBe(3000);
    }

    [Test]
    public void Json_WhenTheResultsSamples_ShouldRoundTrip()
    {
        var example = Example(QuizSamples.RESULTS_FILE);

        var list = Serialise(Read<QuizResultsList>(example.GetProperty("list")));
        var run = Serialise(Read<QuizResults>(example.GetProperty("run")));

        SameJson(list, example.GetProperty("list"));
        SameJson(run, example.GetProperty("run"));
        list.GetProperty("sessions").GetArrayLength().ShouldBe(2);
        run.GetProperty("people").GetArrayLength().ShouldBe(3);
    }

    [Test]
    public void Json_WhenAPoll_ShouldHaveNoQuiz()
    {
        var activity = new PollActivity(null, 1, PollPhase.Draft, "Q", ["A", "B"], PollPick.One, null, PollResults.Live, true, null);
        var view = new PollControlView(1, 1, null, 1, PollPhase.Draft, PollSettings.Default, "Q", ["A", "B"], 0, 0, [0, 0], true, false, false, []);
        var guest = new GuestPollView(activity, new MyAnswer([1], 1), null, false);

        var texts = new[] { Serialise(activity).GetRawText(), Serialise(view).GetRawText(), Serialise(guest).GetRawText() };

        texts.ShouldAllBe(text => text.Contains("\"question\":\"Q\""));
        texts.ShouldAllBe(text => !text.Contains("\"quiz\"") && !text.Contains("elapsedMs"));
    }

    [Test]
    public void Names_WhenTheHardOnes_ShouldBeTwentyCharactersInThaiAndArabic()
    {
        var wall = Example(QuizSamples.STATES_FILE).GetProperty("states").GetProperty("winnersTwoPlayers")
            .GetProperty("pollControl").GetProperty("control").GetProperty("quiz").GetProperty("wall")
            .EnumerateArray().Select(name => name.GetString().ShouldNotBeNull()).ToList();

        var lengths = wall.Select(name => new StringInfo(name).LengthInTextElements).ToList();

        lengths.ShouldBe([20, 20]);
        wall[0].ShouldContain("ع");
        wall[1].ShouldContain("ก");
    }

    private static IEnumerable<string> States() =>
        Example(QuizSamples.STATES_FILE).GetProperty("states").EnumerateObject().Select(state => state.Name).ToList();

    private static T Read<T>(JsonElement sample) => sample.Deserialize<T>(JsonSerializerOptions.Web)!;

    private static JsonElement Serialise<T>(T record) => JsonSerializer.SerializeToElement(record, JsonSerializerOptions.Web);

    private static JsonElement Example(string file) =>
        JsonSerializer.Deserialize<JsonElement>(File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), file)));

    private static void SameJson(JsonElement actual, JsonElement example) =>
        JsonNode.DeepEquals(JsonNode.Parse(actual.GetRawText()), JsonNode.Parse(example.GetRawText()))
            .ShouldBeTrue($"The record's JSON differs from the example.\nRecord:  {actual.GetRawText()}\nExample: {example.GetRawText()}");
}

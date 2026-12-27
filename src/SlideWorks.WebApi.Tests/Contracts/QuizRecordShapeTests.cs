using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quiz;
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

    [TestCaseSource(nameof(States))]
    public void Standings_InEachSample_ShouldAgree(string state)
    {
        var sample = Example(QuizSamples.STATES_FILE).GetProperty("states").GetProperty(state);
        var guest = Read<GuestPollView>(sample.GetProperty("guestView")).Quiz!;
        var control = Read<PollControlView>(sample.GetProperty("pollControl").GetProperty("control")).Quiz!;
        var podium = control.Podium?.Rows ?? [];
        var top = control.Board?.Rows ?? podium;
        var rows = control.Board?.Climber is { } climber ? [.. top, climber] : top;

        var own = rows.Where(row => row.Name == guest.Name).ToList();
        var accuracy = control.Scoring == QuizScoringMode.Accuracy;

        guest.Of.ShouldBe(control.Playing);
        (control.Lead is null).ShouldBe(control.Playing < 2);
        if (top.Count > 1)
        {
            control.Lead.ShouldBe(top[0].Points - top[1].Points);
        }
        rows.Select(row => row.Place).ShouldBeInOrder();
        foreach (var (above, below) in top.Zip(top.Skip(1)))
        {
            above.Points.ShouldBeGreaterThanOrEqualTo(below.Points);
            (above.Place == below.Place).ShouldBe(above.Points == below.Points && (!accuracy || above.TimeMs == below.TimeMs));
        }
        if (accuracy)
        {
            rows.ShouldAllBe(row => row.Points == row.Right * 1000);
        }
        if (guest.Points is { } points)
        {
            own.ShouldAllBe(row => row.Points == points && row.Place == guest.Place && row.Right == guest.Right && row.TimeMs == guest.TimeMs && row.Moved == guest.Moved);
            if (own.Count == 0 && top.Count > 0)
            {
                points.ShouldBeLessThanOrEqualTo(top[^1].Points);
                guest.Place.ShouldNotBeNull().ShouldBeGreaterThanOrEqualTo(top[^1].Place);
                (points == top[^1].Points && !accuracy).ShouldBe(guest.Place == top[^1].Place);
            }
        }
    }

    [Test]
    public void Rows_WhenTheyShareAPlace_ShouldStandInTheOrderTheyCame()
    {
        var shared = Example(QuizSamples.STATES_FILE).GetProperty("states").EnumerateObject()
            .Select(state => Read<PollControlView>(state.Value.GetProperty("pollControl").GetProperty("control")).Quiz!)
            .SelectMany(control =>
            {
                // The wall is newest first and holds the newest 21, so a later place in it came earlier.
                var rows = control.Board?.Rows ?? control.Podium?.Rows ?? [];
                return rows.Zip(rows.Skip(1))
                    .Where(pair => pair.First.Place == pair.Second.Place && control.Wall.Contains(pair.First.Name) && control.Wall.Contains(pair.Second.Name))
                    .Select(pair => (Above: control.Wall.ToList().IndexOf(pair.First.Name), Below: control.Wall.ToList().IndexOf(pair.Second.Name)));
            }).ToList();

        shared.Count.ShouldBeGreaterThan(4);
        shared.ShouldAllBe(pair => pair.Above > pair.Below);
    }

    // From the JSON alone: a pick counts from 0 and the correct option from 1.
    [Test]
    public void Picks_InEverySample_ShouldCountFromZero()
    {
        var states = Example(QuizSamples.STATES_FILE).GetProperty("states").EnumerateObject()
            .Select(state => (Guest: Read<GuestPollView>(state.Value.GetProperty("guestView")),
                View: Read<PollControlView>(state.Value.GetProperty("pollControl").GetProperty("control"))))
            .ToList();

        var shown = states.Where(state => state.View.Quiz!.Phase == QuizPhase.Shown && state.Guest.Quiz!.Answer is not null).ToList();
        var opened = states.Where(state => state.View.Quiz!.GotRight is not null).ToList();
        var picks = states.Where(state => state.Guest.Quiz!.Answer is not null)
            .Select(state => (state.Guest.Quiz!.Answer!.Pick, state.View.Options.Count)).ToList();

        shown.Select(state => state.Guest.Quiz!.Gained > 0).Distinct().Count().ShouldBe(2);
        shown.ShouldAllBe(state => (state.Guest.Quiz!.Answer!.Pick == state.View.Quiz!.Correct - 1) == state.Guest.Quiz.Gained > 0);
        opened.Count.ShouldBeGreaterThan(8);
        opened.ShouldAllBe(state => state.View.Quiz!.GotRight == state.View.Counts[state.View.Quiz.Correct!.Value - 1]);
        picks.Count.ShouldBeGreaterThan(5);
        picks.ShouldAllBe(pick => pick.Pick >= 0 && pick.Pick < pick.Count);
    }

    [Test]
    public void Picks_InTheResultsSample_ShouldBeRightExactlyWhenTheyAreTheCorrectOption()
    {
        var results = Read<QuizResults>(Example(QuizSamples.RESULTS_FILE).GetProperty("run"));

        var answers = results.People.SelectMany(person => person.Answers.Select((answer, q) => (Answer: answer, Question: results.Questions[q]))).ToList();

        answers.ShouldContain(one => one.Answer.Right);
        answers.ShouldContain(one => !one.Answer.Right && one.Answer.Pick != null);
        answers.ShouldAllBe(one => one.Answer.Right == (one.Answer.Pick == one.Question.Correct - 1));
        answers.ShouldAllBe(one => one.Answer.Pick == null || (one.Answer.Pick >= 0 && one.Answer.Pick < one.Question.Options.Count));
    }

    [Test]
    public void Results_InTheSample_ShouldAddUp()
    {
        var results = Read<QuizResults>(Example(QuizSamples.RESULTS_FILE).GetProperty("run"));

        var times = results.People.Select(person => person.Answers.Sum(answer => answer.ElapsedMs ?? 20000));
        var points = results.People.Select(person => person.Answers.Sum(answer => answer.Right ? 1000 - (answer.ElapsedMs!.Value / 20) : 0));
        var counts = results.Questions.Select((_, q) => results.People.Count(person => person.Answers[q].Pick is not null));

        results.People.Select(person => person.TimeMs).ShouldBe(times);
        results.People.Select(person => person.Points).ShouldBe(points);
        results.Questions.Select(question => question.Counts.Sum()).ShouldBe(counts);
    }

    [Test]
    public void Answered_WhileOpen_ShouldLeaveSomeOutAndNeverCountAGuestWhoHasNot()
    {
        var open = Example(QuizSamples.STATES_FILE).GetProperty("states").EnumerateObject()
            .Select(state => (state.Name, Guest: Read<GuestPollView>(state.Value.GetProperty("guestView")),
                Control: Read<PollControlView>(state.Value.GetProperty("pollControl").GetProperty("control"))))
            .Where(state => state.Control.Phase == PollPhase.Open).ToList();

        var sent = open.Where(state => state.Guest.Mine is not null).Select(state => state.Name).ToList();

        open.Count.ShouldBeGreaterThan(3);
        open.ShouldAllBe(state => state.Control.Answered > 0 && state.Control.Answered < state.Control.Quiz!.Playing);
        sent.ShouldBe(["openSent"]);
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

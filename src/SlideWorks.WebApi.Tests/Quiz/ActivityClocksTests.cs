using System.Text.Json;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Features.Quiz.Contracts;

namespace SlideWorks.WebApi.Tests.Quiz;

// ActivityClocks: everything timed moves to the moment of sending, and a poll stays as RoundClocks leaves it.
[TestFixture]
public class ActivityClocksTests
{
    private static readonly DateTimeOffset _sent = DateTimeOffset.FromUnixTimeMilliseconds(1798300000000);

    // Get ready has no clock, so only the quiz moves. opensInMs never goes below 0.
    [TestCase(1200, 1800)]
    [TestCase(5000, 0)]
    public void Restamp_WhenReady_ShouldTakeTheTimePassedOffOpensInMs(int later, int left)
    {
        var activity = Activity(Quiz(3000));
        var now = _sent.AddMilliseconds(later);

        var typed = ActivityClocks.Restamp(activity, now);
        var json = ActivityClocks.Restamp(Json(activity), now)!.Value.GetProperty("quiz");
        var view = ActivityClocks.Restamp(View(Control(3000)), now);

        (typed.Quiz!.Now, typed.Quiz.OpensInMs).ShouldBe((now.ToUnixTimeMilliseconds(), left));
        (json.GetProperty("now").GetInt64(), json.GetProperty("opensInMs").GetInt32()).ShouldBe((now.ToUnixTimeMilliseconds(), left));
        (view.Quiz!.Now, view.Quiz.OpensInMs).ShouldBe((now.ToUnixTimeMilliseconds(), left));
    }

    [Test]
    public void Restamp_WhenOpen_ShouldMoveTheClockAndTheQuiz()
    {
        var activity = Activity(Quiz(null)) with { Clock = new RoundClock(_sent.ToUnixTimeMilliseconds() + 20000, 20000, _sent.ToUnixTimeMilliseconds()) };
        var now = _sent.AddSeconds(4);

        var json = ActivityClocks.Restamp(Json(activity), now)!.Value;
        var typed = ActivityClocks.Restamp(activity, now);

        json.GetProperty("clock").GetProperty("now").GetInt64().ShouldBe(now.ToUnixTimeMilliseconds());
        json.GetProperty("quiz").GetProperty("now").GetInt64().ShouldBe(now.ToUnixTimeMilliseconds());
        json.GetProperty("quiz").GetProperty("opensInMs").ValueKind.ShouldBe(JsonValueKind.Null);
        typed.Clock!.Now.ShouldBe(now.ToUnixTimeMilliseconds());
        typed.Quiz!.Now.ShouldBe(now.ToUnixTimeMilliseconds());
    }

    [Test]
    public void Restamp_WhenAPoll_ShouldChangeNothingButTheClock()
    {
        var activity = Activity(null);
        var view = View(null);
        var now = _sent.AddSeconds(4);
        var json = Json(activity)!.Value;

        ActivityClocks.Restamp(activity, now).ShouldBe(activity);
        ActivityClocks.Restamp(view, now).ShouldBe(view);
        ActivityClocks.Restamp(Json(activity), now)!.Value.GetRawText().ShouldBe(json.GetRawText());
        ActivityClocks.Restamp((JsonElement?)null, now).ShouldBeNull();
    }

    private static QuizActivity Quiz(int? opensInMs)
        => new("run", QuizStage.Question, QuizScoringMode.Speed, 20, 3, 1, "pick", QuizPhase.Ready, opensInMs, 0, _sent.ToUnixTimeMilliseconds());

    private static QuizControl Control(int? opensInMs) => new("run", QuizStage.Question, 1, QuizScoringMode.Speed, 20, 3, 1, "pick",
        QuizPhase.Ready, opensInMs, _sent.ToUnixTimeMilliseconds(), 0, 0, 0, [], 1, null, null, null, 0, null, "Sam Rivera");

    private static PollActivity Activity(QuizActivity? quiz)
        => new(null, 1, PollPhase.Draft, "Q", [], PollPick.One, null, PollResults.AfterClose, false, null, Quiz: quiz);

    private static PollControlView View(QuizControl? quiz)
        => new(1, 4, null, 1, PollPhase.Draft, PollSettings.Default, "Q", [], 0, 0, [], false, false, false, [], Quiz: quiz);

    private static JsonElement? Json(PollActivity activity) => JsonSerializer.SerializeToElement(activity, JsonSerializerOptions.Web);
}

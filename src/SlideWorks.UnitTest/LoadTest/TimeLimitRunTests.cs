using System.Diagnostics;
using System.Net;
using System.Text;
using SlideWorks.LoadTest;

namespace SlideWorks.UnitTest.LoadTest;

// A run against a round with a time limit (--last): what each answer counts as, and the gate.
[TestFixture]
public class TimeLimitRunTests
{
    private static readonly PollWire.Refusal STALE = new(PollWire.STALE);
    private static readonly PollWire.Refusal LATE = new(PollWire.STALE, Late: true);

    // The view was asked for at 0 s and came back at 1 s, saying 30 s were left.
    private static readonly RoundEnd END = new(0, Seconds(1), TimeSpan.FromSeconds(30));

    [Test]
    public void Refusal_WhenTheAppSaysLate_ShouldReadIt()
    {
        var refusal = System.Text.Json.JsonSerializer.Deserialize<PollWire.Refusal>("""{"error":"stale","late":true,"current":{}}""", PollWire.JSON);

        refusal.ShouldBe(LATE);
    }

    [Test]
    public void Left_WhenTimeHasPassed_ShouldCountFromWhenTheViewCameBack()
    {
        END.Left(Seconds(26)).ShouldBe(TimeSpan.FromSeconds(5));
    }

    [TestCase(30, true)]
    [TestCase(30.001, false)]
    public void CertainlyOpen_WhenAsked_ShouldCountFromWhenTheViewWasAsked(double at, bool open)
    {
        END.CertainlyOpen(Seconds(at)).ShouldBe(open);
    }

    [Test]
    public void Judge_WhenAccepted_ShouldBeAccepted()
    {
        END.Judge(HttpStatusCode.OK, null, Seconds(40)).ShouldBe(AnswerVerdict.Accepted);
    }

    [Test]
    public void Judge_WhenTheServerSaysLate_ShouldBeRefusedLate()
    {
        END.Judge(HttpStatusCode.Conflict, LATE, Seconds(31)).ShouldBe(AnswerVerdict.RefusedLate);
    }

    [Test]
    public void Judge_WhenStaleAndNotLate_ShouldBeRefusedInTime()
    {
        END.Judge(HttpStatusCode.Conflict, STALE, Seconds(31)).ShouldBe(AnswerVerdict.RefusedInTime);
    }

    [Test]
    public void Judge_WhenSaidLateWhileTheRoundCertainlyHadTime_ShouldBeRefusedInTime()
    {
        END.Judge(HttpStatusCode.Conflict, LATE, Seconds(29)).ShouldBe(AnswerVerdict.RefusedInTime);
    }

    [TestCase(HttpStatusCode.TooManyRequests, "too_many_answers")]
    [TestCase(HttpStatusCode.InternalServerError, null)]
    [TestCase(HttpStatusCode.Conflict, "something_else")]
    public void Judge_WhenRefusedForAnotherReason_ShouldBeFailed(HttpStatusCode status, string? error)
    {
        END.Judge(status, new PollWire.Refusal(error), Seconds(31)).ShouldBe(AnswerVerdict.Failed);
    }

    [Test]
    public void From_WhenAnswersWereLate_ShouldCountThemApartAndPass()
    {
        var state = Run(late: 2);

        var report = LoadReport.From(Options(), state);

        report.TimeLimit.ShouldBe(new TimeLimitResult(100, 2, 0, 0, 0, 0, 40));
        report.GatePassed.ShouldBeTrue();
        report.Errors.ShouldBe(0);
        report.Table().ShouldContain("refused as too late 2 (the earliest sent 40 ms before the end)");
    }

    [Test]
    public void From_WhenAnAnswerInTimeWasRefused_ShouldFailTheGate()
    {
        var state = Run(late: 0);
        state.RecordJoined();
        state.RecordRefusedInTime();

        var report = LoadReport.From(Options(), state);

        report.GateFailures.ShouldBe(["1 answers that arrived in time were refused"]);
    }

    [Test]
    public void From_WhenLateAnswersWereSentLongBeforeTheEnd_ShouldFailTheGate()
    {
        var state = new RunState(0);
        for (var i = 0; i < 1000; i++)
        {
            state.RecordJoined();
            if (i < 50)
            {
                state.RecordWrite(5);
            }
            else
            {
                state.RecordRefusedLate(3000);
            }
        }

        var report = LoadReport.From(Options(), state);

        report.GateFailures.ShouldBe(["950 answers refused as late were sent more than 1000 ms before the end"]);
        report.Table().ShouldContain("950 of the late ones sent more than 1000 ms before the end");
    }

    [Test]
    public void From_WhenOneAnswerFailed_ShouldFailTheGate()
    {
        var state = Run(late: 0);
        state.RecordJoined();
        state.RecordAnswerFailed();

        LoadReport.From(Options(), state).GateFailures.ShouldBe(["1 answers failed for another reason"]);
    }

    [Test]
    public void From_WhenAVoterIsNotAccountedFor_ShouldFailTheGate()
    {
        var state = Run(late: 0);
        state.RecordJoined();

        LoadReport.From(Options(), state).GateFailures.ShouldBe(["100 voters are accounted for, of 101 who joined"]);
    }

    [Test]
    public async Task ActAsync_WhenRefusedAsLateAfterTheEnd_ShouldCountItAsLateAndNotAsAnError()
    {
        // 25 s were left when a view came back that had been asked for 31 s ago, and 20 s have passed since: by the latest
        // the end can be it has passed, and by the tool's timing 5 s are left.
        var now = Stopwatch.GetTimestamp();
        var state = await AnswerAsync("""{"error":"stale","late":true}""", new RoundEnd(now - Seconds(31), now - Seconds(20), TimeSpan.FromSeconds(25)));

        state.TimeLimit().ShouldSatisfyAllConditions(
            limit => limit.RefusedLate.ShouldBe(1),
            limit => limit.LateSentEarly.ShouldBe(1),
            limit => limit.EarliestLateMsBeforeEnd.ShouldNotBeNull().ShouldBeInRange(1000, 5000));
        state.ErrorCount().ShouldBe(0);
    }

    [Test]
    public async Task ActAsync_WhenRefusedAsStaleAndNotLate_ShouldCountItAsRefusedInTime()
    {
        var now = Stopwatch.GetTimestamp();
        var state = await AnswerAsync("""{"error":"stale"}""", new RoundEnd(now, now, TimeSpan.FromSeconds(5)));

        state.TimeLimit().RefusedInTime.ShouldBe(1);
        state.ErrorsByKind().ShouldContainKeyAndValue("answer: 409 stale, though it arrived in time", 1);
    }

    [Test]
    public async Task ActAsync_WhenThePhoneHasNoOpenRound_ShouldCountTheVoterAsHavingNone()
    {
        var state = await AnswerAsync("{}", new RoundEnd(0, 0, TimeSpan.Zero), phase: "closed");

        state.TimeLimit().NoRound.ShouldBe(1);
    }

    // One voter that holds a round of two options and gets 409 with `body` for its answer.
    private static async Task<RunState> AnswerAsync(string body, RoundEnd end, string phase = "open")
    {
        var state = new RunState(0);
        using var http = new HttpClient(new Refuses(body)) { BaseAddress = new Uri("http://localhost:1") };
        await using var voter = new Voter(Options(), http.BaseAddress, http, state, end: end);
        voter.Hold(new PollWire.View(new PollWire.Activity("r1", phase, ["a", "b"], "live"), null, null));

        await voter.ActAsync(TimeSpan.Zero, CancellationToken.None);

        return state;
    }

    private sealed class Refuses(string body) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            Task.FromResult(new HttpResponseMessage(HttpStatusCode.Conflict) { Content = new StringContent(body, Encoding.UTF8, "application/json") });
    }

    [Test]
    public void From_WhenThereIsNoLimit_ShouldReportNothingOfIt()
    {
        var report = LoadReport.From(LoadOptions.Parse(["--code", "1", "--no-results"]), Run(late: 0));

        report.TimeLimit.ShouldBeNull();
        report.Json().ShouldNotContain("timeLimit");
        report.Table().ShouldNotContain("time limit");
    }

    private static LoadOptions Options() => LoadOptions.Parse(["--code", "1", "--last", "5", "--no-results"]);

    private static RunState Run(int late)
    {
        var state = new RunState(0);
        for (var i = 0; i < 100; i++)
        {
            state.RecordJoined();
            state.RecordWrite(5);
        }
        for (var i = 0; i < late; i++)
        {
            state.RecordJoined();
            state.RecordRefusedLate(i == 0 ? 40 : 3);
        }
        return state;
    }

    private static long Seconds(double seconds) => (long)(seconds * Stopwatch.Frequency);
}

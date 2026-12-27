using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Features.Quiz.Contracts;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Quiz;

// Which presenter action each phase of the quiz allows (C7).
[TestFixture]
public class QuizRoundPhaseTests : QuizRoundFixture
{
    private const string REFUSED = "wrong_phase";

    private static readonly string[] _actions = ["start", "close", "time", "answer", "replay", "again"];

    // The table: each phase and the actions it allows. Every other cell is wrong_phase.
    private static readonly (string Phase, string[] Allowed)[] _table =
    [
        ("waiting", ["start"]),
        ("ready", ["start"]),
        ("open", ["close", "time"]),
        ("closed", ["answer", "replay"]),
        ("shown", ["answer", "replay"]),
        ("winners", ["again"]),
    ];

    private static IEnumerable<TestCaseData> Cells()
        => from row in _table
           from action in _actions
           select new TestCaseData(row.Phase, action, row.Allowed.Contains(action));

    [TestCaseSource(nameof(Cells))]
    public async Task Action_InEachPhase_ShouldBeAllowedOrRefused(string phase, string action, bool allowed)
    {
        var seeded = await InPhaseAsync(phase);
        var before = await StoredAsync(seeded);
        var published = Publisher.PublishedFor(seeded.DeckId).Count;

        var refusal = await ActAsync(seeded, action);

        refusal.ShouldBe(allowed ? null : REFUSED);
        if (!allowed)
        {
            (await StoredAsync(seeded)).ShouldBe(before);
            Publisher.PublishedFor(seeded.DeckId).Count.ShouldBe(published);
        }
        else if (action == "answer" && phase == "shown")
        {
            (await StoredAsync(seeded)).ShouldBe(before);
            Publisher.PublishedFor(seeded.DeckId).Count.ShouldBe(published);
        }
        else
        {
            (await StoredAsync(seeded)).ShouldNotBe(before);
            Publisher.PublishedFor(seeded.DeckId).Count.ShouldBeGreaterThan(published);
        }
    }

    private async Task<SeededPoll> InPhaseAsync(string phase)
    {
        var seeded = await SeedQuizAsync(QuizRowSeed.Settings with { Opens = SlideWorks.Core.Polls.PollOpens.Manual });
        if (phase == "winners")
        {
            await ArriveAsync(seeded, WINNERS);
            return seeded;
        }
        await ArriveAsync(seeded, Q1);
        var at = await AtAsync(seeded, 1);
        var steps = phase switch { "waiting" => 0, "ready" => 1, "open" => 2, "closed" => 3, _ => 4 };
        if (steps > 0)
        {
            await RunAsync(rounds => rounds.StartAsync(seeded.DeckId, seeded.Slide, at));
        }
        if (steps > 0)
        {
            // Past the second in which another Start is the same press.
            Clock.Advance(TimeSpan.FromSeconds(1));
        }
        if (steps > 1)
        {
            await RunAsync(rounds => rounds.StartAsync(seeded.DeckId, seeded.Slide, at));
        }
        if (steps > 2)
        {
            await RunAsync(rounds => rounds.CloseAsync(seeded.DeckId, seeded.Slide, at));
        }
        if (steps > 3)
        {
            await RunAsync(rounds => rounds.ShowAnswerAsync(seeded.DeckId, seeded.Slide, at));
        }
        return seeded;
    }

    // The code the action was refused with, or null when it was allowed.
    private async Task<string?> ActAsync(SeededPoll seeded, string action)
    {
        var at = await AtAsync(seeded, 1);
        try
        {
            await RunAsync(async rounds =>
            {
                var (deck, slide) = (seeded.DeckId, seeded.Slide);
                await (action switch
                {
                    "start" => rounds.StartAsync(deck, slide, at),
                    "close" => rounds.CloseAsync(deck, slide, at),
                    "time" => rounds.AddTimeAsync(deck, slide, new QuizTimeRequest(at.Run, at.Question, 10)),
                    "answer" => (Task)rounds.ShowAnswerAsync(deck, slide, at),
                    "replay" => rounds.ReplayAsync(deck, slide, at),
                    _ => rounds.AgainAsync(deck, slide, new QuizAgainRequest(at.Run)),
                });
            });
            return null;
        }
        catch (ConflictException refused)
        {
            return refused.Message;
        }
    }

    // Everything an action could change, as one string.
    private async Task<string> StoredAsync(SeededPoll seeded)
    {
        var run = await CurrentRunAsync(seeded);
        var rounds = await QuizRoundsAsync(seeded);
        return $"run {run.Number} {run.Step} {run.Revision}; " + string.Join("; ", rounds.Select(r =>
            $"{r.Number} {r.OpensAt != null} {r.OpenedAt != null} {r.ClosedAt != null} {r.AnswerShownAt != null} {r.LimitMs}"));
    }
}

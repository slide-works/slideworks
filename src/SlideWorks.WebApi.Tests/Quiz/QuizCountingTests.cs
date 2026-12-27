using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Features.Quiz.Data;

namespace SlideWorks.WebApi.Tests.Quiz;

// QuizCounting (C9): a run's rows as the standings take them.
[TestFixture]
public class QuizCountingTests
{
    private static readonly DateTimeOffset _start = new(2026, 12, 26, 15, 0, 0, TimeSpan.Zero);

    // correct is 1-based as stored, pick 0-based: the first and the last of four options.
    [TestCase(1, 0)]
    [TestCase(4, 3)]
    public void Rounds_WhenThePickIsTheCorrectOption_ShouldScoreIt(int correct, int pick)
    {
        var (right, wrong) = (Player("right"), Player("wrong"));
        var round = Round(1, 1, correct, closed: true);

        var rounds = QuizCounting.Rounds([round], [Answer(round, right, pick), Answer(round, wrong, pick == 0 ? 1 : 0)], [right, wrong]);
        var standings = QuizStandings.Of(rounds, QuizCounting.Entrants([right, wrong]), QuizScoringMode.Accuracy);

        rounds.Single().CorrectOption.ShouldBe(pick);
        standings.Select(s => (s.Player, s.Points)).ShouldBe([(right.Id, 1000), (wrong.Id, 0)]);
    }

    [Test]
    public void Rounds_WhenAReplayIsOnlyScheduled_ShouldCountTheOldRound()
    {
        var old = Round(1, 1, 1, closed: true);
        var replay = Round(2, 1, 2, closed: false, opened: false);

        var rounds = QuizCounting.Rounds([old, replay], [], []);

        rounds.Single().CorrectOption.ShouldBe(0);
    }

    [Test]
    public void Rounds_WhenAReplayHasOpened_ShouldCountNeither()
    {
        var old = Round(1, 1, 1, closed: true);
        var replay = Round(2, 1, 1, closed: false);

        QuizCounting.Rounds([old, replay], [], []).ShouldBeEmpty();
    }

    [Test]
    public void Rounds_ShouldBeInTheOrderPlayed()
    {
        var first = Round(1, 1, 1, closed: true);
        var second = Round(2, 2, 2, closed: true);
        var again = Round(3, 1, 3, closed: true);

        var rounds = QuizCounting.Rounds([again, first, second], [], []);

        rounds.Select(r => r.CorrectOption).ShouldBe([1, 2]);
    }

    private static PollRound Round(int number, int question, int correct, bool closed, bool opened = true) => new()
    {
        Id = Guid.NewGuid(),
        Kind = PollKind.Quiz,
        Number = number,
        Question = question,
        Correct = correct,
        LimitMs = 20000,
        OpenedAt = opened ? _start.AddMinutes(number) : null,
        ClosedAt = closed ? _start.AddMinutes(number).AddSeconds(20) : null,
    };

    private static QuizPlayer Player(string guest)
        => new() { Id = Guid.NewGuid(), GuestId = guest, Name = guest, NameKey = guest, CreatedAt = _start };

    private static PollAnswer Answer(PollRound round, QuizPlayer player, int pick)
        => new() { RoundId = round.Id, GuestId = player.GuestId, Picks = [pick], ElapsedMs = 3000 };
}

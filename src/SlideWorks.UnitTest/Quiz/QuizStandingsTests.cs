using System.Diagnostics;
using SlideWorks.Core.Polls.Quiz;

namespace SlideWorks.UnitTest.Quiz;

[TestFixture]
public class QuizStandingsTests
{
    private const int RIGHT = 1;
    private const int WRONG = 2;
    private const int LIMIT = 20_000;

    private static readonly Guid _ploy = new("00000000-0000-0000-0000-000000000001");
    private static readonly Guid _noor = new("00000000-0000-0000-0000-000000000002");
    private static readonly Guid _aiko = new("00000000-0000-0000-0000-000000000003");
    private static readonly Guid _marcus = new("00000000-0000-0000-0000-000000000004");
    private static readonly Guid _sam = new("00000000-0000-0000-0000-000000000005");

    private static QuizCountingRound Round(params (Guid Player, int Pick, int ElapsedMs)[] answers) =>
        new(RIGHT, LIMIT, answers.ToDictionary(a => a.Player, a => new QuizAnswer(a.Pick, a.ElapsedMs)));

    // In the order they came.
    private static IReadOnlyList<QuizEntrant> Players(params Guid[] players) =>
        [.. players.Select((player, index) => new QuizEntrant(player, DateTimeOffset.UnixEpoch.AddSeconds(index)))];

    [Test]
    public void Accuracy_WhenPointsAreLevel_ShouldPutLessTimeFirst()
    {
        var rows = QuizStandings.Of(
            [Round((_ploy, RIGHT, 9_000), (_noor, RIGHT, 4_000), (_aiko, RIGHT, 4_000))],
            Players(_ploy, _noor, _aiko),
            QuizScoringMode.Accuracy);

        rows.Select(r => (r.Player, r.Place, r.Points)).ShouldBe([(_noor, 1, 1000), (_aiko, 1, 1000), (_ploy, 3, 1000)]);
    }

    [Test]
    public void Speed_WhenPointsAreLevel_ShouldShareAPlace()
    {
        // 3,000 and 3,001 ms both round to 850 points: speed does not split them by time.
        var rows = QuizStandings.Of(
            [Round((_ploy, RIGHT, 3_001), (_noor, RIGHT, 3_000), (_aiko, WRONG, 1_000))],
            Players(_ploy, _noor, _aiko),
            QuizScoringMode.Speed);

        rows.Select(r => (r.Player, r.Place, r.Points)).ShouldBe([(_ploy, 1, 850), (_noor, 1, 850), (_aiko, 3, 0)]);
        QuizStandings.Lead(rows).ShouldBe(0);
    }

    [Test]
    public void Of_WhenTheSameTimeToTheMillisecond_ShouldListWhoCameFirst()
    {
        var rows = QuizStandings.Of(
            [Round((_ploy, RIGHT, 5_000), (_noor, RIGHT, 5_000))],
            Players(_noor, _ploy),
            QuizScoringMode.Accuracy);

        rows.Select(r => (r.Player, r.Place)).ShouldBe([(_noor, 1), (_ploy, 1)]);
    }

    [Test]
    public void Time_WhenAQuestionWasMissed_ShouldCountItsLimit()
    {
        // Noor joined at question 3, and Aiko never answered.
        var rows = QuizStandings.Of(
            [
                Round((_ploy, RIGHT, 2_000)),
                new QuizCountingRound(RIGHT, 30_000, new Dictionary<Guid, QuizAnswer>()),
                Round((_ploy, WRONG, 1_000), (_noor, RIGHT, 5_000)),
            ],
            Players(_ploy, _aiko, _noor),
            QuizScoringMode.Accuracy);

        rows.Select(r => (r.Player, r.TimeMs, r.Right, r.Gained))
            .ShouldBe([(_noor, 55_000, 1, 1000), (_ploy, 33_000, 1, 0), (_aiko, 70_000, 0, 0)], ignoreOrder: true);
        rows.Select(r => r.Player).ShouldBe([_ploy, _noor, _aiko]);
    }

    [Test]
    public void Of_WhenEveryoneHasNothing_ShouldShareFirstWithNoPodium()
    {
        var rows = QuizStandings.Of(
            [Round(), Round((_ploy, WRONG, 1_000))], Players(_ploy, _noor, _aiko), QuizScoringMode.Speed);

        rows.ShouldAllBe(r => r.Place == 1 && r.Points == 0 && r.Moved == 0);
        rows.Count.ShouldBe(3);
        QuizStandings.PodiumOf(rows).ShouldBeNull();
        QuizStandings.Climber(rows).ShouldBeNull();
    }

    [Test]
    public void Accuracy_WhenNobodyHasAPoint_ShouldShareFirstWhateverTheTime()
    {
        var rows = QuizStandings.Of(
            [Round((_ploy, WRONG, 9_000), (_noor, WRONG, 1_000))], Players(_ploy, _noor, _aiko), QuizScoringMode.Accuracy);

        // Still listed by time, and by who came first on an equal one.
        rows.Select(r => (r.Player, r.Place, r.Points)).ShouldBe([(_noor, 1, 0), (_ploy, 1, 0), (_aiko, 1, 0)]);
        QuizStandings.PodiumOf(rows).ShouldBeNull();
        QuizStandings.Climber(rows).ShouldBeNull();
    }

    [TestCase(QuizScoringMode.Speed)]
    [TestCase(QuizScoringMode.Accuracy)]
    public void Moved_WhenNobodyHadAPointBefore_ShouldShowNobodyClimbingOrFalling(QuizScoringMode scoring)
    {
        Guid[] all = [_ploy, _noor, _aiko, _marcus, _sam];
        var none = Round((_ploy, WRONG, 1_000), (_sam, WRONG, 9_000));
        var scored = Round((_sam, RIGHT, 1_000), (_marcus, RIGHT, 2_000));

        var rows = QuizStandings.Of([none, scored], Players(all), scoring);

        rows.Select(r => r.Player).Take(2).ShouldBe([_sam, _marcus]);
        rows.Count.ShouldBe(5);
        rows.ShouldAllBe(r => r.Moved == 0);
        QuizStandings.Climber(rows).ShouldBeNull();
    }

    [Test]
    public void Of_WhenThereIsOnePlayer_ShouldBeAloneOnThePodium()
    {
        var rows = QuizStandings.Of([Round((_ploy, RIGHT, 0))], Players(_ploy), QuizScoringMode.Speed);

        var podium = QuizStandings.PodiumOf(rows).ShouldNotBeNull();
        podium.Rows.Select(r => r.Player).ShouldBe([_ploy]);
        (podium.TiedMore, podium.SharedFirst).ShouldBe((0, 1));
        QuizStandings.Lead(rows).ShouldBeNull();
    }

    [Test]
    public void Podium_WhenThirdPlaceIsShared_ShouldCountTheOthers()
    {
        var rows = QuizStandings.Of(
            [Round((_ploy, RIGHT, 0), (_noor, RIGHT, 0), (_aiko, RIGHT, 2_000), (_marcus, RIGHT, 2_000), (_sam, RIGHT, 2_000))],
            Players(_ploy, _noor, _aiko, _marcus, _sam),
            QuizScoringMode.Speed);

        var podium = QuizStandings.PodiumOf(rows).ShouldNotBeNull();
        podium.Rows.Select(r => (r.Player, r.Place)).ShouldBe([(_ploy, 1), (_noor, 1), (_aiko, 3)]);
        (podium.TiedMore, podium.SharedFirst).ShouldBe((2, 2));
    }

    [Test]
    public void Lead_WhenFirstIsAhead_ShouldBeThePointsBetween()
    {
        var rows = QuizStandings.Of(
            [Round((_ploy, RIGHT, 2_000), (_noor, RIGHT, 5_000))], Players(_ploy, _noor), QuizScoringMode.Speed);

        QuizStandings.Lead(rows).ShouldBe(150);
    }

    [Test]
    public void Climber_ShouldBeOutsideTheTopThree()
    {
        Guid[] all = [_ploy, _noor, _aiko, _marcus, _sam];
        var first = Round((_ploy, RIGHT, 1_000), (_noor, RIGHT, 2_000), (_aiko, RIGHT, 3_000), (_marcus, RIGHT, 4_000));
        // Marcus and Sam both climb one place, Marcus into third, so the climber is Sam in fourth.
        var second = Round((_ploy, RIGHT, 0), (_marcus, RIGHT, 0), (_noor, RIGHT, 1_000), (_sam, RIGHT, 2_000));

        var rows = QuizStandings.Of([first, second], Players(all), QuizScoringMode.Speed);

        rows.Select(r => (r.Player, r.Place, r.Moved ?? 99))
            .ShouldBe([(_ploy, 1, 0), (_noor, 2, 0), (_marcus, 3, 1), (_sam, 4, 1), (_aiko, 5, -2)]);
        QuizStandings.Climber(rows).ShouldNotBeNull().Player.ShouldBe(_sam);
    }

    private static QuizStanding Row(Guid player, int place, int moved) => new(player, 0, 0, 0, place, moved, 0);

    [Test]
    public void Climber_WhenTwoClimbed_ShouldBeTheOneWhoGainedMore()
    {
        QuizStanding[] rows = [Row(_ploy, 4, 1), Row(_noor, 5, 3), Row(_aiko, 6, 2)];

        QuizStandings.Climber(rows).ShouldNotBeNull().Player.ShouldBe(_noor);
    }

    [Test]
    public void Climber_WhenTwoGainedTheSame_ShouldBeTheHigherPlace()
    {
        // The lower place is listed first, so the order of the list cannot decide it.
        QuizStanding[] rows = [Row(_noor, 6, 2), Row(_ploy, 4, 2)];

        QuizStandings.Climber(rows).ShouldNotBeNull().Player.ShouldBe(_ploy);
    }

    [Test]
    public void Climber_AfterTheFirstQuestion_ShouldBeNull()
    {
        var rows = QuizStandings.Of(
            [Round((_ploy, RIGHT, 1_000), (_noor, RIGHT, 2_000), (_aiko, RIGHT, 3_000), (_marcus, RIGHT, 4_000))],
            Players(_sam, _ploy, _noor, _aiko, _marcus),
            QuizScoringMode.Speed);

        rows.Count.ShouldBe(5);
        rows.ShouldAllBe(r => r.Moved == null);
        QuizStandings.Climber(rows).ShouldBeNull();
    }

    [Test]
    public void Of_WhenTwentyQuestionsAndTwoThousandPlayers_ShouldTakeUnderATenthOfASecond()
    {
        var ids = Enumerable.Range(0, 2_000).Select(_ => Guid.NewGuid()).ToArray();
        var rounds = Enumerable.Range(0, 20)
            .Select(q => Round([.. ids.Select((id, i) => (id, ((i + q) % 3) + 1, ((i * 7) + q) % LIMIT))]))
            .ToList();
        var players = Players(ids);
        QuizStandings.Of(rounds, players, QuizScoringMode.Accuracy);

        var watch = Stopwatch.StartNew();
        var rows = QuizStandings.Of(rounds, players, QuizScoringMode.Accuracy);
        watch.Stop();

        rows.Count.ShouldBe(2_000);
        watch.Elapsed.ShouldBeLessThan(TimeSpan.FromMilliseconds(100));
    }
}

using System.Text.Encodings.Web;
using System.Text.Json;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Quiz.Contracts;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Tests.Contracts;

// The generator of src/contracts/screens/quiz.json and quiz-results.json. Each state of the quiz is one moment seen from
// three sides: audienceState (what every phone is sent), guestView (what one phone reads) and pollControl (the presenter's
// and the big screen's). QuizRecordShapeTests holds the files to what is built here; to write them again, run that class
// with SLIDEWORKS_WRITE_SAMPLES=1.
public static class QuizSamples
{
    public const string STATES_FILE = "quiz.json";
    public const string RESULTS_FILE = "quiz-results.json";

    private const string TITLE = "On-call basics: what did you learn?";
    private const string PLOY = "Ploy";
    private const string THAI = "กิตติพงษ์ ศรีสุวรรณวงศ์ดีนะ";
    private const string ARABIC = "عبدالرحمن بن يوسف اد";
    private const string CAPTAIN = "Captain Rollback";
    private const long NOW = 1798300000000;
    private const string RUN = "3a8f5c1e-9b2d-4e7a-a6c4-0d1f8b2e5a93";
    private const int JOINED = 41;

    private static readonly IReadOnlyList<Question> _questions =
    [
        new("What do you do first when a deploy breaks the site?", "pick", ["Find out who wrote it", "Roll it back", "Fix it forward", "Wait and watch"], 2, false),
        new("An alert that needs no action should be deleted.", "true-false", ["", ""], 1, true),
        new("Who do you page when the database is full?", "pick", ["The whole team", "Whoever is on call"], 2, false),
    ];

    private static readonly IReadOnlyList<string> _wall =
    [
        "Noor", "Aiko", "Marcus", PLOY, "Quiet Otter", "Dev", "Big Tuna", "Lena", "Kofi", "Ines", "Ravi", "Pager Dodger", "Mei", "Oskar", "Fern",
        "Tomasz", "Bee", "Yuki", CAPTAIN, THAI, ARABIC,
    ];

    private static readonly JsonSerializerOptions _file = new(JsonSerializerOptions.Web) { WriteIndented = true, Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    public static string States() => Write(new Dictionary<string, object>
    {
        ["states"] = Moments().ToDictionary(moment => moment.Key, Sample),
        ["answer"] = Answer(),
    });

    public static string Results() => Write(new Dictionary<string, object>
    {
        ["list"] = new QuizResultsList(
        [
            new QuizResultsEntry(RUN, TITLE, "27 Dec 2026"),
            new QuizResultsEntry("c2e7a914-5d3b-4f08-9a61-7b4c0e2d8f35", TITLE, "20 Dec 2026"),
        ]),
        ["run"] = new QuizResults(
            TITLE,
            "27 Dec 2026",
            QuizScoringMode.Speed,
            [
                new QuizResultsQuestion(_questions[0].Text, _questions[0].Options, 2, [4, 29, 3, 2]),
                new QuizResultsQuestion(_questions[1].Text, ["True", "False"], 1, [30, 7]),
                new QuizResultsQuestion(_questions[2].Text, _questions[2].Options, 2, [6, 31]),
            ],
            [
                new QuizResultsPerson(CAPTAIN, 1, 2550, 9000, [new(1, true, 3000), new(0, true, 2000), new(1, true, 4000)]),
                new QuizResultsPerson(THAI, 2, 1700, 26000, [new(1, true, 3000), new(null, false, null), new(1, true, 3000)]),
                new QuizResultsPerson(ARABIC, 3, 850, 43000, [new(0, false, 3000), new(0, true, 3000), new(null, false, null)]),
            ]),
    });

    private static string Write(object value) => JsonSerializer.Serialize(value, _file).ReplaceLineEndings("\n") + "\n";

    // Every state of C11's and C13's tables that the server can tell apart (sending, offline and a failed tap are the
    // phone's own, over "open"), in accuracy too where the screens differ, and C12's hard cases.
    private static IEnumerable<Moment> Moments()
    {
        var noName = new Moment("startNoName", QuizStage.Start) { Name = null };
        var named = new Moment("startNamed", QuizStage.Start);
        var ready = new Moment("ready", QuizStage.Question) { Phase = QuizPhase.Ready };
        var open = new Moment("open", QuizStage.Question) { Phase = QuizPhase.Open };
        var closed = new Moment("closedAnswered", QuizStage.Question) { Phase = QuizPhase.Closed, Pick = 1 };
        var shown = new Moment("shownRight", QuizStage.Question) { Phase = QuizPhase.Shown, Pick = 1, Standing = new(850, 4, null, 1, 3000, 850) };
        var board = new Moment("boardUp", QuizStage.Board) { Question = 2, Standing = new(1700, 4, 2, 2, 9000, 850) };
        var winners = new Moment("winnersRevealingNone", QuizStage.Winners) { Question = 3, Standing = new(1700, 4, -1, 2, 29000, 0) };
        var done = winners with { Name = PLOY, Revealed = 3 };

        yield return noName;
        yield return named;
        yield return noName with { Key = "startNobodyNamed", Players = 0 };
        yield return named with { Key = "startAccuracy", Accuracy = true };
        yield return named with { Key = "startRenamed", Name = "Calm Badger", Renamed = true };
        yield return new Moment("waiting", QuizStage.Question) { Phase = QuizPhase.Waiting };
        yield return ready;
        yield return open;
        yield return open with { Key = "openAccuracy", Accuracy = true };
        yield return open with { Key = "openSent", Pick = 1 };
        yield return open with { Key = "openAssignedLate", Question = 2, Name = "Swift Heron", Assigned = true, FromQuestion = 2, Standing = new(0, 38, null, 0, 20000, 0) };
        yield return open with { Key = "openRenamed", Question = 2, Name = "Calm Badger", Renamed = true, Standing = new(850, 4, null, 1, 3000, 850) };
        yield return closed;
        yield return closed with { Key = "closedNotAnswered", Pick = null };
        yield return shown;
        yield return shown with { Key = "shownWrong", Pick = 0, Standing = new(0, 33, null, 0, 3000, 0) };
        yield return shown with { Key = "shownNoAnswer", Pick = null, Standing = new(0, 33, null, 0, 20000, 0) };
        yield return board;
        yield return board with { Key = "boardDown", Standing = new(850, 9, -3, 1, 23000, 0) };
        yield return board with { Key = "boardSame", Standing = new(1700, 4, 0, 2, 9000, 850) };
        yield return board with { Key = "boardAccuracy", Accuracy = true, Standing = new(2000, 5, 1, 2, 21000, 1000) };
        yield return board with { Key = "boardTwoPlayers", Name = THAI, Players = 2, Standing = new(1700, 1, 0, 2, 9000, 850) };
        yield return winners;
        yield return winners with { Key = "winnersRevealingThird", Revealed = 1 };
        yield return winners with { Key = "winnersRevealingSecond", Revealed = 2 };
        yield return done with { Key = "winnersDone" };
        yield return done with { Key = "winnersFirst", Name = CAPTAIN, Standing = new(2550, 1, 0, 3, 9000, 850) };
        yield return done with { Key = "winnersDoneAccuracy", Accuracy = true, Standing = new(2000, 4, 0, 2, 31000, 0) };
        yield return done with { Key = "winnersTwoPlayers", Name = THAI, Players = 2, Standing = new(2550, 1, 0, 3, 9000, 850) };
        yield return done with { Key = "winnersSharedFirst", Name = CAPTAIN, Ending = Ending.SharedFirst, Standing = new(2550, 1, 0, 3, 9000, 850) };
        yield return done with { Key = "winnersThreeShareFirst", Name = CAPTAIN, Ending = Ending.ThreeShareFirst, Standing = new(2550, 1, 0, 3, 9000, 850) };
        yield return done with { Key = "winnersSharedThird", Name = ARABIC, Ending = Ending.SharedThird, Standing = new(1700, 3, 0, 2, 12000, 0) };
        yield return done with { Key = "winnersNobodyScored", Ending = Ending.NobodyScored, Standing = new(0, 1, 0, 0, 60000, 0) };
    }

    private static object Sample(Moment moment)
    {
        var activity = Activity(moment);
        return new Dictionary<string, object>
        {
            ["audienceState"] = State(moment, activity),
            ["guestView"] = GuestView(moment, activity),
            ["pollControl"] = new PollControl("7Kq2xYp9LmQa", Control(moment, activity)) as AudienceEvent,
        };
    }

    private static Question? Current(Moment moment) => moment.Stage == QuizStage.Question ? _questions[moment.Question - 1] : null;

    private static bool HasOpened(Moment moment) => moment.Phase is QuizPhase.Open or QuizPhase.Closed or QuizPhase.Shown;

    private static IReadOnlyList<int> Counts(Question question) => question.Options.Count == 4 ? [4, 29, 3, 2] : [30, 8];

    private static int Limit(Moment moment) => moment.Accuracy ? 60 : 20;

    private static QuizScoringMode Scoring(Moment moment) => moment.Accuracy ? QuizScoringMode.Accuracy : QuizScoringMode.Speed;

    // The quiz slide's steps: start, question 1, question 2, its board, question 3, then the winners with 0 to 3 places.
    private static int Step(Moment moment) => moment.Stage switch
    {
        QuizStage.Start => 0,
        QuizStage.Question => moment.Question == 3 ? 4 : moment.Question,
        QuizStage.Board => 3,
        _ => 5 + moment.Revealed,
    };

    private static RoundClock? Clock(Moment moment) =>
        moment.Phase == QuizPhase.Open ? new RoundClock(NOW + ((Limit(moment) - 6) * 1000), Limit(moment) * 1000, NOW) : null;

    private static PollActivity Activity(Moment moment)
    {
        var question = Current(moment);
        var opened = HasOpened(moment);
        var phase = moment.Phase switch
        {
            QuizPhase.Open => PollPhase.Open,
            QuizPhase.Closed or QuizPhase.Shown => PollPhase.Closed,
            _ => PollPhase.Draft,
        };
        var quiz = new QuizActivity(
            RUN, moment.Stage, Scoring(moment), Limit(moment), _questions.Count,
            question is null ? null : moment.Question, question?.Kind, moment.Phase,
            moment.Phase == QuizPhase.Ready ? 3000 : null, moment.Revealed, NOW);
        return new PollActivity(
            opened ? $"0b7c6a52-1f0e-4f43-9d3a-5a1c2e8b7d1{moment.Question}" : null,
            1,
            phase,
            question?.Text ?? "",
            opened ? question!.Options : [],
            PollPick.One,
            null,
            PollResults.AfterClose,
            false,
            moment.Phase == QuizPhase.Shown ? question!.Correct : null,
            Clock: Clock(moment),
            Quiz: quiz);
    }

    private static AudienceEvent State(Moment moment, PollActivity activity)
    {
        var slots = new
        {
            title = TITLE,
            questions = _questions.Select((question, index) =>
            {
                var current = moment.Stage == QuizStage.Question && index == moment.Question - 1;
                IReadOnlyList<string> options = current && HasOpened(moment) && question.Kind == "pick" ? question.Options : [];
                return new { question = current ? question.Text : "", options, kind = question.Kind, leaderboard = question.Leaderboard };
            }).ToList(),
        };
        return new AudienceState(
            "7Kq2xYp9LmQa",
            43,
            AudiencePhase.Live,
            new AudienceSlide(3, 12, "quiz", JsonSerializer.SerializeToElement(slots, JsonSerializerOptions.Web), 8, Step(moment), false, "dark"),
            7,
            JsonSerializer.SerializeToElement(activity, JsonSerializerOptions.Web),
            null,
            null);
    }

    private static GuestPollView GuestView(Moment moment, PollActivity activity)
    {
        // Points and places are kept back until the answer to the last closed question is out.
        var scored = moment.Stage switch
        {
            QuizStage.Start => false,
            QuizStage.Board => true,
            QuizStage.Winners => moment.Revealed == 3,
            _ => moment.Phase == QuizPhase.Shown || (moment.Phase != QuizPhase.Closed && moment.Question > 1),
        };
        var standing = scored ? moment.Standing : null;
        var answer = moment.Pick is { } pick ? new QuizGuestAnswer(pick, 3000) : null;
        var quiz = new QuizGuest(
            moment.Name,
            moment.Assigned,
            moment.Renamed,
            moment.Name is null ? null : moment.FromQuestion,
            standing?.Points,
            standing?.Place,
            moment.Players,
            standing?.Moved,
            standing?.Right,
            standing?.TimeMs,
            standing?.Gained,
            answer);
        var mine = answer is null ? null : new MyAnswer([answer.Pick], 1, ElapsedMs: answer.ElapsedMs);
        return new GuestPollView(activity, mine, null, false, Quiz: quiz);
    }

    private static PollControlView Control(Moment moment, PollActivity activity)
    {
        var question = Current(moment);
        var opened = HasOpened(moment);
        IReadOnlyList<int> counts = opened ? Counts(question!) : [];
        var named = moment.Players;
        var wall = moment.Players switch
        {
            0 => [],
            2 => [ARABIC, THAI],
            _ => moment.Name is null || _wall.Contains(moment.Name) ? _wall : [moment.Name, .. _wall.Take(20)],
        };
        var rows = Rows(moment);
        var quiz = new QuizControl(
            RUN, moment.Stage, Step(moment), Scoring(moment), Limit(moment), _questions.Count,
            activity.Quiz!.Question, question?.Kind, moment.Phase, activity.Quiz.OpensInMs, NOW,
            named, JOINED, moment.Players, wall,
            question?.Correct,
            opened ? counts[question!.Correct - 1] : null,
            moment.Stage == QuizStage.Board ? Board(moment, rows) : null,
            moment.Stage == QuizStage.Winners && moment.Ending != Ending.NobodyScored ? Podium(moment, rows) : null,
            moment.Revealed,
            rows.Count < 2 ? null : rows[0].Points - rows[1].Points);
        return new PollControlView(
            131,
            4,
            activity.Round,
            activity.Number,
            activity.Phase,
            new PollSettings(PollPick.One, null, PollResults.AfterClose, null, PollOpens.OnArrival, PollPrivacy.Private, Limit: Limit(moment)),
            activity.Question,
            activity.Options,
            counts.Sum(),
            JOINED,
            counts,
            false,
            false,
            moment.Phase == QuizPhase.Shown,
            [],
            Clock: activity.Clock,
            Quiz: quiz);
    }

    // The first three places, from the points after the last counting round: none before a question has closed.
    private static IReadOnlyList<QuizRow> Rows(Moment moment)
    {
        if (moment.Players == 0 || moment.Stage == QuizStage.Start)
        {
            return [];
        }
        var winners = moment.Stage == QuizStage.Winners;
        var counted = moment.Stage != QuizStage.Question || moment.Phase == QuizPhase.Shown ? moment.Question : moment.Question - 1;
        if (counted == 0)
        {
            return [];
        }
        if (moment.Players == 2)
        {
            return [Row(1, THAI, winners ? 2550 : 1700, counted, 9000, 1, 0), Row(2, ARABIC, winners ? 1700 : 850, counted - 1, 26000, 2, 0)];
        }
        var (first, second, third) = moment.Ending switch
        {
            Ending.SharedFirst => ((2550, 1), (2550, 1), (850, 3)),
            Ending.ThreeShareFirst => ((2550, 1), (2550, 1), (2550, 1)),
            Ending.NobodyScored => ((0, 1), (0, 1), (0, 1)),
            _ when winners => ((2550, 1), (1800, 2), (1700, 3)),
            _ when counted == 2 => ((1850, 1), (1800, 2), (1750, 3)),
            _ => ((950, 1), (900, 2), (880, 3)),
        };
        return
        [
            Row(1, CAPTAIN, first.Item1, RightOf(first.Item1), 9000, first.Item2, 0),
            Row(2, THAI, second.Item1, RightOf(second.Item1), 12000, second.Item2, 1),
            Row(3, ARABIC, third.Item1, RightOf(third.Item1), 12000, third.Item2, -1),
        ];
    }

    private static int RightOf(int points) => (points + 999) / 1000;

    private static QuizRow Row(int id, string name, int points, int right, int timeMs, int place, int moved) =>
        new($"f4c1d7a2-6b3e-4a59-8d0f-2e9a7c5b130{id}", name, points, right, timeMs, place, moved);

    private static QuizBoard Board(Moment moment, IReadOnlyList<QuizRow> rows) =>
        new(2, rows, moment.Players > 3 ? Row(5, "Table 4 Steve", 1655, 2, 14000, 5, 6) : null);

    private static QuizPodiumView Podium(Moment moment, IReadOnlyList<QuizRow> rows) => moment.Ending switch
    {
        Ending.SharedFirst => new(rows, 0, 2),
        Ending.ThreeShareFirst => new(rows, 2, 5),
        Ending.SharedThird => new(rows, 2, 1),
        _ => new(rows, 0, 1),
    };

    private static Dictionary<string, object> Answer()
    {
        var late = new Moment("late", QuizStage.Question) { Phase = QuizPhase.Closed };
        var round = Activity(late).Round!;
        return new Dictionary<string, object>
        {
            ["request"] = new AnswerRequest(round, [1], 0),
            ["accepted"] = new MyAnswer([1], 1, ElapsedMs: 3000),
            ["late"] = new StaleAnswer(GuestView(late, Activity(late)), Late: true),
        };
    }

    private enum Ending
    {
        Clear,
        SharedFirst,
        ThreeShareFirst,
        SharedThird,
        NobodyScored,
    }

    private sealed record Question(string Text, string Kind, IReadOnlyList<string> Options, int Correct, bool Leaderboard);

    // Where the guest stands, when they may know it.
    private sealed record Standing(int Points, int Place, int? Moved, int Right, int TimeMs, int Gained);

    // One state: Key names it in the file, the rest is where the quiz is and who is looking.
    private sealed record Moment
    {
        public Moment(string key, QuizStage stage)
        {
            Key = key;
            Stage = stage;
        }

        public string Key { get; init; }

        public QuizStage Stage { get; init; }

        public QuizPhase? Phase { get; init; }

        public int Question { get; init; } = 1;

        public bool Accuracy { get; init; }

        public int Revealed { get; init; }

        public int Players { get; init; } = 38;

        public Ending Ending { get; init; }

        public string? Name { get; init; } = PLOY;

        public bool Assigned { get; init; }

        public bool Renamed { get; init; }

        public int FromQuestion { get; init; } = 1;

        public int? Pick { get; init; }

        public Standing? Standing { get; init; }
    }
}

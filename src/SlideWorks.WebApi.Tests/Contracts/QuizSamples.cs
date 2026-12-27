using System.Text.Encodings.Web;
using System.Text.Json;
using SlideWorks.Core;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Quiz.Contracts;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Tests.Contracts;

// The generator of src/contracts/screens/quiz.json and quiz-results.json. Each state of the quiz is one moment seen from
// three sides: audienceState (what every phone is sent), guestView (what one phone reads) and pollControl (the presenter's
// and the big screen's). QuizRecordShapeTests holds the files to what is built here; to write them again, run that class
// with SLIDEWORKS_WRITE_SAMPLES=1. Nothing about a standing is written by hand: the players and their answers are made up,
// and places, rows, podium, climber and lead come from QuizStandings.
public static class QuizSamples
{
    public const string STATES_FILE = "quiz.json";
    public const string RESULTS_FILE = "quiz-results.json";

    private const string TITLE = "On-call basics: what did you learn?";
    private const string PLOY = "Ploy";
    private const string PRESENTER = "Sam Rivera";
    private const string THAI = "กิตติพงษ์ ศรีสุวรรณวงศ์ดีนะ";
    private const string ARABIC = "عبدالرحمن بن يوسف اد";
    private const string CAPTAIN = "Captain Rollback";
    private const string STEVE = "Table 4 Steve";
    private const long NOW = 1798300000000;
    private const string RUN = "3a8f5c1e-9b2d-4e7a-a6c4-0d1f8b2e5a93";
    private const int JOINED = 41;

    private static readonly IReadOnlyList<Question> _questions =
    [
        new("What do you do first when a deploy breaks the site?", "pick", ["Find out who wrote it", "Roll it back", "Fix it forward", "Wait and watch"], 2, false),
        new("An alert that needs no action should be deleted.", "true-false", ["", ""], 1, true),
        new("Who do you page when the database is full?", "pick", ["The whole team", "Whoever is on call"], 2, false),
    ];

    // Everybody in the run of 38, newest first: the wall is the first 21.
    private static readonly IReadOnlyList<string> _roster =
    [
        "Noor", "Aiko", "Marcus", PLOY, "Quiet Otter", "Dev", "Big Tuna", "Lena", "Kofi", "Ines", "Ravi", "Pager Dodger", "Mei", "Oskar", "Fern",
        "Tomasz", "Bee", "Yuki", CAPTAIN, THAI, ARABIC, STEVE, "Hugo", "Priya", "Jon", "Ana", "Khun Lek", "Zoe", "Mateo", "Rin", "Olu",
        "Bright Fox", "Eva", "Tan", "Lucía", "Per", "Dana", "Mo",
    ];

    private static readonly JsonSerializerOptions _file = new(JsonSerializerOptions.Web) { WriteIndented = true, Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    public static string States() => Write(new Dictionary<string, object>
    {
        ["states"] = Moments().ToDictionary(moment => moment.Key, Sample),
        ["answer"] = Answer(),
    });

    public static string Results()
    {
        var played = DateTimeOffset.FromUnixTimeMilliseconds(NOW);
        var scoring = QuizScoringMode.Speed;
        IReadOnlyList<string> names = [CAPTAIN, THAI, ARABIC];
        IReadOnlyList<IReadOnlyList<Given?>> answers =
        [
            [Right(3000), Right(2000), Right(4000)],
            [Right(3000), null, Right(3000)],
            [Wrong(3000), Right(3000), null],
        ];
        var rounds = _questions.Select((question, q) => new QuizCountingRound(
            question.Correct,
            20000,
            names.Select((_, p) => (Player: p, Given: answers[p][q])).Where(one => one.Given is not null)
                .ToDictionary(one => PlayerId(one.Player), one => Counted(question, one.Given!)))).ToList();
        var standings = QuizStandings.Of(rounds, names.Select((_, p) => Entrant(p)).ToList(), scoring);
        var questions = _questions.Select((question, q) => new QuizResultsQuestion(
            q + 1,
            question.Text,
            question.Kind == "pick" ? question.Options : ["True", "False"],
            question.Correct,
            Counts(question, answers.Select(given => given[q]).OfType<Given>().Select(given => PickOf(question, given))))).ToList();
        var people = standings.Select(standing =>
        {
            var p = Enumerable.Range(0, names.Count).Single(index => PlayerId(index) == standing.Player);
            var picked = _questions.Select((question, q) => answers[p][q] is { } given
                ? new QuizResultsAnswer(PickOf(question, given), given.Correct, given.ElapsedMs)
                : new QuizResultsAnswer(null, false, null)).ToList();
            return new QuizResultsPerson(names[p], standing.Place, standing.Points, standing.TimeMs, picked);
        }).ToList();

        return Write(new Dictionary<string, object>
        {
            ["list"] = new QuizResultsList(
            [
                new QuizResultsEntry(RUN, TITLE, DisplayDate.Format(played)),
                new QuizResultsEntry("c2e7a914-5d3b-4f08-9a61-7b4c0e2d8f35", TITLE, DisplayDate.Format(played.AddHours(-4))),
            ]),
            ["run"] = new QuizResults(TITLE, DisplayDate.Format(played), scoring, questions, people),
        });
    }

    private static string Write(object value) => JsonSerializer.Serialize(value, _file).ReplaceLineEndings("\n") + "\n";

    // Every state of C11's and C13's tables that the server can tell apart (sending, offline and a failed tap are the
    // phone's own, over "open"), in accuracy too where the screens differ, and C12's hard cases.
    private static IEnumerable<Moment> Moments()
    {
        var noName = new Moment("startNoName", QuizStage.Start) { Name = null };
        var named = new Moment("startNamed", QuizStage.Start);
        var waiting = new Moment("waiting", QuizStage.Question) { Phase = QuizPhase.Waiting };
        var open = new Moment("open", QuizStage.Question) { Phase = QuizPhase.Open, Answers = [null] };
        var closed = new Moment("closedAnswered", QuizStage.Question) { Phase = QuizPhase.Closed };
        var shown = new Moment("shownRight", QuizStage.Question) { Phase = QuizPhase.Shown };
        var board = new Moment("boardUp", QuizStage.Board) { Question = 2, Answers = [Right(9000), Right(1000)] };
        var winners = new Moment("winnersRevealingNone", QuizStage.Winners) { Question = 3, Answers = [Right(9000), Right(1000), Wrong(3000)] };
        var done = winners with { Revealed = 3 };
        var late = new Moment("openAssignedLate", QuizStage.Question)
        {
            Phase = QuizPhase.Open, Question = 2, Name = "Swift Heron", Assigned = true, FromQuestion = 2, Answers = [null, null],
        };

        yield return noName;
        yield return named;
        yield return noName with { Key = "startNobodyNamed", Size = 0 };
        yield return named with { Key = "startAccuracy", Accuracy = true };
        yield return named with { Key = "startRenamed", Name = "Calm Badger", Renamed = true };
        yield return waiting;
        yield return late with { Key = "waitingAssigned", Phase = QuizPhase.Waiting };
        yield return waiting with { Key = "ready", Phase = QuizPhase.Ready };
        yield return open;
        yield return open with { Key = "openAccuracy", Accuracy = true };
        yield return open with { Key = "openSent", Answers = [Right(3000)] };
        yield return late;
        yield return open with { Key = "openRenamed", Question = 2, Name = "Calm Badger", Renamed = true, Answers = [Right(3000), null] };
        yield return closed;
        yield return closed with { Key = "closedNotAnswered", Answers = [null] };
        yield return closed with { Key = "closedTrueFalse", Question = 2 };
        yield return shown;
        yield return shown with { Key = "shownWrong", Answers = [Wrong(3000)] };
        yield return shown with { Key = "shownNoAnswer", Answers = [null] };
        yield return shown with { Key = "shownTrueFalse", Question = 2 };
        yield return shown with { Key = "shownLast", Question = 3 };
        yield return board;
        yield return board with { Key = "boardDown", Answers = [Right(3000), Wrong(3000)] };
        yield return board with { Key = "boardSame", Answers = [Right(5000), Right(1000)] };
        yield return board with { Key = "boardAccuracy", Accuracy = true };
        yield return board with { Key = "boardTwoPlayers", Name = THAI, Size = 2, Answers = null };
        yield return board with { Key = "boardAssigned", Name = "Swift Heron", Assigned = true, FromQuestion = 2, Answers = [null, Right(1000)] };
        yield return board with { Key = "boardAfterFirst", Question = 1, BoardAfterFirst = true, Answers = [Right(3000)] };
        yield return board with { Key = "boardNoClimber", Twist = Twist.NoClimber, Answers = [Right(5000), null] };
        yield return winners;
        yield return winners with { Key = "winnersRevealingThird", Revealed = 1 };
        yield return winners with { Key = "winnersRevealingSecond", Revealed = 2 };
        yield return done with { Key = "winnersDone" };
        yield return done with { Key = "winnersFirst", Name = CAPTAIN, Answers = null };
        yield return done with { Key = "winnersDoneAccuracy", Accuracy = true };
        yield return done with { Key = "winnersTwoPlayers", Name = THAI, Size = 2, Answers = null };
        yield return done with { Key = "winnersSharedFirst", Name = CAPTAIN, Twist = Twist.SharedFirst, Answers = null };
        yield return done with { Key = "winnersThreeShareFirst", Name = CAPTAIN, Twist = Twist.ThreeShareFirst, Answers = null };
        yield return done with { Key = "winnersFiveShareFirst", Name = CAPTAIN, Twist = Twist.FiveShareFirst, Answers = null };
        yield return done with { Key = "winnersSharedThird", Name = ARABIC, Twist = Twist.SharedThird, Answers = null };
        yield return done with { Key = "winnersNobodyScored", Twist = Twist.NobodyScored, Answers = [Wrong(3000), null, Wrong(3000)] };
    }

    private static Given Right(int elapsedMs) => new(true, elapsedMs);

    private static Given Wrong(int elapsedMs) => new(false, elapsedMs);

    // The 0-based pick of an answer. A question's Correct is 1-based.
    private static int PickOf(Question question, Given given) =>
        given.Correct ? question.Correct - 1 : question.Correct % question.Options.Count;

    // QuizStandings compares a pick with the correct option as it is, so both go in counting from 1.
    private static QuizAnswer Counted(Question question, Given given) => new(PickOf(question, given) + 1, given.ElapsedMs);

    private static IReadOnlyList<int> Counts(Question question, IEnumerable<int> picks)
    {
        var picked = picks.ToList();
        return Enumerable.Range(0, question.Options.Count).Select(option => picked.Count(pick => pick == option)).ToList();
    }

    private static Guid PlayerId(int index) => Guid.Parse($"f4c1d7a2-6b3e-4a59-8d0f-2e9a7c5b13{index:00}");

    // The roster is newest first: the further down it, the earlier they came.
    private static QuizEntrant Entrant(int index) =>
        new(PlayerId(index), DateTimeOffset.FromUnixTimeMilliseconds(NOW).AddSeconds(-index));

    // The people of one state, newest first, and which of them is looking.
    private static IReadOnlyList<Player> Players(Moment moment)
    {
        IReadOnlyList<string> names = moment.Size switch
        {
            0 => [],
            2 => [ARABIC, THAI],
            _ => _roster,
        };
        // A guest who came late, or goes by another name, is the roster's Ploy under that name. A late one is the newest.
        if (moment.Name is { } own && !names.Contains(own) && names.Count > 0)
        {
            var others = names.Where(name => name != PLOY);
            names = moment.Assigned ? [own, .. others] : names.Select(name => name == PLOY ? own : name).ToList();
        }
        return names.Select((name, index) => new Player(index, name, AnswersOf(moment, name, index))).ToList();
    }

    private static IReadOnlyList<Given?> AnswersOf(Moment moment, string name, int index)
    {
        IReadOnlyList<Given?> answers = name == moment.Name && moment.Answers is { } own ? own : Usual(moment.Twist, name, index);
        return [.. Enumerable.Range(0, _questions.Count).Select(q => q < answers.Count ? answers[q] : null)];
    }

    // What everybody answers unless a state says otherwise. Three lead, Steve is slow and then climbs, and the rest are
    // behind them: their wrong answers come in early and their right ones late.
    private static IReadOnlyList<Given?> Usual(Twist twist, string name, int index)
    {
        IReadOnlyList<Given?> leader = [Right(2000), Right(3000), Right(4000)];
        var sharing = twist switch
        {
            Twist.SharedFirst => name == THAI,
            Twist.ThreeShareFirst => name is THAI or ARABIC,
            Twist.FiveShareFirst => name is THAI or ARABIC or "Noor" or "Aiko",
            _ => false,
        };
        if (sharing || name == CAPTAIN)
        {
            return leader;
        }
        IReadOnlyList<Given?> third = [Right(3400), Right(2400), Right(12000)];
        if (name == ARABIC || (twist == Twist.SharedThird && name is "Noor" or "Aiko"))
        {
            return third;
        }
        if (name == THAI)
        {
            return [Right(2600), Right(3000), Right(10000)];
        }
        if (name == STEVE)
        {
            return [Right(16000), twist == Twist.NoClimber ? null : Right(1000), null];
        }
        IReadOnlyList<Given?> rest =
        [
            index % 4 == 3 ? Wrong(2000 + (index * 100)) : Right(5000 + (index * 200)),
            index % 3 == 0 ? Wrong(3000 + (index * 100)) : Right(12000 + (index * 200)),
            index % 2 == 0 ? Wrong(3000 + (index * 100)) : Right(15000 + (index * 100)),
        ];
        return twist == Twist.NoClimber ? [rest[0], null, rest[2]] : rest;
    }

    // One question's answers so far: while open, what has arrived in the 6 seconds gone by.
    private static IReadOnlyDictionary<Guid, QuizAnswer> Round(Moment moment, IReadOnlyList<Player> players, int question)
    {
        var open = moment.Phase == QuizPhase.Open && question == moment.Question;
        return players
            .Select(player => (player.Index, Given: player.Answers[question - 1]))
            .Where(one => one.Given is not null && (!open || one.Given.ElapsedMs <= 6000))
            .ToDictionary(
                one => PlayerId(one.Index),
                one => Counted(_questions[question - 1], moment.Twist == Twist.NobodyScored ? one.Given! with { Correct = false } : one.Given!));
    }

    // The questions whose points are in: those before the one on screen, and it too once closed.
    private static int CountedQuestions(Moment moment) => moment.Stage switch
    {
        QuizStage.Start => 0,
        QuizStage.Question => moment.Phase is QuizPhase.Closed or QuizPhase.Shown ? moment.Question : moment.Question - 1,
        _ => moment.Question,
    };

    private static IReadOnlyList<QuizStanding> Standings(Moment moment, IReadOnlyList<Player> players) => QuizStandings.Of(
        Enumerable.Range(1, CountedQuestions(moment))
            .Select(question => new QuizCountingRound(_questions[question - 1].Correct, Limit(moment) * 1000, Round(moment, players, question)))
            .ToList(),
        players.Select(player => Entrant(player.Index)).ToList(),
        Scoring(moment));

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

    private static int Limit(Moment moment) => moment.Accuracy ? 60 : 20;

    private static QuizScoringMode Scoring(Moment moment) => moment.Accuracy ? QuizScoringMode.Accuracy : QuizScoringMode.Speed;

    private static bool HasBoard(Moment moment, int index) => _questions[index].Leaderboard || (index == 0 && moment.BoardAfterFirst);

    // The quiz's steps as the server works them out from the slots.
    private static IReadOnlyList<QuizStep> Steps(Moment moment) => QuizSteps.Of(JsonSerializer.SerializeToElement(
        new { questions = _questions.Select((_, index) => new { leaderboard = HasBoard(moment, index) }) }, JsonSerializerOptions.Web));

    private static int Step(Moment moment)
    {
        var stage = Enum.Parse<QuizStepStage>(moment.Stage.ToString());
        int? question = moment.Stage is QuizStage.Question or QuizStage.Board ? moment.Question : null;
        return Steps(moment).ToList().IndexOf(new QuizStep(stage, question, moment.Revealed));
    }

    // A round's number: each question's is one more, and a draft has the number the next round gets.
    private static int Number(Moment moment) => HasOpened(moment) ? moment.Question : CountedQuestions(moment) + 1;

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
            Number(moment),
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
                return new { question = current ? question.Text : "", options, kind = question.Kind, leaderboard = HasBoard(moment, index) };
            }).ToList(),
        };
        return new AudienceState(
            "7Kq2xYp9LmQa",
            43,
            AudiencePhase.Live,
            new AudienceSlide(3, 12, "quiz", JsonSerializer.SerializeToElement(slots, JsonSerializerOptions.Web), Steps(moment).Count - 1, Step(moment), false, "dark"),
            7,
            JsonSerializer.SerializeToElement(activity, JsonSerializerOptions.Web),
            null,
            null);
    }

    private static GuestPollView GuestView(Moment moment, PollActivity activity)
    {
        var players = Players(moment);
        var own = players.SingleOrDefault(player => player.Name == moment.Name);
        // Points and places are kept back until the answer to the last closed question is out.
        var scored = moment.Stage switch
        {
            QuizStage.Start => false,
            QuizStage.Board => true,
            QuizStage.Winners => moment.Revealed == 3,
            _ => moment.Phase == QuizPhase.Shown || (moment.Phase != QuizPhase.Closed && moment.Question > 1),
        };
        var standing = scored && own is not null ? Standings(moment, players).Single(row => row.Player == PlayerId(own.Index)) : null;
        var answer = own is not null && HasOpened(moment) && Round(moment, players, moment.Question).TryGetValue(PlayerId(own.Index), out var given)
            ? new QuizGuestAnswer(given.Pick - 1, given.ElapsedMs)
            : null;
        var quiz = new QuizGuest(
            moment.Name,
            moment.Assigned,
            moment.Renamed,
            moment.Name is null ? null : moment.FromQuestion,
            standing?.Points,
            standing?.Place,
            players.Count,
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
        var players = Players(moment);
        var counts = opened ? Counts(question!, Round(moment, players, moment.Question).Values.Select(answer => answer.Pick - 1)) : [];
        var standings = Standings(moment, players);
        var podium = moment.Stage == QuizStage.Winners ? QuizStandings.PodiumOf(standings) : null;
        QuizRow ToRow(QuizStanding standing)
        {
            var name = players.Single(player => PlayerId(player.Index) == standing.Player).Name;
            return new QuizRow(standing.Player.ToString(), name, standing.Points, standing.Right, standing.TimeMs, standing.Place, standing.Moved);
        }
        var climber = QuizStandings.Climber(standings) is { } climbed ? ToRow(climbed) : null;
        var board = moment.Stage == QuizStage.Board ? new QuizBoard(moment.Question, standings.Take(3).Select(ToRow).ToList(), climber) : null;
        var quiz = new QuizControl(
            RUN, moment.Stage, Step(moment), Scoring(moment), Limit(moment), _questions.Count,
            activity.Quiz!.Question, question?.Kind, moment.Phase, activity.Quiz.OpensInMs, NOW,
            players.Count, JOINED, players.Count, players.Take(21).Select(player => player.Name).ToList(),
            question?.Correct,
            opened ? counts[question!.Correct - 1] : null,
            board,
            podium is null ? null : new QuizPodiumView(podium.Rows.Select(ToRow).ToList(), podium.TiedMore, podium.SharedFirst),
            moment.Revealed,
            QuizStandings.Lead(standings),
            PRESENTER);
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

    private static Dictionary<string, object> Answer()
    {
        var late = new Moment("late", QuizStage.Question) { Phase = QuizPhase.Closed, Answers = [null] };
        var round = Activity(late).Round!;
        return new Dictionary<string, object>
        {
            ["request"] = new AnswerRequest(round, [1], 0),
            ["accepted"] = new MyAnswer([1], 1, ElapsedMs: 3000),
            ["late"] = new StaleAnswer(GuestView(late, Activity(late)), Late: true),
        };
    }

    // How the others' answers differ from the usual, for a hard case.
    private enum Twist
    {
        None,
        SharedFirst,
        ThreeShareFirst,
        FiveShareFirst,
        SharedThird,
        NobodyScored,
        NoClimber,
    }

    private sealed record Question(string Text, string Kind, IReadOnlyList<string> Options, int Correct, bool Leaderboard);

    // A made-up answer: whether it was the right option, and when it arrived.
    private sealed record Given(bool Correct, int ElapsedMs);

    private sealed record Player(int Index, string Name, IReadOnlyList<Given?> Answers);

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

        public int Size { get; init; } = 38;

        public Twist Twist { get; init; }

        public string? Name { get; init; } = PLOY;

        public bool Assigned { get; init; }

        public bool Renamed { get; init; }

        public int FromQuestion { get; init; } = 1;

        public bool BoardAfterFirst { get; init; }

        // The guest's answers, question by question. Null is what somebody of their name usually answers.
        public IReadOnlyList<Given?>? Answers { get; init; } = [new(true, 3000), new(true, 3000), new(false, 3000)];
    }
}

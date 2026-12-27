using System.Text.Json;
using System.Text.Json.Nodes;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.Quiz.Contracts;
using SlideWorks.WebApi.Features.Quiz.Data;
using SlideWorks.WebApi.Features.Slides;
using SlideWorks.WebApi.Features.Translations;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Features.Quiz;

// What the presenter, the big screen and the room are sent of a quiz (IQuizViews, C10). What the room may not know yet is
// left out here, never sent to be hidden. Every read is untracked and nothing is written. Nothing it reads is logged.
[RegisterPerRequest(For = typeof(IQuizViews))]
public class QuizViews(
    AppDbContext db,
    IQuizSlides quizzes,
    IQuizBoards boards,
    IAudienceSessions sessions,
    IAudienceRoster roster,
    IPollTallies tallies,
    GuestSlideLanguage languages,
    IDeckTranslations translations,
    ILiveSeq seq,
    ClosedRounds closedRounds,
    TimeProvider clock) : IQuizViews
{
    private const int WALL_NAMES = 21;
    private const int BOARD_ROWS = 3;
    private const string QUESTIONS = "questions";
    private const string QUESTION = "question";
    private const string OPTIONS = "options";
    private const string KIND = "kind";
    private const string LEADERBOARD = "leaderboard";
    private const string PICK = "pick";
    private const string TRUE_FALSE = "true-false";

    public async Task<PollControlView?> ControlAsync(string deckId, int slide)
    {
        // Before the first read, as PollReader.ControlAsync does.
        var stamp = await seq.NextAsync(LiveScopes.POLL);
        if (await quizzes.FindAsync(deckId, slide) is not { } quiz)
        {
            return null;
        }
        var settings = PollSettings.Default with { Results = PollResults.AfterClose, Opens = quiz.Settings.Opens, Limit = quiz.Settings.Limit };
        var draft = new PollControlView(stamp, slide, null, 1, PollPhase.Draft, settings, "", [], 0, 0, [], false, false, false, []);
        if (await LiveSessionAsync(deckId) is not { } sessionId)
        {
            return draft;
        }
        var joined = await roster.CountAsync(sessionId.ToString());
        if (await RunAsync(quiz.Slide.Id, sessionId) is not { } run)
        {
            return draft with { Joined = joined };
        }
        // The quiz's own joined is every guest of the session, as Ready is every name: a locked phone stays in both.
        var guests = await roster.JoinedAsync(sessionId.ToString());

        var at = await OnScreenAsync(quiz, run);
        // The standings first: every player in them is then among the players read after.
        var standings = await boards.OfAsync(run.Id);
        var players = await db.QuizPlayers.AsNoTracking().Where(p => p.SessionId == sessionId)
            .Select(p => new { p.Id, p.Name, p.CreatedAt }).ToListAsync();
        var names = players.ToDictionary(p => p.Id, p => p.Name);
        QuizRow Row(QuizStanding s) => new(s.Player.ToString(), names[s.Player], s.Points, s.Right, s.TimeMs, s.Place, s.Moved);

        var question = at.Step.Question is { } number && at.Step.Stage == QuizStepStage.Question ? quiz.Content.Questions[number - 1] : null;
        var (text, options) = question is null ? ("", (IReadOnlyList<string>)[]) : (question.Question, []);
        var answered = 0;
        IReadOnlyList<int> counts = [];
        // What the poll's own field says: the guests now, or, once the round closed, the guests then.
        var there = joined;
        RoundClock? roundClock = null;
        if (at.Round is { OpenedAt: not null } round)
        {
            if (round.ClosedAt is null)
            {
                options = question!.Options;
                var tally = await tallies.ReadAsync(round.Id.ToString(), options.Count);
                (answered, counts) = (tally.Answered, tally.Counts);
                roundClock = RoundClocks.Of(round.ClosesAt, round.LimitMs, clock.GetUtcNow());
            }
            else
            {
                var final = await FinalAsync(round);
                (text, options, answered, counts) = (final.Question ?? "", final.Options, final.Answered, final.Counts);
                there = round.JoinedAtClose ?? joined;
            }
        }
        var correct = question is null ? (int?)null : at.Round?.Correct ?? quiz.Settings.Correct[at.Step.Question!.Value - 1];
        var gotRight = at.Round?.OpenedAt is not null && correct is { } right && right <= counts.Count ? counts[right - 1] : (int?)null;

        var climbed = QuizStandings.Climber(standings);
        var climber = climbed is null ? null : Row(climbed);
        var board = at.Step.Stage == QuizStepStage.Board
            ? new QuizBoard(at.Step.Question!.Value, [.. standings.Take(BOARD_ROWS).Select(Row)], climber)
            : null;
        var podium = at.Step.Stage == QuizStepStage.Winners && QuizStandings.PodiumOf(standings) is { } won
            ? new QuizPodiumView([.. won.Rows.Select(Row)], won.TiedMore, won.SharedFirst)
            : null;

        var now = clock.GetUtcNow();
        var control = new QuizControl(
            run.Id.ToString(),
            StageOf(at.Step),
            at.StepNumber,
            run.Scoring,
            quiz.Settings.Limit,
            quiz.Content.Questions.Count,
            question is null ? null : at.Step.Question,
            question is null ? null : KindOf(question),
            at.Phase,
            OpensIn(at, now),
            now.ToUnixTimeMilliseconds(),
            players.Count,
            guests,
            standings.Count,
            [.. players.OrderByDescending(p => p.CreatedAt).ThenBy(p => p.Id).Take(WALL_NAMES).Select(p => p.Name)],
            correct,
            gotRight,
            board,
            podium,
            at.Step.Revealed,
            QuizStandings.Lead(standings),
            await PresenterAsync(deckId));

        return draft with
        {
            Round = at.Round?.OpenedAt is null ? null : at.Round.Id.ToString(),
            Number = at.Number,
            Phase = PhaseOf(at),
            Question = text,
            Options = options,
            Answered = answered,
            Joined = there,
            Counts = counts,
            AnswerShown = at.Phase == QuizPhase.Shown,
            Clock = roundClock,
            Quiz = control,
        };
    }

    public async Task<PollActivity?> ActivityAsync(string deckId, Guid sessionId, int slide, string? language)
    {
        if (await quizzes.FindAsync(deckId, slide) is not { } quiz || await RunAsync(quiz.Slide.Id, sessionId) is not { } run)
        {
            return null;
        }
        var at = await OnScreenAsync(quiz, run);
        var opened = at.Round?.OpenedAt is null ? null : at.Round;
        var (text, options) = await ContentAsync(quiz, at, language);
        var number = at.Step.Stage == QuizStepStage.Question ? at.Step.Question : null;
        var now = clock.GetUtcNow();
        var activity = new QuizActivity(
            run.Id.ToString(),
            StageOf(at.Step),
            run.Scoring,
            quiz.Settings.Limit,
            quiz.Content.Questions.Count,
            number,
            number is { } asked ? KindOf(quiz.Content.Questions[asked - 1]) : null,
            at.Phase,
            OpensIn(at, now),
            at.Step.Revealed,
            now.ToUnixTimeMilliseconds());
        return new PollActivity(
            opened?.Id.ToString(),
            at.Number,
            PhaseOf(at),
            text,
            options,
            PollPick.One,
            null,
            PollResults.AfterClose,
            false,
            at.Phase == QuizPhase.Shown ? opened!.Correct : null,
            Clock: at.Phase == QuizPhase.Open ? RoundClocks.Of(opened!.ClosesAt, opened.LimitMs, now) : null,
            Quiz: activity);
    }

    public async Task<AudienceSlide> SlotsForGuestsAsync(string deckId, AudienceSlide current)
    {
        if (current.Layout != QuizContent.LAYOUT || !ListsQuestions(current.Slots))
        {
            return current;
        }

        var (shown, withOptions) = await MayShowAsync(deckId, current);
        var slots = JsonObject.Create(current.Slots)!;
        var questions = slots[QUESTIONS]!.AsArray();
        // Built from what a phone may have, never by taking things off, so a slot added later isn't sent by default.
        slots[QUESTIONS] = new JsonArray([.. questions.Select((node, index) => (JsonNode)ForGuests(node as JsonObject, index + 1 == shown, withOptions))]);
        return current with { Slots = JsonSerializer.SerializeToElement(slots) };
    }

    private static JsonObject ForGuests(JsonObject? question, bool shown, bool withOptions) => new()
    {
        [QUESTION] = (shown ? question?[QUESTION]?.DeepClone() : null) ?? "",
        [OPTIONS] = (shown && withOptions ? question?[OPTIONS]?.DeepClone() : null) ?? new JsonArray(),
        [KIND] = question?[KIND] is JsonValue kind && kind.TryGetValue(out string? name) && name == TRUE_FALSE ? TRUE_FALSE : PICK,
        [LEADERBOARD] = question?[LEADERBOARD] is JsonValue board && board.TryGetValue(out bool after) && after,
    };

    private static bool ListsQuestions(JsonElement slots)
        => slots.ValueKind == JsonValueKind.Object
            && slots.TryGetProperty(QUESTIONS, out var questions)
            && questions.ValueKind == JsonValueKind.Array
            && questions.EnumerateArray().Any(q => q.ValueKind == JsonValueKind.Object);

    // The one question (1-based) a phone may have the text of, or null, and whether it may have its options too: what both
    // the step being sent and the run allow.
    private async Task<(int? Question, bool Options)> MayShowAsync(string deckId, AudienceSlide current)
    {
        var steps = QuizSteps.Of(current.Slots);
        if (current.Step < 0 || current.Step >= steps.Count || steps[current.Step] is not { Stage: QuizStepStage.Question } sent
            || await LiveSessionAsync(deckId) is not { } sessionId
            || await quizzes.FindAsync(deckId, current.Index) is not { } quiz
            || await RunAsync(quiz.Slide.Id, sessionId) is not { } run)
        {
            return (null, false);
        }
        var at = await OnScreenAsync(quiz, run);
        return at.Step.Stage == QuizStepStage.Question && at.Step.Question == sent.Question
            ? (sent.Question, at.Phase is QuizPhase.Open or QuizPhase.Closed or QuizPhase.Shown)
            : (null, false);
    }

    // The question and options of the activity, in the reader's language: none outside a question, no options before the
    // opening, and a closed round's as it ran with them.
    private async Task<(string Question, IReadOnlyList<string> Options)> ContentAsync(QuizSlide quiz, OnScreen at, string? language)
    {
        if (at.Step is not { Stage: QuizStepStage.Question, Question: { } number })
        {
            return ("", []);
        }
        var closed = at.Round is { ClosedAt: not null } round ? await FinalAsync(round) : null;
        var asked = quiz.Content.Questions[number - 1];
        var (question, options) = closed is null ? (asked.Question, asked.Options) : (closed.Question ?? "", closed.Options);
        if (language is not null)
        {
            var settings = await translations.ForDeckAsync(quiz.Slide.DeckId);
            if (closed is not null)
            {
                PutAsRan(quiz.Slide, number, asked.Kind, closed.Question ?? "", closed.Options);
            }
            var merged = QuizContent.Of((await languages.MergeAsync(quiz.Slide, language, settings)).Slots.GetRawText()).Questions[number - 1];
            (question, options) = (merged.Question, merged.Options);
        }
        return (question, at.Phase is QuizPhase.Open or QuizPhase.Closed or QuizPhase.Shown ? options : []);
    }

    // Puts the question as the closed round ran it on the slide, so a translation shows only while it still matches. The
    // slide is this call's own untracked row, so nothing is saved.
    private static void PutAsRan(Slide slide, int number, QuizQuestionKind kind, string asRan, IReadOnlyList<string> options)
    {
        var slots = JsonNode.Parse(slide.SlotsJson)!.AsObject();
        var question = slots[QUESTIONS]![number - 1]!.AsObject();
        question[QUESTION] = asRan;
        if (kind == QuizQuestionKind.Pick)
        {
            question[OPTIONS] = new JsonArray([.. options.Select(option => (JsonNode?)JsonValue.Create(option))]);
        }
        slide.SlotsJson = slots.ToJsonString();
    }

    private async Task<Guid?> LiveSessionAsync(string deckId)
        => await sessions.ForDeckAsync(deckId) is { Phase: AudiencePhase.Live, SessionId: { } id } ? Guid.Parse(id) : null;

    private Task<QuizRun?> RunAsync(Guid slideId, Guid sessionId)
        => db.QuizRuns.AsNoTracking().Where(r => r.SlideId == slideId && r.SessionId == sessionId)
            .OrderByDescending(r => r.Number).FirstOrDefaultAsync();

    // The run's step, and on a question the round that stands for it: the unclosed one, else the last opened one (a dropped
    // round never counts). A step the slide no longer has reads as the start.
    private async Task<OnScreen> OnScreenAsync(QuizSlide quiz, QuizRun run)
    {
        using var slots = JsonDocument.Parse(quiz.Slide.SlotsJson);
        var steps = QuizSteps.Of(slots.RootElement);
        var stepNumber = run.Step >= 0 && run.Step < steps.Count ? run.Step : 0;
        var step = steps[stepNumber];
        var rounds = await db.PollRounds.AsNoTracking()
            .Where(r => r.SlideId == quiz.Slide.Id && r.SessionId == run.SessionId && r.Kind == PollKind.Quiz)
            .Select(r => new RoundRow(r.Id, r.Number, r.OpenedAt, r.ClosedAt, r.AnswerShownAt, r.LimitMs, r.ClosesAt, r.JoinedAtClose, r.QuizRunId, r.Question, r.Correct, r.OpensAt))
            .ToListAsync();
        var next = rounds.Count == 0 ? 1 : rounds.Max(r => r.Number) + 1;
        if (step.Stage != QuizStepStage.Question)
        {
            return new OnScreen(step, stepNumber, null, null, next);
        }
        var mine = rounds.Where(r => r.QuizRunId == run.Id && r.Question == step.Question).ToList();
        var round = mine.SingleOrDefault(r => r.ClosedAt == null) ?? mine.Where(r => r.OpenedAt != null).MaxBy(r => r.Number);
        var phase = round switch
        {
            null => QuizPhase.Waiting,
            { OpenedAt: null } => QuizPhase.Ready,
            { ClosedAt: null } => QuizPhase.Open,
            { AnswerShownAt: null } => QuizPhase.Closed,
            _ => QuizPhase.Shown,
        };
        return new OnScreen(step, stepNumber, phase, round, round?.Number ?? next);
    }

    // The name phones show for the presenter, as GuestViews reads it.
    private async Task<string> PresenterAsync(string deckId)
    {
        var owner = await db.Decks.AsNoTracking().Where(d => d.Id == deckId).Select(d => d.OwnerId).SingleAsync();
        return await db.Users.AsNoTracking().Where(u => u.Id == owner).Select(u => u.Name).SingleAsync();
    }

    // Loaded and parsed once for everyone who reads the closed round, as a poll's is.
    private async Task<ClosedRoundFacts> FinalAsync(RoundRow round)
        => await closedRounds.ReadAsync(round.Id, round.ClosedAt!.Value)
            ?? throw new InvalidOperationException($"Quiz round {round.Id} was reopened, which a quiz never does.");

    private static PollPhase PhaseOf(OnScreen at) => at.Phase switch
    {
        QuizPhase.Open => PollPhase.Open,
        QuizPhase.Closed or QuizPhase.Shown => PollPhase.Closed,
        _ => PollPhase.Draft,
    };

    private static int? OpensIn(OnScreen at, DateTimeOffset now)
        => at.Phase == QuizPhase.Ready && at.Round?.OpensAt is { } opensAt
            ? (int)Math.Max(0, (opensAt - now).TotalMilliseconds)
            : null;

    private static QuizStage StageOf(QuizStep step) => step.Stage switch
    {
        QuizStepStage.Start => QuizStage.Start,
        QuizStepStage.Question => QuizStage.Question,
        QuizStepStage.Board => QuizStage.Board,
        _ => QuizStage.Winners,
    };

    private static string KindOf(QuizQuestion question) => question.Kind == QuizQuestionKind.TrueFalse ? TRUE_FALSE : PICK;

    // Phase and Round are there on a question only. Number is the round's, or the one the next round gets.
    private sealed record OnScreen(QuizStep Step, int StepNumber, QuizPhase? Phase, RoundRow? Round, int Number);

    // A round without its Final: every phone reads these at once, once for each round of the quiz.
    private sealed record RoundRow(
        Guid Id, int Number, DateTimeOffset? OpenedAt, DateTimeOffset? ClosedAt, DateTimeOffset? AnswerShownAt, int? LimitMs, DateTimeOffset? ClosesAt,
        int? JoinedAtClose, Guid? QuizRunId, int? Question, int? Correct, DateTimeOffset? OpensAt);
}

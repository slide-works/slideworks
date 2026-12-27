using System.Text.Json;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Activity;
using SlideWorks.WebApi.Features.Clock;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.Quiz.Contracts;
using SlideWorks.WebApi.Features.Quiz.Data;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.Presenting;

namespace SlideWorks.WebApi.Features.Quiz;

// IQuizRounds, whose comments are the contract. Every write is one transaction under the deck's lock that reads what it
// decides on after taking it, so presenters, devices, the clock, arrivals and the end of the talk run one at a time across
// instances: the second finds what the first left and is refused or does nothing. A change that isn't committed is rolled
// back, so a refusal needs no undoing. Runs are read untracked and changed with ExecuteUpdate, and a round is read in the
// transaction that changes it.
[RegisterPerRequest(For = typeof(IQuizRounds))]
public class QuizRounds(
    AppDbContext db,
    IQuizSlides quizzes,
    IQuizViews views,
    QuizRoundRows rows,
    IPresentations presentations,
    IAudienceRoster roster,
    IActivityLog activity,
    IAudienceRelay relay,
    IPollPublisher publisher,
    ICurrentActor actor,
    IRoundDeadlines deadlines,
    IReceivedAnswers received,
    TimeProvider clock,
    ILogger<QuizRounds> logger) : IQuizRounds
{
    private const string NOT_A_QUIZ = "Quiz not found";
    private const string DELETED_SLIDE = "a deleted slide";

    // Who the change log names when the clock did it: no person did.
    private const string SYSTEM_ACTOR = "SlideWorks";

    private const int ADDED_SECONDS = 10;

    // How long a close waits for the answers already received, so that they are in its Final: the clock's, which nobody is
    // waiting on, and the presenter's.
    private static readonly TimeSpan _timedCloseWait = TimeSpan.FromSeconds(2);
    private static readonly TimeSpan _handCloseWait = TimeSpan.FromMilliseconds(500);

    // Get ready: how long a scheduled question waits before it opens.
    private static readonly TimeSpan _getReady = TimeSpan.FromSeconds(3);

    // How long after a question is scheduled a Start is taken as the press that scheduled it, sent again.
    private static readonly TimeSpan _sameStart = TimeSpan.FromSeconds(1);

    public async Task<PollControlView> StartAsync(string deckId, int slide, QuizActionRequest at)
    {
        var again = false;
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            await LockDeckAsync(deckId);
            var on = await QuestionOnScreenAsync(deckId, slide, at);
            if (on.Phase == QuizPhase.Waiting)
            {
                await EndUnclosedAsync(on.Run.SessionId);
                await ScheduleAsync(on.Quiz, on.Run, on.Question);
            }
            else if (on.Phase == QuizPhase.Ready)
            {
                again = clock.GetUtcNow() < on.Round!.OpensAt - _getReady + _sameStart;
                if (!again)
                {
                    await OpenAsync(on.Round, on.Quiz.Settings, clock.GetUtcNow());
                }
            }
            else
            {
                throw WrongPhase();
            }
            if (!again)
            {
                await RecordAsync(deckId, $"started quiz question {on.Question} on slide {slide}");
                await transaction.CommitAsync();
            }
        }
        if (again)
        {
            return await ViewAsync(deckId, slide);
        }
        deadlines.Changed();
        return await AnnounceAsync(deckId, slide);
    }

    public async Task<PollControlView?> CloseAsync(string deckId, int slide, QuizActionRequest at)
    {
        bool readable;
        // Before the transaction: the answers need the round's lock.
        await WaitForAnswersAsync(at);
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            await LockDeckAsync(deckId);
            var row = await SlideAtAsync(deckId, slide);
            readable = await FindAsync(deckId, slide, row) != null;
            var session = await LiveSessionAsync(deckId);
            var round = session == null ? null : await rows.UnclosedAsync(session.Value);
            var openHere = round is { OpenedAt: not null } && round.SlideId == row?.Id;
            if (!readable && !openHere)
            {
                throw new NotFoundException(NOT_A_QUIZ);
            }
            if (session == null)
            {
                throw new ConflictException(PollRefusals.NOT_LIVE);
            }
            await RequireOnScreenAsync(deckId, slide);
            if (!openHere || !Is(round!.QuizRunId, at.Run) || at.Question != round.Question)
            {
                throw WrongPhase();
            }
            var ended = await EndRoundAsync(round);
            await RecordAsync(deckId, ended.Summary);
            await transaction.CommitAsync();
        }
        deadlines.Changed();
        await PublishAsync(deckId, slide);
        // A slide that no longer reads as a quiz has no view to give.
        return readable ? await ViewAsync(deckId, slide) : null;
    }

    public async Task<PollControlView> AddTimeAsync(string deckId, int slide, QuizTimeRequest at)
    {
        if (at.Seconds != ADDED_SECONDS)
        {
            throw new BadRequestException($"seconds: must be {ADDED_SECONDS}");
        }
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            await LockDeckAsync(deckId);
            var on = await QuestionOnScreenAsync(deckId, slide, new QuizActionRequest(at.Run, at.Question));
            if (on.Phase != QuizPhase.Open)
            {
                throw WrongPhase();
            }
            var round = on.Round!;
            await db.LockAsync(Polls.Polls.RoundLock(round.Id));
            // The same instant as the answers' rule: at ClosesAt there is still time.
            if (round.ClosesAt is not { } closesAt || clock.GetUtcNow() > closesAt)
            {
                throw WrongPhase();
            }
            round.ClosesAt = closesAt.AddSeconds(ADDED_SECONDS);
            round.LimitMs += ADDED_SECONDS * 1000;
            await db.SaveChangesAsync();
            await RecordAsync(deckId, $"added {ADDED_SECONDS} seconds to quiz question {on.Question} on slide {slide}");
            await transaction.CommitAsync();
        }
        deadlines.Changed();
        return await AnnounceAsync(deckId, slide);
    }

    public async Task<PollControlView> ShowAnswerAsync(string deckId, int slide, QuizActionRequest at)
    {
        bool shown;
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            await LockDeckAsync(deckId);
            var on = await QuestionOnScreenAsync(deckId, slide, at);
            if (on.Phase is not (QuizPhase.Closed or QuizPhase.Shown))
            {
                throw WrongPhase();
            }
            shown = on.Phase == QuizPhase.Shown;
            if (!shown)
            {
                on.Round!.AnswerShownAt = clock.GetUtcNow();
                await db.SaveChangesAsync();
                await RecordAsync(deckId, $"showed answer of quiz question {on.Question} on slide {slide}");
                await transaction.CommitAsync();
            }
        }
        return shown ? await ViewAsync(deckId, slide) : await AnnounceAsync(deckId, slide);
    }

    public async Task<PollControlView> ReplayAsync(string deckId, int slide, QuizActionRequest at)
    {
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            await LockDeckAsync(deckId);
            var on = await QuestionOnScreenAsync(deckId, slide, at);
            if (on.Phase is not (QuizPhase.Closed or QuizPhase.Shown))
            {
                throw WrongPhase();
            }
            await EndUnclosedAsync(on.Run.SessionId);
            await ScheduleAsync(on.Quiz, on.Run, on.Question);
            await RecordAsync(deckId, $"replayed quiz question {on.Question} on slide {slide}");
            await transaction.CommitAsync();
        }
        deadlines.Changed();
        return await AnnounceAsync(deckId, slide);
    }

    public async Task<PollControlView> AgainAsync(string deckId, int slide, QuizAgainRequest at)
    {
        List<int> winners;
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            await LockDeckAsync(deckId);
            var (quiz, run) = await RunOnScreenAsync(deckId, slide, at.Run);
            var steps = StepsOf(quiz.Slide.SlotsJson);
            if (StepOf(steps, run.Step) is not { Stage: QuizStepStage.Winners })
            {
                throw WrongPhase();
            }
            winners = [.. Enumerable.Range(0, steps.Count).Where(i => steps[i].Stage == QuizStepStage.Winners)];
            await EndUnclosedAsync(run.SessionId);
            await AddRunAsync(quiz, run.SessionId, step: 0, run);
            await RecordAsync(deckId, $"started the quiz on slide {slide} again");
            await transaction.CommitAsync();
        }
        deadlines.Changed();
        await MoveToStartAsync(deckId, slide, winners);
        return await AnnounceAsync(deckId, slide);
    }

    public async Task ArriveAsync(string deckId, int slide, int step, Func<Task<bool>>? isCurrent = null)
    {
        var publish = new List<int>();
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            await LockDeckAsync(deckId);
            if (isCurrent != null && !await isCurrent())
            {
                return;
            }
            if (await LiveSessionAsync(deckId) is not { } session)
            {
                return;
            }
            var row = await SlideAtAsync(deckId, slide);
            var steps = row?.Layout == QuizContent.LAYOUT ? StepsOf(row.SlotsJson) : [];
            var quiz = await FindAsync(deckId, slide, row);
            var run = steps.Count == 0 ? null : await CurrentRunAsync(row!.Id, session);
            var at = Math.Clamp(step, 0, Math.Max(steps.Count - 1, 0));
            var reached = StepOf(steps, at) is { Stage: QuizStepStage.Question } shows ? shows.Question : null;

            var changed = false;
            if (run == null && quiz != null)
            {
                run = await AddRunAsync(quiz, session, at, previous: null);
                changed = true;
            }
            else if (run != null && run.Step != at)
            {
                await db.QuizRuns.Where(r => r.Id == run.Id).ExecuteUpdateAsync(set => set.SetProperty(r => r.Step, at));
                changed = true;
            }

            // What was left behind: the unclosed round, unless it is the reached question's in the current run.
            if (await rows.UnclosedAsync(session) is { } round && !(run != null && round.QuizRunId == run.Id && round.Question == reached))
            {
                var ended = await EndRoundAsync(round);
                if (round.OpenedAt != null)
                {
                    await RecordAsync(deckId, ended.Summary);
                }
                if (ended.Slide is { } left)
                {
                    publish.Add(left);
                }
                changed = true;
            }

            if (run != null && quiz != null && reached is { } question && quiz.Settings.Opens == PollOpens.OnArrival
                && await RoundOfAsync(run.Id, question) == null)
            {
                await ScheduleAsync(quiz, run, question);
                changed = true;
            }

            if (!changed)
            {
                return;
            }
            if (run != null)
            {
                publish.Add(slide);
            }
            await transaction.CommitAsync();
        }
        deadlines.Changed();
        await PublishAsync(deckId, [.. publish.Distinct()]);
    }

    public async Task<bool> OpenDueAsync(Guid roundId)
    {
        if (await DeckOfAsync(roundId) is not { } deckId)
        {
            return false;
        }
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            await LockDeckAsync(deckId);
            // Read again under the lock: the presenter or another instance may have opened or dropped it.
            var now = clock.GetUtcNow();
            var round = await db.PollRounds.SingleOrDefaultAsync(r => r.Id == roundId && r.Kind == PollKind.Quiz && r.OpenedAt == null && r.ClosedAt == null);
            if (round?.OpensAt is not { } opensAt || opensAt > now)
            {
                return false;
            }
            var row = await PlaceOfAsync(round);
            // An ended session's round is dropped, so that it doesn't wait for ever.
            var ended = await LiveSessionAsync(deckId) != round.SessionId;
            var quiz = ended || row.DeletedAt != null ? null : await quizzes.FindAsync(deckId, row.Position + 1);
            // Moving slides doesn't take this lock, so the slide read by number may be another by now.
            if (!ended && quiz?.Slide.Id != round.SlideId && (quiz != null || await PlaceOfAsync(round) != row))
            {
                return false;
            }
            if (quiz == null || round.Question > quiz.Content.Questions.Count)
            {
                await EndRoundAsync(round);
            }
            else
            {
                await OpenAsync(round, quiz.Settings, now);
                await RecordBySystemAsync(deckId, $"opened quiz question {round.Question} on slide {row.Position + 1}");
            }
            await transaction.CommitAsync();
        }
        deadlines.Changed();
        return true;
    }

    public async Task<bool> CloseDueAsync(Guid roundId)
    {
        if (await DeckOfAsync(roundId) is not { } deckId)
        {
            return false;
        }
        await received.WhenStoredAsync(roundId, _timedCloseWait);
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            await LockDeckAsync(deckId);
            // Read again under the lock: the presenter or another instance may have closed it, or added time.
            var round = await db.PollRounds.SingleOrDefaultAsync(r => r.Id == roundId && r.Kind == PollKind.Quiz && r.OpenedAt != null && r.ClosedAt == null);
            if (round?.ClosesAt is not { } closesAt || closesAt + RoundDeadlines.Grace > clock.GetUtcNow())
            {
                return false;
            }
            var ended = await EndRoundAsync(round);
            await RecordBySystemAsync(deckId, $"{ended.Closed} when time ran out with {ended.Answers}");
            await transaction.CommitAsync();
        }
        deadlines.Changed();
        return true;
    }

    public async Task AnnounceAsync(Guid roundId)
    {
        var found = await db.PollRounds.AsNoTracking()
            .Where(r => r.Id == roundId && r.Kind == PollKind.Quiz)
            .Join(db.Slides, r => r.SlideId, s => (Guid?)s.Id, (_, s) => new { s.DeckId, s.Position, s.DeletedAt })
            .SingleOrDefaultAsync();
        if (found == null)
        {
            return;
        }
        // A slide deleted since has no number to publish.
        await PublishAsync(found.DeckId, found.DeletedAt == null ? [found.Position + 1] : []);
    }

    public async Task EndSessionAsync(string deckId, Guid sessionId)
    {
        Ended ended;
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            await LockDeckAsync(deckId);
            if (await rows.UnclosedAsync(sessionId) is not { } round)
            {
                return;
            }
            ended = await EndRoundAsync(round);
            if (round.OpenedAt != null)
            {
                await RecordAsync(deckId, ended.Summary);
            }
            await transaction.CommitAsync();
        }
        deadlines.Changed();
        await PublishAsync(deckId, ended.Slide is { } slide ? [slide] : []);
    }

    // The presenter's close, ahead of its checks: waits for the answers of the open round it names, when it names one.
    private async Task WaitForAnswersAsync(QuizActionRequest at)
    {
        if (!Guid.TryParse(at.Run, out var run))
        {
            return;
        }
        var open = await db.PollRounds.AsNoTracking()
            .Where(r => r.QuizRunId == run && r.Question == at.Question && r.Kind == PollKind.Quiz && r.OpenedAt != null && r.ClosedAt == null)
            .Select(r => (Guid?)r.Id)
            .SingleOrDefaultAsync();
        if (open is { } round)
        {
            await received.WhenStoredAsync(round, _handCloseWait);
        }
    }

    private static ConflictException WrongPhase() => new(PollRefusals.WRONG_PHASE);

    private static bool Is(Guid? id, string? sent) => Guid.TryParse(sent, out var parsed) && parsed == id;

    private static IReadOnlyList<QuizStep> StepsOf(string slotsJson)
    {
        using var slots = JsonDocument.Parse(slotsJson);
        return QuizSteps.Of(slots.RootElement);
    }

    private static QuizStep? StepOf(IReadOnlyList<QuizStep> steps, int step) => step >= 0 && step < steps.Count ? steps[step] : null;

    // What the slots say, or null when they no longer read as a quiz: they can change or break while a round runs.
    private static QuizContent? ContentOf(string layout, string slotsJson)
    {
        if (layout != QuizContent.LAYOUT)
        {
            return null;
        }
        try
        {
            return QuizContent.Of(slotsJson);
        }
        catch (Exception e) when (e is KeyNotFoundException or InvalidOperationException)
        {
            return null;
        }
    }

    // Takes the presentation from the winners to the new run's start screen, so that a client whose answer is lost leaves
    // nobody on the winners. After the commit and outside the deck's lock: the move is observed, and the quiz's arrival
    // takes that lock. The run stands whatever happens here.
    private async Task MoveToStartAsync(string deckId, int slide, IReadOnlyList<int> winners)
    {
        try
        {
            await presentations.ToRestartedQuizAsync(deckId, slide, winners);
        }
        catch (Exception e)
        {
            logger.LogError(e, "Moving deck {DeckId} to the start of the quiz on slide {Slide} failed", deckId, slide);
        }
    }

    // Taken first in every write transaction, as every poll write does.
    private Task LockDeckAsync(string deckId) => db.LockAsync(Polls.Polls.DeckLock(deckId));

    // Read from the rows, so that it holds under the lock: an ended session never comes back.
    private Task<Guid?> LiveSessionAsync(string deckId)
        => db.AudienceSessions.AsNoTracking().Where(s => s.DeckId == deckId && s.EndedAt == null).Select(s => (Guid?)s.Id).SingleOrDefaultAsync();

    private Task<SlideRow?> SlideAtAsync(string deckId, int slide)
        => db.Slides.AsNoTracking()
            .Where(s => s.DeckId == deckId && s.DeletedAt == null && s.Position == slide - 1)
            .Select(s => new SlideRow(s.Id, s.Layout, s.SlotsJson))
            .SingleOrDefaultAsync();

    // IQuizSlides.FindAsync for the slide of this row. Null too when a move put another slide at the number meanwhile.
    private async Task<QuizSlide?> FindAsync(string deckId, int slide, SlideRow? row)
        => row?.Layout == QuizContent.LAYOUT && await quizzes.FindAsync(deckId, slide) is { } quiz && quiz.Slide.Id == row.Id ? quiz : null;

    // Where the round's slide is now.
    private Task<Place> PlaceOfAsync(PollRound round)
        => db.Slides.AsNoTracking().Where(s => s.Id == round.SlideId).Select(s => new Place(s.Position, s.DeletedAt)).SingleAsync();

    private Task<string?> DeckOfAsync(Guid roundId)
        => db.PollRounds.AsNoTracking()
            .Where(r => r.Id == roundId && r.Kind == PollKind.Quiz)
            .Join(db.Polls, r => r.PollId, p => p.Id, (_, p) => p.DeckId)
            .SingleOrDefaultAsync();

    private Task<QuizRun?> CurrentRunAsync(Guid slideId, Guid sessionId)
        => db.QuizRuns.AsNoTracking()
            .Where(r => r.SlideId == slideId && r.SessionId == sessionId)
            .OrderByDescending(r => r.Number)
            .FirstOrDefaultAsync();

    // The round that says where the run's question is: its last one that wasn't dropped before it opened.
    private Task<PollRound?> RoundOfAsync(Guid runId, int question)
        => db.PollRounds
            .Where(r => r.QuizRunId == runId && r.Question == question && (r.OpenedAt != null || r.ClosedAt == null))
            .OrderByDescending(r => r.Number)
            .FirstOrDefaultAsync();

    private async Task RequireOnScreenAsync(string deckId, int slide)
    {
        if ((await presentations.GetAsync(deckId))?.Slide != slide)
        {
            throw WrongPhase();
        }
    }

    // The presenter's checks, in IQuizRounds' order, up to the run: 404, not_live, on this slide, the current run.
    private async Task<(QuizSlide Quiz, QuizRun Run)> RunOnScreenAsync(string deckId, int slide, string? sentRun)
    {
        var quiz = await FindAsync(deckId, slide, await SlideAtAsync(deckId, slide)) ?? throw new NotFoundException(NOT_A_QUIZ);
        var session = await LiveSessionAsync(deckId) ?? throw new ConflictException(PollRefusals.NOT_LIVE);
        await RequireOnScreenAsync(deckId, slide);
        var run = await CurrentRunAsync(quiz.Slide.Id, session);
        return run != null && Is(run.Id, sentRun) ? (quiz, run) : throw WrongPhase();
    }

    // The same, and that the run's step is the question sent. Round is null while the question is waiting.
    private async Task<OnScreen> QuestionOnScreenAsync(string deckId, int slide, QuizActionRequest at)
    {
        var (quiz, run) = await RunOnScreenAsync(deckId, slide, at.Run);
        if (StepOf(StepsOf(quiz.Slide.SlotsJson), run.Step) is not { Stage: QuizStepStage.Question, Question: { } question } || at.Question != question)
        {
            throw WrongPhase();
        }
        var round = await RoundOfAsync(run.Id, question);
        var phase = round switch
        {
            null => QuizPhase.Waiting,
            { OpenedAt: null } => QuizPhase.Ready,
            { ClosedAt: null } => QuizPhase.Open,
            { AnswerShownAt: null } => QuizPhase.Closed,
            _ => QuizPhase.Shown,
        };
        return new OnScreen(quiz, run, question, round, phase);
    }

    private async Task<QuizRun> AddRunAsync(QuizSlide quiz, Guid sessionId, int step, QuizRun? previous)
    {
        var run = new QuizRun
        {
            Id = Guid.NewGuid(),
            SlideId = quiz.Slide.Id,
            SessionId = sessionId,
            Number = (previous?.Number ?? 0) + 1,
            Step = step,
            Scoring = quiz.Settings.Scoring,
            Revision = (previous?.Revision ?? 0) + 1,
            StartedAt = clock.GetUtcNow(),
        };
        db.QuizRuns.Add(run);
        await db.SaveChangesAsync();
        // Untracked from here, as every run read is: the database's Revision is the one that counts.
        db.Entry(run).State = EntityState.Detached;
        return run;
    }

    // In the database, because names raise it under no deck lock (IQuizRounds).
    private Task RaiseAsync(Guid runId)
        => db.QuizRuns.Where(r => r.Id == runId).ExecuteUpdateAsync(set => set.SetProperty(r => r.Revision, r => r.Revision + 1));

    // A round waiting out Get ready. What it opens with (the time and the correct option) is read when it opens.
    private async Task ScheduleAsync(QuizSlide quiz, QuizRun run, int question)
    {
        var pollId = await db.Polls.Where(p => p.SlideId == quiz.Slide.Id).Select(p => p.Id).SingleAsync();
        var last = await db.PollRounds
            .Where(r => r.PollId == pollId && r.SessionId == run.SessionId && r.Kind == PollKind.Quiz)
            .MaxAsync(r => (int?)r.Number);
        db.PollRounds.Add(new PollRound
        {
            Id = Guid.NewGuid(),
            PollId = pollId,
            Kind = PollKind.Quiz,
            SlideId = quiz.Slide.Id,
            SessionId = run.SessionId,
            Number = (last ?? 0) + 1,
            QuizRunId = run.Id,
            Question = question,
            OpensAt = clock.GetUtcNow() + _getReady,
        });
        await db.SaveChangesAsync();
        // A replay: the old round goes on counting, and the run has changed.
        await RaiseAsync(run.Id);
    }

    // Players before the run (IQuizRounds): the names a presenter changed may be picked again from here.
    private async Task OpenAsync(PollRound round, QuizSettings settings, DateTimeOffset now)
    {
        round.OpenedAt = now;
        round.LimitMs = settings.Limit * 1000;
        round.ClosesAt = now.AddSeconds(settings.Limit);
        round.Correct = settings.Correct[round.Question!.Value - 1];
        await db.QuizPlayers.Where(p => p.SessionId == round.SessionId && p.Renamed)
            .ExecuteUpdateAsync(set => set.SetProperty(p => p.Renamed, false));
        await db.SaveChangesAsync();
        var runId = round.QuizRunId!.Value;
        // The scoring may change until the run's first question opens (C6), so the run takes it as it is then.
        if (!await db.PollRounds.AnyAsync(r => r.QuizRunId == runId && r.Id != round.Id && r.OpenedAt != null))
        {
            await db.QuizRuns.Where(r => r.Id == runId).ExecuteUpdateAsync(set => set.SetProperty(r => r.Scoring, settings.Scoring));
        }
        await RaiseAsync(runId);
    }

    private async Task EndUnclosedAsync(Guid sessionId)
    {
        if (await rows.UnclosedAsync(sessionId) is { } round)
        {
            await EndRoundAsync(round);
        }
    }

    // Closes an open round with its Final, or drops a scheduled one, inside the caller's transaction. It goes by the round's
    // own columns and takes the texts from the slide as far as they can still be read.
    private async Task<Ended> EndRoundAsync(PollRound round)
    {
        // Invariant: Final counts exactly the answers that were accepted. The answer writer takes this lock for its commit and
        // re-checks ClosedAt under it.
        await db.LockAsync(Polls.Polls.RoundLock(round.Id));
        var row = await db.Slides.AsNoTracking()
            .Where(s => s.Id == round.SlideId)
            .Select(s => new { s.Layout, s.SlotsJson, s.Position, s.DeletedAt })
            .SingleAsync();
        var answered = 0;
        if (round.OpenedAt != null)
        {
            var picks = await db.PollAnswers.AsNoTracking().Where(a => a.RoundId == round.Id).Select(a => a.Picks).ToListAsync();
            round.Final = FinalOf(round, ContentOf(row.Layout, row.SlotsJson), [.. picks.Select(p => p[0])]);
            round.JoinedAtClose = await roster.CountAsync(round.SessionId.ToString());
            answered = picks.Count;
        }
        round.ClosedAt = clock.GetUtcNow();
        await db.SaveChangesAsync();
        await RaiseAsync(round.QuizRunId!.Value);
        var slide = row.DeletedAt == null ? (int?)row.Position + 1 : null;
        var where = slide == null ? DELETED_SLIDE : $"slide {slide}";
        var answers = answered == 1 ? "1 answer" : $"{answered} answers";
        return new Ended(slide, $"closed quiz question {round.Question} on {where}", answers);
    }

    private static PollFinal FinalOf(PollRound round, QuizContent? content, IReadOnlyList<int> picks)
    {
        var question = content != null && round.Question is { } number && number <= content.Questions.Count ? content.Questions[number - 1] : null;
        var options = question?.Options ?? [.. Enumerable.Repeat("", Math.Max(picks.Count == 0 ? 0 : picks.Max() + 1, round.Correct!.Value))];
        var counts = options.Select((_, position) => picks.Count(pick => pick == position)).ToList();
        return new PollFinal(options, counts, picks.Count, Question: question?.Question ?? "");
    }

    private Task RecordAsync(string deckId, string summary) => activity.RecordAsync(deckId, ActivityEntry.By(actor, tool: null, summary));

    private Task RecordBySystemAsync(string deckId, string summary)
        => activity.RecordAsync(deckId, new ActivityEntry(SYSTEM_ACTOR, ActorKind.Person, ActorVia.Web, Tool: null, summary, ActorUserId: null));

    // After the commit, never under the lock: the audience state, then each slide's events. Each is tried even when one
    // before it fails, since nothing sends them again; the failure is then thrown.
    private async Task PublishAsync(string deckId, params int[] slides)
    {
        try
        {
            await relay.RefreshAsync(deckId);
        }
        finally
        {
            await PublishSlidesAsync(deckId, slides);
        }
    }

    private async Task PublishSlidesAsync(string deckId, IReadOnlyList<int> slides)
    {
        if (slides.Count == 0)
        {
            return;
        }
        try
        {
            await publisher.PublishAsync(deckId, slides[0]);
        }
        finally
        {
            await PublishSlidesAsync(deckId, [.. slides.Skip(1)]);
        }
    }

    private async Task<PollControlView> AnnounceAsync(string deckId, int slide)
    {
        await PublishAsync(deckId, slide);
        return await ViewAsync(deckId, slide);
    }

    private async Task<PollControlView> ViewAsync(string deckId, int slide)
        => await views.ControlAsync(deckId, slide) ?? throw new NotFoundException(NOT_A_QUIZ);

    private sealed record SlideRow(Guid Id, string Layout, string SlotsJson);

    private sealed record Place(int Position, DateTimeOffset? DeletedAt);

    // A round that has been closed or dropped: its slide's number, unless that is deleted, and the two halves of what the
    // change log says of a close.
    private sealed record Ended(int? Slide, string Closed, string Answers)
    {
        public string Summary => $"{Closed} with {Answers}";
    }

    private sealed record OnScreen(QuizSlide Quiz, QuizRun Run, int Question, PollRound? Round, QuizPhase Phase);
}

using System.Security.Cryptography;
using System.Text.Json;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Quiz.Contracts;
using SlideWorks.WebApi.Features.Quiz.Data;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Realtime.Presenting;

namespace SlideWorks.WebApi.Features.Quiz;

// IQuizPlayers, whose comments are the contract. It reads first and then writes one short transaction: the player's row,
// then the current runs' revision. The unique indexes decide two new rows for one name or one guest, and an existing row is
// written only while it still has the name that was read. Whoever comes second reads again and decides on what is there now,
// so a guest's own second tap is never told their name is taken. A name is what a person typed: it is never logged, and
// never in an error's text.
[RegisterPerRequest(For = typeof(IQuizPlayers))]
public class QuizPlayers(
    AppDbContext db,
    IQuizSlides quizzes,
    IQuizViews views,
    IQuizChanges changes,
    IPresentations presentations,
    QuizNameLimiter limiter,
    TimeProvider clock) : IQuizPlayers
{
    public const int LISTED = 200;

    private const string TOO_MANY_ATTEMPTS = "too_many_attempts";
    private const string NOT_A_QUIZ = "Quiz not found";
    private const string NO_PLAYER = "Player not found";

    // Each further try means another write got in first. A room's names can't do that to one write this many times over.
    private const int ATTEMPTS = 20;

    public async Task<QuizNameResult> SetNameAsync(string deckId, Guid sessionId, string guestId, string? name)
    {
        if (!limiter.TryName(guestId))
        {
            throw new TooManyRequestsException(TOO_MANY_ATTEMPTS);
        }
        var (clean, key) = QuizNames.Check(name ?? "") switch
        {
            QuizNameCheck.Accepted accepted => (accepted.Name, accepted.Key),
            QuizNameCheck.Refused refused => throw new BadRequestException(refused.Code),
            var other => throw new InvalidOperationException($"Unknown name check {other.GetType().Name}"),
        };
        var attempt = 0;
        while (true)
        {
            attempt++;
            var mine = await FindAsync(sessionId, guestId);
            if (mine is not null && mine.RefusedKeys.Contains(key))
            {
                throw new BadRequestException(QuizNames.REFUSED);
            }
            if (await db.QuizPlayers.AnyAsync(p => p.SessionId == sessionId && p.NameKey == key && p.GuestId != guestId))
            {
                return new QuizNameResult.Taken(QuizNames.NextFree(clean, await TakenKeysAsync(sessionId, mine)));
            }
            if (mine is { Assigned: false, Renamed: false } && mine.Name == clean)
            {
                return new QuizNameResult.Accepted(clean);
            }
            var was = mine?.Name;
            var player = mine ?? New(sessionId, guestId, await OnScreenQuestionAsync(deckId));
            (player.Name, player.NameKey, player.Assigned, player.Renamed) = (clean, key, false, false);
            if (await TryWriteAsync(player, was, attempt))
            {
                return new QuizNameResult.Accepted(clean);
            }
        }
    }

    public async Task<string> SuggestAsync(Guid sessionId, string guestId)
    {
        if (!limiter.TrySuggestion(guestId))
        {
            throw new TooManyRequestsException(TOO_MANY_ATTEMPTS);
        }
        return Suggestion(await TakenKeysAsync(sessionId, await FindAsync(sessionId, guestId)));
    }

    public async Task<QuizPlayer> EnsureAsync(Guid sessionId, string guestId, int? question)
    {
        var attempt = 0;
        while (true)
        {
            attempt++;
            if (await FindAsync(sessionId, guestId) is { } mine)
            {
                return mine;
            }
            var player = New(sessionId, guestId, question);
            player.Name = Suggestion(await TakenKeysAsync(sessionId, player));
            player.NameKey = QuizNames.KeyOf(player.Name);
            player.Assigned = true;
            if (await TryWriteAsync(player, was: null, attempt))
            {
                return player;
            }
        }
    }

    public async Task<QuizPlayerList> ListAsync(string deckId, int slide)
    {
        var sessionId = await LiveQuizSessionAsync(deckId, slide);
        var players = db.QuizPlayers.AsNoTracking().Where(p => p.SessionId == sessionId);
        var newest = await players.OrderByDescending(p => p.CreatedAt).ThenBy(p => p.Id).Take(LISTED)
            .Select(p => new { p.Id, p.Name }).ToListAsync();
        var more = newest.Count < LISTED ? 0 : await players.CountAsync() - newest.Count;
        return new QuizPlayerList([.. newest.Select(p => new QuizPlayerName(p.Id.ToString(), p.Name))], more);
    }

    public async Task<PollControlView> RenameAsync(string deckId, int slide, string player)
    {
        var sessionId = await LiveQuizSessionAsync(deckId, slide);
        if (!Guid.TryParse(player, out var id))
        {
            throw new NotFoundException(NO_PLAYER);
        }
        var attempt = 0;
        while (true)
        {
            attempt++;
            var renamed = await db.QuizPlayers.AsNoTracking().SingleOrDefaultAsync(p => p.Id == id && p.SessionId == sessionId)
                ?? throw new NotFoundException(NO_PLAYER);
            var was = renamed.Name;
            var name = Suggestion(await TakenKeysAsync(sessionId, renamed));
            renamed.RefusedKeys = [.. renamed.RefusedKeys, renamed.NameKey];
            (renamed.Name, renamed.NameKey, renamed.Renamed) = (name, QuizNames.KeyOf(name), true);
            if (await TryWriteAsync(renamed, was, attempt))
            {
                break;
            }
        }
        return await views.ControlAsync(deckId, slide) ?? throw new NotFoundException(NOT_A_QUIZ);
    }

    private static string Suggestion(IReadOnlySet<string> takenKeys) => QuizSuggestions.Next(RandomNumberGenerator.GetInt32, takenKeys);

    // Untracked, as every player read is: a row is tracked only while it is written.
    private Task<QuizPlayer?> FindAsync(Guid sessionId, string guestId)
        => db.QuizPlayers.AsNoTracking().SingleOrDefaultAsync(p => p.SessionId == sessionId && p.GuestId == guestId);

    // Every name in use in the session, and those the presenter took from this player.
    private async Task<IReadOnlySet<string>> TakenKeysAsync(Guid sessionId, QuizPlayer? player)
    {
        var keys = (await db.QuizPlayers.AsNoTracking().Where(p => p.SessionId == sessionId).Select(p => p.NameKey).ToListAsync())
            .ToHashSet(StringComparer.Ordinal);
        keys.UnionWith(player?.RefusedKeys ?? []);
        return keys;
    }

    private QuizPlayer New(Guid sessionId, string guestId, int? question) => new()
    {
        Id = Guid.NewGuid(),
        SessionId = sessionId,
        GuestId = guestId,
        Name = "",
        NameKey = "",
        FromQuestion = question,
        CreatedAt = clock.GetUtcNow(),
    };

    // Where the quiz on screen is, for a new row (C8): 1 on the start screen, k on question k, else null.
    private async Task<int?> OnScreenQuestionAsync(string deckId)
    {
        if (await presentations.GetAsync(deckId) is not { } state || await quizzes.FindAsync(deckId, state.Slide) is not { } quiz)
        {
            return null;
        }
        using var slots = JsonDocument.Parse(quiz.Slide.SlotsJson);
        var steps = QuizSteps.Of(slots.RootElement);
        var step = state.Step >= 0 && state.Step < steps.Count ? steps[state.Step] : null;
        return step?.Stage switch
        {
            QuizStepStage.Start => 1,
            QuizStepStage.Question => step.Question,
            _ => null,
        };
    }

    // Writes a new row (was is null) or one that still has the name it was read with, then raises the runs' revision when
    // the name is new to the room. False when another write got there first, and nothing of this one is kept.
    private async Task<bool> TryWriteAsync(QuizPlayer player, string? was, int attempt)
    {
        var visible = was != player.Name;
        try
        {
            // Tracked as added before the transaction, which changes nothing in the database until it is saved.
            if (was is null)
            {
                db.QuizPlayers.Add(player);
            }
            await using var transaction = await db.Database.BeginTransactionAsync();
            if (was is not null)
            {
                // Takes the row's lock, so it stays as read until the commit.
                var unchanged = await db.QuizPlayers.Where(p => p.Id == player.Id && p.Name == was)
                    .ExecuteUpdateAsync(set => set.SetProperty(p => p.Name, p => p.Name));
                if (unchanged == 0)
                {
                    return false;
                }
                db.QuizPlayers.Update(player);
            }
            await db.SaveChangesAsync();
            if (visible)
            {
                // Players before the run, as IQuizRounds writes them.
                await CurrentRuns(player.SessionId).ExecuteUpdateAsync(set => set.SetProperty(r => r.Revision, r => r.Revision + 1));
            }
            await transaction.CommitAsync();
        }
        catch (DbUpdateException error) when (attempt < ATTEMPTS && IsClash(error))
        {
            return false;
        }
        finally
        {
            // Only this row: the context is the request's, and the caller may hold others.
            db.Entry(player).State = EntityState.Detached;
        }
        if (visible)
        {
            await MarkAsync(player.SessionId);
        }
        return true;
    }

    private bool IsClash(DbUpdateException error)
        => db.IsUniqueViolation(error, "IX_QuizPlayers_SessionId_NameKey") || db.IsUniqueViolation(error, "IX_QuizPlayers_SessionId_GuestId");

    // The highest-numbered run of each quiz slide in the session.
    private IQueryable<QuizRun> CurrentRuns(Guid sessionId)
        => db.QuizRuns.Where(r => r.SessionId == sessionId
            && !db.QuizRuns.Any(o => o.SlideId == r.SlideId && o.SessionId == sessionId && o.Number > r.Number));

    private async Task MarkAsync(Guid sessionId)
    {
        var slides = await CurrentRuns(sessionId).AsNoTracking()
            .Join(db.Slides.Where(s => s.DeletedAt == null), r => r.SlideId, s => s.Id, (_, s) => new { s.DeckId, s.Position })
            .ToListAsync();
        foreach (var slide in slides)
        {
            changes.Changed(slide.DeckId, slide.Position + 1);
        }
    }

    private async Task<Guid> LiveQuizSessionAsync(string deckId, int slide)
    {
        _ = await quizzes.FindAsync(deckId, slide) ?? throw new NotFoundException(NOT_A_QUIZ);
        return await db.AudienceSessions.AsNoTracking().Where(s => s.DeckId == deckId && s.EndedAt == null)
            .Select(s => (Guid?)s.Id).SingleOrDefaultAsync()
            ?? throw new ConflictException(PollRefusals.NOT_LIVE);
    }
}

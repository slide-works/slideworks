using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls.Quick;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.OpenResponses;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.QuickPolls.Contracts;
using SlideWorks.WebApi.Features.QuickPolls.Data;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Database;
using PollWrites = SlideWorks.WebApi.Features.Polls.Polls;

namespace SlideWorks.WebApi.Features.QuickPolls;

// Keeping quick polls (C9). A save during the talk marks the row, and the end of the talk adds the slide; after the talk
// the save adds it at once. A save reads whether the talk has ended under poll:<deck id>, and the waiting saves are
// collected under it once the end is stored, so none is missed and none is added twice.
//
// Each waiting save runs in a scope of its own: a failed one leaves no tracked change on the context the end of the talk
// still writes with. Per request.
[RegisterPerRequest(For = typeof(IQuickPollSaves))]
public class QuickPollSaves(
    AppDbContext db,
    QuickPollRows rows,
    QuickPollViews views,
    QuickPollTalks talks,
    QuickPollSlides slides,
    QuickPollOpenRounds openRounds,
    IPollPublisher publisher,
    IWordCloudPublisher words,
    IOpenTextPublisher texts,
    IServiceScopeFactory scopes,
    TimeProvider clock,
    ILogger<QuickPollSaves> logger) : IQuickPollSaves
{
    private const int MAX_QUESTION = 120;

    public async Task<QuickPollItem> SaveAsync(string deckId, Guid quickId, SaveQuickPoll save)
    {
        var typed = save.Question?.Trim() is { Length: > 0 } text ? text : null;
        if (typed?.Length > MAX_QUESTION)
        {
            throw new BadRequestException($"question: at most {MAX_QUESTION} characters");
        }
        // Refused now: the slide would refuse it at the end of the talk, when nobody is there to hear.
        StartChecks.CheckOneLine("question", typed);
        QuickPoll quick;
        string question;
        bool live;
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            await db.LockAsync(PollWrites.DeckLock(deckId));
            // Untracked: the slide's write reads the row again, under its own locks.
            quick = await db.QuickPolls.AsNoTracking().SingleOrDefaultAsync(q => q.DeckId == deckId && q.Id == quickId)
                ?? throw new NotFoundException(QuickPollRefusals.NOT_FOUND);
            question = await CheckAsync(quick, typed);
            live = await db.AudienceSessions.AnyAsync(s => s.Id == quick.SessionId && s.EndedAt == null);
            if (live)
            {
                var now = clock.GetUtcNow();
                await db.QuickPolls.Where(q => q.Id == quickId).ExecuteUpdateAsync(set => set
                    .SetProperty(q => q.SaveRequestedAt, now)
                    .SetProperty(q => q.SaveQuestion, typed));
            }
            await transaction.CommitAsync();
        }
        if (!live)
        {
            await slides.AddAsync(deckId, quick, question, waiting: false);
        }
        // The presenter's view shows that the save waits. A dismissed poll has no view any more.
        else if (quick.DismissedAt == null && await views.SlideNumberAsync(quick) is { } slide)
        {
            await PublishAsync(quick.Preset, deckId, slide);
        }
        var stored = await db.QuickPolls.AsNoTracking().SingleAsync(q => q.Id == quickId);
        return await talks.ItemAsync(stored) ?? throw new InvalidOperationException($"Quick poll {quickId} is not kept.");
    }

    private Task PublishAsync(QuickPreset preset, string deckId, int slide) => preset switch
    {
        QuickPreset.Cloud => words.PublishAsync(deckId, slide, CancellationToken.None),
        QuickPreset.Text => texts.PublishAsync(deckId, slide, CancellationToken.None),
        _ => publisher.PublishAsync(deckId, slide),
    };

    public Task<QuickPollList> ListAsync(string deckId) => talks.LastAsync(deckId);

    public async Task ApplyWaitingAsync(string deckId, Guid sessionId)
    {
        IReadOnlyList<Guid> waiting;
        try
        {
            waiting = await WaitingAsync(deckId, sessionId);
        }
        catch (Exception e)
        {
            logger.LogError(e, "Reading the waiting quick poll saves of session {SessionId} failed", sessionId);
            await ForgetAsync(q => q.SessionId == sessionId);
            return;
        }
        // One at a time, in the order they were asked.
        foreach (var quickId in waiting)
        {
            try
            {
                await ApplyAsync(deckId, quickId);
            }
            catch (Exception e)
            {
                logger.LogError(e, "Saving quick poll {QuickPollId} as a slide of deck {DeckId} failed", quickId, deckId);
                await ForgetAsync(q => q.Id == quickId);
            }
        }
    }

    // What a save is refused for (C2), else the question of its slide: the body's, else the one of a save that was marked and
    // never added, else the poll's.
    private async Task<string> CheckAsync(QuickPoll quick, string? typed)
    {
        if ((await rows.RoundsAsync(quick.Id)).Any(r => r.ClosedAt == null) || await openRounds.IsOpenAsync(quick.Id))
        {
            throw new ConflictException(QuickPollRefusals.WRONG_PHASE);
        }
        if (!await rows.IsKeptAsync(quick))
        {
            throw new ConflictException(QuickPollRefusals.NO_ANSWERS);
        }
        if (await views.SavedAsync(quick) != QuickSaved.None)
        {
            throw new ConflictException(QuickPollRefusals.ALREADY_SAVED);
        }
        var question = typed ?? quick.SaveQuestion ?? QuickPollOpenRounds.QuestionOf(quick.SlotsJson);
        return question.Length > 0 ? question : throw new BadRequestException("question: type the question this slide asks");
    }

    private async Task<IReadOnlyList<Guid>> WaitingAsync(string deckId, Guid sessionId)
    {
        await using var scope = scopes.CreateAsyncScope();
        var context = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await using var transaction = await context.Database.BeginTransactionAsync();
        await context.LockAsync(PollWrites.DeckLock(deckId));
        var marked = await context.QuickPolls.AsNoTracking()
            .Where(q => q.SessionId == sessionId && q.SaveRequestedAt != null)
            .Select(q => new { q.Id, q.StartedAt })
            .ToListAsync();
        await transaction.CommitAsync();
        return [.. marked.OrderBy(q => q.StartedAt).Select(q => q.Id)];
    }

    private async Task ApplyAsync(string deckId, Guid quickId)
    {
        await using var scope = scopes.CreateAsyncScope();
        var services = scope.ServiceProvider;
        var quick = await services.GetRequiredService<AppDbContext>().QuickPolls.AsNoTracking().SingleAsync(q => q.Id == quickId);
        var question = quick.SaveQuestion ?? QuickPollOpenRounds.QuestionOf(quick.SlotsJson);
        await services.GetRequiredService<QuickPollSlides>().AddAsync(deckId, quick, question, waiting: true);
    }

    // A save that failed waits no longer, so the card offers the poll again. Never throws.
    private async Task ForgetAsync(System.Linq.Expressions.Expression<Func<QuickPoll, bool>> which)
    {
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            await scope.ServiceProvider.GetRequiredService<AppDbContext>().QuickPolls.Where(which).ExecuteUpdateAsync(set => set
                .SetProperty(q => q.SaveRequestedAt, (DateTimeOffset?)null)
                .SetProperty(q => q.SaveQuestion, (string?)null));
        }
        catch (Exception e)
        {
            logger.LogError(e, "Clearing a waiting quick poll save failed");
        }
    }
}

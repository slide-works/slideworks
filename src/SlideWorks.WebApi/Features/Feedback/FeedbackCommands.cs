using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Activity;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Feedback.Views;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Features.Feedback;

// The real IFeedbackCommands (SW-2070), over AppDbContext.FeedbackComments. Each write opens one explicit transaction,
// saves its row change and records one IActivityLog entry inside it, commits, then (outside the transaction, after the
// commit) publishes one FeedbackChanged and re-reads through IFeedbackReader, mirroring QaSettingsCommands. Feedback
// writes never bump Deck.Revision (metadata, like activity itself).
[RegisterPerRequest(For = typeof(IFeedbackCommands))]
public sealed class FeedbackCommands(
    AppDbContext db,
    IFeedbackReader reader,
    ICurrentActor actor,
    IDeckAccess access,
    IActivityLog activity,
    IDeckEvents events,
    TimeProvider clock) : IFeedbackCommands
{
    // The MCP tool AnswerAsync's activity entries are logged under (SW-2083, a sibling task, calls AnswerAsync).
    public const string ANSWER_TOOL = "answer_feedback";
    public const string SLIDE_NOT_FOUND = "Slide not found";

    public async Task<DeckFeedbackView> CreateAsync(string deckId, int slide, string body)
    {
        await RequireCommentAsync(deckId);
        var text = Required(body);
        var canEdit = await access.CanEditAsync(deckId, actor);
        var now = clock.GetUtcNow();
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            var slideId = await SlideIdAsync(deckId, slide);
            db.FeedbackComments.Add(new FeedbackComment
            {
                Id = Guid.NewGuid(),
                DeckId = deckId,
                SlideId = slideId,
                AuthorEmail = actor.Email ?? "",
                AuthorName = actor.Name ?? "",
                Body = text,
                ApprovedAt = canEdit ? now : null,
                CreatedAt = now,
            });
            await db.SaveChangesAsync();
            await RecordAsync(deckId, $"left feedback on slide {slide}");
            await transaction.CommitAsync();
        }
        return await AnnouncedAsync(deckId);
    }

    public async Task<DeckFeedbackView> ReplyAsync(string deckId, Guid commentId, string body)
    {
        await RequireCommentAsync(deckId);
        var text = Required(body);
        var canEdit = await access.CanEditAsync(deckId, actor);
        var now = clock.GetUtcNow();
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            var parent = await RequireTopLevelAsync(deckId, commentId);
            db.FeedbackComments.Add(new FeedbackComment
            {
                Id = Guid.NewGuid(),
                DeckId = deckId,
                SlideId = parent.SlideId,
                ParentCommentId = parent.Id,
                AuthorEmail = actor.Email ?? "",
                AuthorName = actor.Name ?? "",
                Body = text,
                ApprovedAt = canEdit ? now : null,
                CreatedAt = now,
            });
            await db.SaveChangesAsync();
            await RecordAsync(deckId, $"replied to feedback on slide {await SlideNumberAsync(parent.SlideId)}");
            await transaction.CommitAsync();
        }
        return await AnnouncedAsync(deckId);
    }

    public async Task<DeckFeedbackView> ApproveAsync(string deckId, Guid commentId)
    {
        await RequireEditAsync(deckId);
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            var comment = await RequireOwnCommentAsync(deckId, commentId);
            comment.ApprovedAt = clock.GetUtcNow();
            comment.RejectedAt = null;
            comment.RejectionReason = null;
            await db.SaveChangesAsync();
            await RecordAsync(deckId, $"approved feedback on slide {await SlideNumberAsync(comment.SlideId)}");
            await transaction.CommitAsync();
        }
        return await AnnouncedAsync(deckId);
    }

    public async Task<DeckFeedbackView> RejectAsync(string deckId, Guid commentId, string? reason)
    {
        await RequireEditAsync(deckId);
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            var comment = await RequireOwnCommentAsync(deckId, commentId);
            comment.RejectedAt = clock.GetUtcNow();
            comment.RejectionReason = string.IsNullOrWhiteSpace(reason) ? null : reason.Trim();
            comment.ApprovedAt = null;
            await db.SaveChangesAsync();
            await RecordAsync(deckId, $"rejected feedback on slide {await SlideNumberAsync(comment.SlideId)}");
            await transaction.CommitAsync();
        }
        return await AnnouncedAsync(deckId);
    }

    public async Task<DeckFeedbackView> ReopenAsync(string deckId, Guid commentId)
    {
        await RequireCommentAsync(deckId);
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            var comment = await RequireOwnCommentAsync(deckId, commentId);
            if (comment.ResolvedAt is not null)
            {
                comment.ResolvedAt = null;
                await db.SaveChangesAsync();
                await RecordAsync(deckId, $"reopened feedback on slide {await SlideNumberAsync(comment.SlideId)}");
                await transaction.CommitAsync();
                return await AnnouncedAsync(deckId);
            }
        }
        // Idempotent: nothing to write, record or publish for a comment that was already open.
        return await reader.GetAsync(deckId);
    }

    public async Task<DeckFeedbackView> AnswerAsync(string deckId, Guid commentId, string reply, bool changed)
    {
        await RequireEditAsync(deckId);
        var text = Required(reply, "reply");
        var now = clock.GetUtcNow();
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            var comment = await RequireTopLevelAsync(deckId, commentId);
            db.FeedbackComments.Add(new FeedbackComment
            {
                Id = Guid.NewGuid(),
                DeckId = deckId,
                SlideId = comment.SlideId,
                ParentCommentId = comment.Id,
                AuthorEmail = actor.Email ?? "",
                AuthorName = actor.Name ?? "",
                ByAgent = true,
                Body = text,
                ApprovedAt = now,
                CreatedAt = now,
            });
            if (changed)
            {
                comment.ResolvedAt = now;
            }
            await db.SaveChangesAsync();
            var slideNumber = await SlideNumberAsync(comment.SlideId);
            await RecordAsync(deckId, changed ? $"resolved feedback on slide {slideNumber}" : $"replied to feedback on slide {slideNumber}", ANSWER_TOOL);
            await transaction.CommitAsync();
        }
        // Not AnnouncedAsync: its re-read is reader.GetAsync, gated on CanCommentAsync (person-only), and AnswerAsync
        // always runs as an agent actor (CanCommentAsync is false for ActorKind.Agent by design; SW-2084's
        // get_feedback hits the same gate, which is why IFeedbackReader also has GetForAgentAsync).
        await events.PublishAsync(new FeedbackChanged(deckId));
        return await reader.GetForAgentAsync(deckId);
    }

    private async Task RequireCommentAsync(string deckId)
    {
        if (!await access.CanCommentAsync(deckId, actor))
        {
            throw new NotFoundException(DeckReader.NOT_FOUND);
        }
    }

    private async Task RequireEditAsync(string deckId)
    {
        if (!await access.CanEditAsync(deckId, actor))
        {
            throw new NotFoundException(DeckReader.NOT_FOUND);
        }
    }

    // Unknown, or belonging to a different deck: both answer the same NotFoundException (the Feature's refusal rule).
    // Tracked (not AsNoTracking): every caller either reads it as-is or mutates it in the same transaction.
    private async Task<FeedbackComment> RequireOwnCommentAsync(string deckId, Guid commentId)
        => await db.FeedbackComments.SingleOrDefaultAsync(c => c.DeckId == deckId && c.Id == commentId)
            ?? throw new NotFoundException(DeckReader.NOT_FOUND);

    // A reply (ParentCommentId set) is refused: only a top-level comment may receive another reply or an agent answer.
    // Approve/Reject use RequireOwnCommentAsync instead, so they accept both levels.
    private async Task<FeedbackComment> RequireTopLevelAsync(string deckId, Guid commentId)
    {
        var comment = await RequireOwnCommentAsync(deckId, commentId);
        if (comment.ParentCommentId is not null)
        {
            throw new NotFoundException(DeckReader.NOT_FOUND);
        }
        return comment;
    }

    private async Task<Guid> SlideIdAsync(string deckId, int slide)
        => await db.Slides.AsNoTracking()
            .Where(s => s.DeckId == deckId && s.DeletedAt == null && s.Position == slide - 1)
            .Select(s => (Guid?)s.Id)
            .SingleOrDefaultAsync() ?? throw new NotFoundException(SLIDE_NOT_FOUND);

    private async Task<int> SlideNumberAsync(Guid slideId)
        => 1 + await db.Slides.AsNoTracking().Where(s => s.Id == slideId).Select(s => s.Position).SingleAsync();

    // These routes are reached only by a signed-in person (CanCommentAsync/CanEditAsync both require ActorKind.Person),
    // never an agent, so the activity entry never names a tool. AnswerAsync passes its own tool name explicitly.
    private Task RecordAsync(string deckId, string summary, string? tool = null)
        => activity.RecordAsync(deckId, ActivityEntry.By(actor, tool, summary));

    private async Task<DeckFeedbackView> AnnouncedAsync(string deckId)
    {
        await events.PublishAsync(new FeedbackChanged(deckId));
        return await reader.GetAsync(deckId);
    }

    private static string Required(string? body, string field = "body")
    {
        var trimmed = body?.Trim();
        return string.IsNullOrEmpty(trimmed) ? throw new BadRequestException($"{field}: required") : trimmed;
    }
}

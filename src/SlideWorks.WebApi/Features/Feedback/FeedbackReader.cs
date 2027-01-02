using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Feedback.Views;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Feedback;

// The real IFeedbackReader (SW-2070), over AppDbContext.FeedbackComments. Deleted slides are never returned (D7): a
// comment whose slide has DeletedAt set is left out, the same way DeckReader leaves out deleted slides.
[RegisterPerRequest(For = typeof(IFeedbackReader))]
public sealed class FeedbackReader(AppDbContext db, ICurrentActor actor, IDeckAccess access, IDisplayDates dates) : IFeedbackReader
{
    public async Task<DeckFeedbackView> GetAsync(string deckId)
    {
        if (!await access.CanCommentAsync(deckId, actor))
        {
            throw new NotFoundException(DeckReader.NOT_FOUND);
        }
        return await BuildAsync(deckId);
    }

    public Task<DeckFeedbackView> GetForAgentAsync(string deckId) => BuildAsync(deckId);

    private async Task<DeckFeedbackView> BuildAsync(string deckId)
    {
        var slideNumbers = await LiveSlideNumbersAsync(deckId);
        var all = await db.FeedbackComments.AsNoTracking().Where(c => c.DeckId == deckId).ToListAsync();
        var comments = all.Where(c => slideNumbers.ContainsKey(c.SlideId)).ToList();
        var slides = comments
            .Where(c => c.ParentCommentId is null)
            .OrderBy(c => c.CreatedAt)
            .GroupBy(c => slideNumbers[c.SlideId])
            .OrderBy(group => group.Key)
            .Select(group => new DeckFeedbackSlideView(group.Key, [.. group.Select(thread => ThreadView(thread, comments))]))
            .ToList();
        return new DeckFeedbackView(slides);
    }

    private Task<Dictionary<Guid, int>> LiveSlideNumbersAsync(string deckId)
        => db.Slides.AsNoTracking()
            .Where(s => s.DeckId == deckId && s.DeletedAt == null)
            .ToDictionaryAsync(s => s.Id, s => s.Position + 1);

    private FeedbackThreadView ThreadView(FeedbackComment thread, IReadOnlyList<FeedbackComment> comments)
    {
        var replies = comments
            .Where(c => c.ParentCommentId == thread.Id)
            .OrderBy(c => c.CreatedAt)
            .Select(ReplyView)
            .ToList();
        return new FeedbackThreadView(
            thread.Id.ToString(),
            thread.AuthorName,
            thread.ByAgent,
            IsMe(thread),
            thread.Body,
            ApprovalStatusOf(thread),
            thread.RejectionReason,
            thread.ResolvedAt is not null,
            dates.Ago(thread.CreatedAt),
            replies);
    }

    private FeedbackReplyView ReplyView(FeedbackComment reply)
        => new(reply.Id.ToString(), reply.AuthorName, reply.ByAgent, IsMe(reply), reply.Body, ApprovalStatusOf(reply), reply.RejectionReason, dates.Ago(reply.CreatedAt));

    private bool IsMe(FeedbackComment comment)
        => actor.Kind == ActorKind.Person && actor.Email is not null && comment.AuthorEmail == actor.Email;

    // "pending" | "approved" | "rejected" (FeedbackComment.ApprovedAt/RejectedAt, mutually exclusive by construction).
    private static string ApprovalStatusOf(FeedbackComment comment) => comment switch
    {
        { RejectedAt: not null } => "rejected",
        { ApprovedAt: not null } => "approved",
        _ => "pending",
    };
}

using SlideWorks.WebApi.Features.Polls.Data;

namespace SlideWorks.WebApi.Features.Results;

// The order of a poll's typed answers (SW-12 K4), shared by the card's first answers and the pages that carry on from them:
// by UpdatedAt, then guest id, and an answer's number is its place in that order. The database orders, so the id never
// leaves the query, and both readers break a tie the same way.
public static class TypedAnswerOrder
{
    public static IQueryable<PollAnswer> InOrder(IQueryable<PollAnswer> answers)
        => answers.Where(a => a.Text != null).OrderBy(a => a.UpdatedAt).ThenBy(a => a.GuestId);
}

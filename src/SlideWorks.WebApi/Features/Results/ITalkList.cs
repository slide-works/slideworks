using SlideWorks.WebApi.Features.Results.Contracts;

namespace SlideWorks.WebApi.Features.Results;

// The deck's talks with answers, newest first, equal times by id (K4). It checks no access.
public interface ITalkList
{
    Task<TalkList> ReadAsync(string deckId, CancellationToken ct);
}

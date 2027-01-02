using SlideWorks.WebApi.Features.Results.Contracts;

namespace SlideWorks.WebApi.Features.Results;

// A talk's results, composed from the four sources (K4). It checks no access: the caller does, first. A talk that isn't
// this deck's is NotFoundException("Talk not found").
public interface ITalkResults
{
    Task<TalkResults> ReadAsync(string deckId, Guid talk, int first, CancellationToken ct);
}

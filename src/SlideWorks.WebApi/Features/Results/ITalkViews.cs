using SlideWorks.WebApi.Features.Results.Contracts;

namespace SlideWorks.WebApi.Features.Results;

// A talk as the page shows it (K4, K5), which also marks the read (K6). It checks no access.
public interface ITalkViews
{
    Task<TalkView> ReadAsync(string deckId, Guid talk, CancellationToken ct);
}

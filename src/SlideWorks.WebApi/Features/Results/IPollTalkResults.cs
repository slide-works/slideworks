using SlideWorks.WebApi.Features.Results.Contracts;

namespace SlideWorks.WebApi.Features.Results;

// Rounds of slides and quick polls that took picks or values. One of the composer's four sources (K4). It checks no access. first is how many items a texts or
// questions list holds.
public interface IPollTalkResults
{
    Task<IReadOnlyList<ResultItem>> ReadAsync(ResultTalk talk, int first, CancellationToken ct);
}

using SlideWorks.WebApi.Features.Results.Contracts;

namespace SlideWorks.WebApi.Features.Results;

// Everything typed: word clouds, open texts and a poll's typed rounds. One of the composer's four sources (K4). It checks no access. first is how many items a texts or
// questions list holds.
public interface IOpenTalkResults
{
    Task<IReadOnlyList<ResultItem>> ReadAsync(ResultTalk talk, int first, CancellationToken ct);
}

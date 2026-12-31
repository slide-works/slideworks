using SlideWorks.Core.Polls.Quick;
using SlideWorks.WebApi.Features.Polls.Contracts;

namespace SlideWorks.WebApi.Features.QuickPolls.Contracts;

// One quick poll as get_poll_results gives it (C10): totals only. AskedOn is a slide number.
public sealed record QuickPollResult(
    string Id,
    QuickPreset Preset,
    string Question,
    IReadOnlyList<string> Options,
    int AskedOn,
    DateTimeOffset StartedAt,
    IReadOnlyList<PollResultsRound> Rounds);

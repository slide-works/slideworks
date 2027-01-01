using System.Text.Json.Serialization;
using SlideWorks.Core.Polls.Quick;
using SlideWorks.WebApi.Features.Polls.Contracts;

namespace SlideWorks.WebApi.Features.QuickPolls.Contracts;

// One quick poll as get_poll_results gives it (C10): totals only. AskedOn is a slide number. A round is a
// PollResultsRound; a word cloud or short text (C11) has no options, and each of its rounds is a QuickOpenResultsRound.
public sealed record QuickPollResult(
    string Id,
    QuickPreset Preset,
    string Question,
    IReadOnlyList<string> Options,
    int AskedOn,
    DateTimeOffset StartedAt,
    [property: JsonConverter(typeof(QuickRoundsConverter))] IReadOnlyList<PollResultsRound> Rounds);

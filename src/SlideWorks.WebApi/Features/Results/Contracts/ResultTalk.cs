using SlideWorks.Core.Polls;

namespace SlideWorks.WebApi.Features.Results.Contracts;

// The talk a source reads (K4). Forms has every opened Slide and Quick poll round of the talk.
public sealed record ResultTalk(
    string DeckId,
    Guid SessionId,
    bool Live,
    IReadOnlyList<ResultSlide> Slides,
    IReadOnlyDictionary<Guid, PollAnswersForm> Forms);

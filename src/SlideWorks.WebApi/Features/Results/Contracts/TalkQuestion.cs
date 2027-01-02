namespace SlideWorks.WebApi.Features.Results.Contracts;

// One question of a talk (K2). Id is the slide's, the quick poll's, or "qa". Slide is the 1-based number to show, and SlideId
// the slide whose picture goes with it: null once that slide is gone. Rounds is never empty, oldest first.
public sealed record TalkQuestion(string Id, bool Quick, int? Slide, string? SlideId, bool Deleted, bool Edited, IReadOnlyList<TalkRound> Rounds);

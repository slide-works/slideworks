namespace SlideWorks.WebApi.Features.Results.Contracts;

// A question as one source gives it (K4): the composer joins items with the same Id and numbers their rounds.
public sealed record ResultItem(string Id, bool Quick, int? Slide, string? SlideId, bool Deleted, bool Edited, IReadOnlyList<ResultRound> Rounds);

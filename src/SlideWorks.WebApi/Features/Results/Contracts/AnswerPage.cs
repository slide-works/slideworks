namespace SlideWorks.WebApi.Features.Results.Contracts;

// A page of a round's typed answers (K4). Next is the "after" of the next page, null on the last.
public sealed record AnswerPage(IReadOnlyList<TalkAnswer> Answers, int Total, int? Next);

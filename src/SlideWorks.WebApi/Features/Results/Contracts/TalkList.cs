namespace SlideWorks.WebApi.Features.Results.Contracts;

// GET /api/decks/{id}/results (K5): the talks with answers, newest first, and how many ended ones were left out.
public sealed record TalkList(string Title, IReadOnlyList<TalkListEntry> Talks, int WithoutAnswers);

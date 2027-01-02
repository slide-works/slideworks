namespace SlideWorks.WebApi.Features.Results.Contracts;

// A talk and what the room answered in it (K2), as the composer gives it inside the server.
public sealed record TalkResults(string Id, DateTimeOffset StartedAt, DateTimeOffset? EndedAt, int Joined, IReadOnlyList<TalkQuestion> Questions);

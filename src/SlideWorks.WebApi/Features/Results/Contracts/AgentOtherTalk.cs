namespace SlideWorks.WebApi.Features.Results.Contracts;

// Another talk of the deck that get_results can read (K8). StartedAt is UTC.
public sealed record AgentOtherTalk(string Id, DateTimeOffset StartedAt, int Joined);

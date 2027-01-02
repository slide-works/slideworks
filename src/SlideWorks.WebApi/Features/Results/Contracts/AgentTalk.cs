namespace SlideWorks.WebApi.Features.Results.Contracts;

// The talk get_results read (K8). Times are UTC. EndedAt is null while the talk runs.
public sealed record AgentTalk(string Id, DateTimeOffset StartedAt, DateTimeOffset? EndedAt, int Joined);

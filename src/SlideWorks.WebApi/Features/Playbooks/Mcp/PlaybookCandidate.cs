namespace SlideWorks.WebApi.Features.Playbooks.Mcp;

// One of the playbooks a short name matched, for the agent to put to the person.
public sealed record PlaybookCandidate(string Id, string ShortName, string Name, string? Owner);

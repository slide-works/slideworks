namespace SlideWorks.WebApi.Features.Playbooks.Mcp;

// list_playbooks: the caller's own playbooks and those shared with them.
public sealed record ListPlaybooksResult(IReadOnlyList<PlaybookListEntry> Playbooks);

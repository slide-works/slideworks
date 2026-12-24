namespace SlideWorks.WebApi.Features.Playbooks.Mcp;

// list_playbooks: the caller's own playbooks, those shared with them and other people's public ones.
public sealed record ListPlaybooksResult(IReadOnlyList<PlaybookListEntry> Playbooks);

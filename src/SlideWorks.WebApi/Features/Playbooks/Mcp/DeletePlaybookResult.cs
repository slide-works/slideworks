namespace SlideWorks.WebApi.Features.Playbooks.Mcp;

// delete_playbook: always true; a refusal is a tool error.
public sealed record DeletePlaybookResult(bool Deleted);

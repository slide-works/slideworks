namespace SlideWorks.WebApi.Features.Playbooks.Mcp;

// An input of a playbook in list_playbooks: its name and whether the agent must ask for it.
public sealed record PlaybookInputSummary(string Name, bool Required);

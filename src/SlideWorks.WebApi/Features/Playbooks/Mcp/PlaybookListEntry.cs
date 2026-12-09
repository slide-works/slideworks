namespace SlideWorks.WebApi.Features.Playbooks.Mcp;

// One playbook in list_playbooks. Template is the template ref or null; Source is "yours" or "shared"; Owner is the owner's
// display name, null on the caller's own.
public sealed record PlaybookListEntry(
    string Id,
    string ShortName,
    string Name,
    string Purpose,
    IReadOnlyList<PlaybookInputSummary> Inputs,
    string? Template,
    string Source,
    string? Owner);

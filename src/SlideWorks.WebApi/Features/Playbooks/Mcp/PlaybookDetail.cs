using SlideWorks.WebApi.Features.Playbooks.Views;

namespace SlideWorks.WebApi.Features.Playbooks.Mcp;

// The playbook in get_playbook's structured content: everything but the prompt, which is in the text content only.
public sealed record PlaybookDetail(
    string Id,
    string ShortName,
    string Name,
    string Purpose,
    long Revision,
    string Source,
    string? Owner,
    PlaybookTemplateView? Template,
    IReadOnlyList<PlaybookInput> Inputs);

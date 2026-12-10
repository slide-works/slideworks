namespace SlideWorks.WebApi.Features.Playbooks.Views;

// GET /api/playbooks/{id}/public: the playbook's page at /pb/{id} (src/contracts/screens/playbook-public.json).
public sealed record PlaybookPublicView(
    string Id,
    string Name,
    string Owner,
    string Purpose,
    IReadOnlyList<PlaybookPublicInput> Inputs,
    string? TemplateName,
    string Prompt);

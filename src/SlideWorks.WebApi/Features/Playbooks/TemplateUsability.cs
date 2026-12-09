namespace SlideWorks.WebApi.Features.Playbooks;

// Whether a person can use a template a playbook names (C2). Reason is "missing", "archived" or "notShared" when Usable is false.
public sealed record TemplateUsability(string Ref, string Name, bool Usable, string? Reason);

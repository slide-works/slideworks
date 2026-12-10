namespace SlideWorks.WebApi.Features.Playbooks.Views;

// The template a playbook names, and whether the reader can use it (D10). Reason is "notShared", "archived" or "missing"
// when Usable is false, and null when it is true.
public sealed record PlaybookTemplateView(string Ref, string Name, bool Usable, string? Reason);

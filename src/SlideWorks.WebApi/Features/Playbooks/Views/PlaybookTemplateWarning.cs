namespace SlideWorks.WebApi.Features.Playbooks.Views;

// People are the named viewers who can't use the template. CanShareTemplate is true only when the caller owns it (D23).
public sealed record PlaybookTemplateWarning(string TemplateId, string TemplateName, IReadOnlyList<string> People, bool CanShareTemplate);

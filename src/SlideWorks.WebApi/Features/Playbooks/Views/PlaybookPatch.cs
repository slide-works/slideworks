namespace SlideWorks.WebApi.Features.Playbooks.Views;

// What UpdateAsync changes: every field null keeps the value. Inputs replaces the whole list; for Template the empty
// string clears it.
public sealed record PlaybookPatch(
    string? Name = null,
    string? ShortName = null,
    string? Purpose = null,
    string? Prompt = null,
    IReadOnlyList<PlaybookInput>? Inputs = null,
    string? Template = null);

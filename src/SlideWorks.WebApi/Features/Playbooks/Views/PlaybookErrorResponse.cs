using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Playbooks.Views;

// The body of a refused playbook action: { "error": code, "field"?, "message": text }. Field is left out when the refusal
// is about the whole playbook.
public sealed record PlaybookErrorResponse(
    string Error,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Field,
    string Message);

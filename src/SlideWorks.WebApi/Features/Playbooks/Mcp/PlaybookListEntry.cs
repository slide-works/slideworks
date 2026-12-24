using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Playbooks.Mcp;

// One playbook in list_playbooks. Template is the template ref or null; Source is "yours", "shared" or "public"; Owner is the owner's
// display name, null on the caller's own.
// Files counts the files its pages bring and is left out for none.
public sealed record PlaybookListEntry(
    string Id,
    string ShortName,
    string Name,
    string Purpose,
    IReadOnlyList<PlaybookInputSummary> Inputs,
    string? Template,
    string Source,
    string? Owner,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] int Files);

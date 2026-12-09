using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Playbooks.Mcp;

// get_playbook: either Playbook, Steps and Url (one match), or Candidates (a short name that matched more than one
// playbook); the other fields are left out of the JSON.
public sealed record GetPlaybookResult(
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] PlaybookDetail? Playbook,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Steps,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Url,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<PlaybookCandidate>? Candidates);

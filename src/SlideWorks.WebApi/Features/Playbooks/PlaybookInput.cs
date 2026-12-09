using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Playbooks;

// One input a playbook declares (D2, D6): text only. The name is lowercase letters, digits and underscores, up to 32
// characters, and is used once per playbook; the description is up to 200 characters and the example up to 120. The
// prompt refers to an input by name (D12); nothing is substituted.
public sealed record PlaybookInput(
    [property: JsonRequired] string Name,
    [property: JsonRequired] string Description,
    [property: JsonRequired] bool Required,
    [property: JsonRequired] string Example);

using System.Text.Json;
using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Render.Draft;

// One slide of a draft, in the shape add_slides takes it. A preview has no parts, so Part is accepted and draws nothing.
// try_page writes this record out again for the draft page, and a slide's picture is kept while that text is the same, so
// a slide without a timer must be written without the property.
public sealed record DraftSlideRequest(
    string? Layout,
    JsonElement Slots,
    int? Part = null,
    string? Notes = null,
    [property: JsonPropertyName("deep_dive")] bool? DeepDive = null,
    JsonElement? Surface = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] JsonElement? Timer = null);

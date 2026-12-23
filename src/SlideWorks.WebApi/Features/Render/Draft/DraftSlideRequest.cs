using System.Text.Json;
using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Render.Draft;

// One slide of a draft, in the shape add_slides takes it. A preview has no parts, so Part is accepted and draws nothing.
public sealed record DraftSlideRequest(
    string? Layout,
    JsonElement Slots,
    int? Part = null,
    string? Notes = null,
    [property: JsonPropertyName("deep_dive")] bool? DeepDive = null,
    JsonElement? Surface = null);

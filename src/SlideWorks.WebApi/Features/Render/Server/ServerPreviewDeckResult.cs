using System.Text.Json.Serialization;
using SlideWorks.WebApi.Features.Checks;

namespace SlideWorks.WebApi.Features.Render.Server;

// preview_deck with server previews on: PreviewDeckResult without what a browser would need. Slides are the numbers asked
// for; the attached pictures are those that were drawn, in the same order.
public sealed record ServerPreviewDeckResult(
    IReadOnlyList<int> Slides,
    [property: JsonPropertyName("player_url")] string PlayerUrl,
    [property: JsonPropertyName("share_card_url")] string ShareCardUrl,
    string Instructions,
    [property: JsonPropertyName("images_included")] int ImagesIncluded,
    IReadOnlyList<SlideFinding> Findings);

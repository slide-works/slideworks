using System.Security.Cryptography;
using System.Text.Json;

namespace SlideWorks.WebApi.Features.Previews.Store;

// What a slide's picture depends on. A slide whose hash is unchanged keeps its picture.
public static class SlideHash
{
    public static IReadOnlyList<string> Of(PreviewSlides sent, IReadOnlyDictionary<string, PreviewImage> images)
    {
        using var document = JsonDocument.Parse(sent.SlidesJson);
        var slides = document.RootElement.EnumerateArray().ToList();
        // A divider lists the deck's deep dives, so they are part of every slide's picture.
        // A refused slide is left out: its property names may not even be readable.
        var deepDives = slides.Select((slide, index) => (Number: index + 1, Slide: slide))
            .Where(s => sent.Slides[s.Number - 1].Refusal is null && IsDeepDive(s.Slide))
            .Select(s => new object[] { s.Number, s.Slide.GetRawText() }).ToArray();
        return [.. slides.Select((slide, index) => Hash(sent, slides.Count, index + 1, slide, deepDives, images))];
    }

    // As the draft page's request binds it: the name in any case, and the last one wins.
    private static bool IsDeepDive(JsonElement slide)
        => slide.ValueKind == JsonValueKind.Object
            && slide.EnumerateObject().LastOrDefault(p => p.Name.Equals("deep_dive", StringComparison.OrdinalIgnoreCase))
                .Value.ValueKind == JsonValueKind.True;

    private static string Hash(
        PreviewSlides sent, int count, int number, JsonElement slide, object[][] deepDives, IReadOnlyDictionary<string, PreviewImage> images)
    {
        // A refused slide is never kept, and its names may not even be readable, so its images don't count.
        var names = sent.Slides[number - 1].Refusal is null ? ImageSlots.NamesIn(slide) : [];
        var used = names.Select(name => images.TryGetValue(name, out var image)
            ? new object[] { name, image.SizeBytes, image.StoredAt.UtcTicks }
            : [name]).ToArray();
        var parts = new object[] { sent.TemplateRef, sent.TemplateVersion, sent.Title, count, number, slide.GetRawText(), deepDives, used };
        return Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(parts)));
    }
}

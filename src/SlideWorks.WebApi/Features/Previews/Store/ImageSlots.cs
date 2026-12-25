using System.Text.Json;

namespace SlideWorks.WebApi.Features.Previews.Store;

// The image names a checked slide uses: the text "image" of every object that also has an "alt", as the draft check reads
// image slots (DraftImages).
public static class ImageSlots
{
    public static IReadOnlyList<string> NamesIn(JsonElement slide)
    {
        var names = new SortedSet<string>(StringComparer.Ordinal);
        Collect(slide, names);
        return [.. names];
    }

    private static void Collect(JsonElement element, ISet<string> names)
    {
        if (element.ValueKind == JsonValueKind.Array)
        {
            foreach (var item in element.EnumerateArray())
            {
                Collect(item, names);
            }
        }
        else if (element.ValueKind == JsonValueKind.Object)
        {
            var imageSlot = element.TryGetProperty("alt", out _);
            foreach (var property in element.EnumerateObject())
            {
                if (imageSlot && property.NameEquals("image") && property.Value.ValueKind == JsonValueKind.String)
                {
                    names.Add(property.Value.GetString()!);
                }
                else
                {
                    Collect(property.Value, names);
                }
            }
        }
    }
}

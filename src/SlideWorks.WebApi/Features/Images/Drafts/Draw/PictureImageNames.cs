using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Images.Drafts.Draw;

// The image files a picture's data names: the text of every field called "image", at any depth, checked as draw.mjs checks
// them before it draws.
public static partial class PictureImageNames
{
    public static IReadOnlyList<string> Of(JsonObject picture)
    {
        var names = new List<string>();
        Find(picture, names);
        var distinct = names.Distinct(StringComparer.Ordinal).ToList();
        foreach (var name in distinct)
        {
            if (name.AsSpan().IndexOfAny('/', '\\') >= 0)
            {
                throw new BadRequestException($"images: \"{name}\" must be a file name with no folder");
            }
            if (!ImageExtension().IsMatch(name))
            {
                throw new BadRequestException($"images: \"{name}\" must be a png, jpg, jpeg or webp file");
            }
        }
        return distinct;
    }

    private static void Find(JsonNode? node, List<string> names)
    {
        if (node is JsonArray array)
        {
            foreach (var item in array)
            {
                Find(item, names);
            }
        }
        else if (node is JsonObject fields)
        {
            foreach (var (key, value) in fields)
            {
                if (key == "image" && value is JsonValue text && text.TryGetValue(out string? name))
                {
                    names.Add(name);
                }
                else
                {
                    Find(value, names);
                }
            }
        }
    }

    [GeneratedRegex(@"\.(png|jpe?g|webp)\z", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex ImageExtension();
}

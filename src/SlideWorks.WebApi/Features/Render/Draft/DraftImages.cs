using System.Text;
using System.Text.Json;
using SlideWorks.WebApi.Features.Images;

namespace SlideWorks.WebApi.Features.Render.Draft;

// The images of a draft are files on the agent's computer, named in the image slots. The slide validator takes only image
// ids, so it is given the slots with a made-up id for each name; only the ids of listed files exist. Error words the
// validator's text with the names again.
public sealed class DraftImages(IReadOnlyList<string> names) : IDeckImages
{
    private const string ID_PREFIX = "draftimg-";

    private readonly HashSet<string> _listed = new(names, StringComparer.Ordinal);
    private readonly Dictionary<string, string> _nameOf = new(StringComparer.Ordinal);
    private readonly HashSet<string> _existing = new(StringComparer.Ordinal);

    // The names the slots given to WithIds used.
    public IReadOnlyCollection<string> Named => _nameOf.Values;

    public Task<bool> ExistsAsync(string deckId, string imageId) => Task.FromResult(_existing.Contains(imageId));

    public string Error(string error)
        => _nameOf.Aggregate(error, (text, image) => text.Replace(image.Key, image.Value, StringComparison.Ordinal));

    public JsonElement WithIds(JsonElement slots)
    {
        if (slots.ValueKind is not (JsonValueKind.Object or JsonValueKind.Array))
        {
            return slots;
        }

        using var buffer = new MemoryStream();
        try
        {
            using var writer = new Utf8JsonWriter(buffer);
            Write(writer, slots);
        }
        catch (InvalidOperationException)
        {
            // A lone surrogate in a name can't be copied. The slots go on as written, and the validator refuses them.
            return slots;
        }
        using var document = JsonDocument.Parse(Encoding.UTF8.GetString(buffer.ToArray()));
        return document.RootElement.Clone();
    }

    private void Write(Utf8JsonWriter writer, JsonElement element)
    {
        if (element.ValueKind == JsonValueKind.Array)
        {
            writer.WriteStartArray();
            foreach (var item in element.EnumerateArray())
            {
                Write(writer, item);
            }
            writer.WriteEndArray();
            return;
        }
        if (element.ValueKind != JsonValueKind.Object)
        {
            writer.WriteRawValue(element.GetRawText(), skipInputValidation: true);
            return;
        }

        // An image slot is an object with a text "image" beside an "alt".
        var imageSlot = element.TryGetProperty("alt", out _);
        writer.WriteStartObject();
        foreach (var property in element.EnumerateObject())
        {
            writer.WritePropertyName(property.Name);
            if (imageSlot && property.NameEquals("image") && property.Value.ValueKind == JsonValueKind.String && property.Value.GetString() is { } name && IsFileName(name))
            {
                writer.WriteStringValue(IdOf(name));
            }
            else
            {
                Write(writer, property.Value);
            }
        }
        writer.WriteEndObject();
    }

    // A blank name or one with control characters is left as written, for the validator to refuse.
    private static bool IsFileName(string name) => !string.IsNullOrWhiteSpace(name) && !name.Any(char.IsControl);

    private string IdOf(string name)
    {
        var id = $"{ID_PREFIX}{Guid.NewGuid():N}";
        _nameOf[id] = name;
        if (_listed.Contains(name))
        {
            _existing.Add(id);
        }
        return id;
    }
}

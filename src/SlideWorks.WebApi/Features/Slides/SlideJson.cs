using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using SlideWorks.Core.Slides;

namespace SlideWorks.WebApi.Features.Slides;

// How slots are stored in Slide.SlotsJson and read back.
public static class SlideJson
{
    // A start given as a number, or as a number in text, is not a timer: it would read and then fail to be written. A
    // converter here wins over the one on the enum's type, which accepts numbers.
    private static readonly JsonSerializerOptions TimerOptions = new()
    {
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase, allowIntegerValues: false) },
    };

    public static JsonElement Slots(Slide slide)
    {
        using var document = JsonDocument.Parse(slide.SlotsJson);
        return document.RootElement.Clone();
    }

    // The slide's timer, or null when it has none. Stored text that is not a timer reads as none, so it never stops the
    // deck from being read.
    public static SlideTimer? Timer(Slide slide)
    {
        if (slide.TimerJson is null)
        {
            return null;
        }
        try
        {
            return JsonSerializer.Deserialize<SlideTimer>(slide.TimerJson, TimerOptions);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    // The timer as stored, or null for none.
    public static string? ForStorage(SlideTimer? timer)
        => timer is null ? null : JsonSerializer.Serialize(timer, TimerOptions);

    // The slots as stored: SlideValidator treats a null optional field as absent, and the client's slot types have no
    // null, so every null-valued property is dropped at every depth. Expects slots that passed SlideValidator.
    public static string ForStorage(JsonElement slots)
    {
        var node = JsonNode.Parse(slots.GetRawText());
        DropNulls(node);
        return node?.ToJsonString() ?? "null";
    }

    private static void DropNulls(JsonNode? node)
    {
        switch (node)
        {
            case JsonObject obj:
                foreach (var name in obj.Where(property => property.Value is null).Select(property => property.Key).ToList())
                {
                    obj.Remove(name);
                }
                foreach (var (_, value) in obj)
                {
                    DropNulls(value);
                }
                break;
            case JsonArray array:
                foreach (var item in array)
                {
                    DropNulls(item);
                }
                break;
        }
    }
}

using System.Text.Json;
using SlideWorks.Core.Wheels;

namespace SlideWorks.WebApi.Realtime.Presenting;

// One live wheel slide (SW-623 C2): its id and what its slots say. The only place a wheel's key is made or read.
public sealed record DeckWheel(Guid SlideId, WheelFacts Facts)
{
    private const string WHEEL_LAYOUT = "wheel";

    // Null for any other layout, and for slots that don't read as a wheel's.
    public static DeckWheel? Read(Guid slideId, string layout, string slotsJson)
        => layout == WHEEL_LAYOUT && FactsIn(slotsJson) is { } facts ? new DeckWheel(slideId, facts) : null;

    // The slots are part of the signature because a wheel's key can depend on them, not only on the slide.
    public static string KeyOf(Guid slideId, JsonElement slots) => slideId.ToString("N");

    // The slide a key is for, or null when it is no wheel's key.
    public static Guid? SlideOf(string? key) => Guid.TryParseExact(key, "N", out var slideId) ? slideId : null;

    private static WheelFacts? FactsIn(string slotsJson)
    {
        try
        {
            using var document = JsonDocument.Parse(slotsJson);
            var slots = document.RootElement;
            if (slots.ValueKind != JsonValueKind.Object
                || !slots.TryGetProperty("entries", out var entries)
                || entries.ValueKind != JsonValueKind.Array
                || entries.EnumerateArray().Any(entry => entry.ValueKind != JsonValueKind.String)
                || Keeps(slots) is not { } keeps)
            {
                return null;
            }
            return new WheelFacts([.. entries.EnumerateArray().Select(entry => entry.GetString()!)], keeps);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    // The after slot, remove when it is left out. Null for anything else.
    private static bool? Keeps(JsonElement slots)
    {
        if (!slots.TryGetProperty("after", out var after))
        {
            return false;
        }
        var value = after.ValueKind == JsonValueKind.String ? after.GetString() : null;
        return value switch
        {
            "keep" => true,
            "remove" => false,
            _ => null,
        };
    }
}

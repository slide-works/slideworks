using System.Text.Json;
using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Realtime.LiveState;

// How live state is written: System.Text.Json web defaults and the app's camelCase enum converter (C5). In memory too, so a
// caller gets a copy of what it stored on both implementations.
public static class LiveJson
{
    private static readonly JsonSerializerOptions OPTIONS = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase, allowIntegerValues: false) },
    };

    public static string Serialize<T>(T value) => JsonSerializer.Serialize(value, OPTIONS);

    public static T Deserialize<T>(string json) => JsonSerializer.Deserialize<T>(json, OPTIONS)!;

    public static JsonElement ToElement<T>(T value) => JsonSerializer.SerializeToElement(value, OPTIONS);

    public static object? FromElement(JsonElement element, Type type) => element.Deserialize(type, OPTIONS);
}

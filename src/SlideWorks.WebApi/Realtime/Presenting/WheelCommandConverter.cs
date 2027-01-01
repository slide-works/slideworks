using System.Collections.Frozen;
using System.Text.Json;
using System.Text.Json.Serialization;
using SlideWorks.Core.Wheels;

namespace SlideWorks.WebApi.Realtime.Presenting;

// Reads SetWheel's command (SW-623 C4) only from exactly one of the names on the wire. With the hub's options the enum
// converter refuses other casings, but takes whitespace around a name and comma-joined names, which it combines as
// flags: "spin,spin" would read as a spin.
public sealed class WheelCommandConverter : JsonConverter<WheelCommand>
{
    private static readonly FrozenDictionary<string, WheelCommand> _commands =
        Enum.GetValues<WheelCommand>().ToFrozenDictionary(NameOf, StringComparer.Ordinal);

    public override WheelCommand Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
        => reader.TokenType == JsonTokenType.String && _commands.TryGetValue(reader.GetString()!, out var command)
            ? command
            : throw new JsonException("The command is not one of a wheel's.");

    public override void Write(Utf8JsonWriter writer, WheelCommand value, JsonSerializerOptions options)
        => writer.WriteStringValue(NameOf(value));

    private static string NameOf(WheelCommand command) => JsonNamingPolicy.CamelCase.ConvertName(command.ToString());
}

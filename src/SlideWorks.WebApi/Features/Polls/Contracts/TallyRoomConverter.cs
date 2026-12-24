using System.Text.Json;
using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Polls.Contracts;

// TallyRoom on the wire is its numbers, or null: never an object.
public sealed class TallyRoomConverter : JsonConverter<TallyRoom>
{
    public override bool HandleNull => true;

    public override TallyRoom Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
        => new(JsonSerializer.Deserialize<IReadOnlyList<decimal?>>(ref reader, options));

    public override void Write(Utf8JsonWriter writer, TallyRoom value, JsonSerializerOptions options)
        => JsonSerializer.Serialize(writer, value.Numbers, options);
}

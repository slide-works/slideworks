using System.Text.Json;
using System.Text.Json.Serialization;
using SlideWorks.WebApi.Features.Polls.Contracts;

namespace SlideWorks.WebApi.Features.QuickPolls.Contracts;

// A quick poll's rounds on the wire: a word cloud's or short text's in its own shape (C11), every other as it is.
public sealed class QuickRoundsConverter : JsonConverter<IReadOnlyList<PollResultsRound>>
{
    public override IReadOnlyList<PollResultsRound>? Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
        => JsonSerializer.Deserialize<List<PollResultsRound>>(ref reader, options);

    public override void Write(Utf8JsonWriter writer, IReadOnlyList<PollResultsRound> value, JsonSerializerOptions options)
    {
        writer.WriteStartArray();
        foreach (var round in value)
        {
            var shape = round is QuickOpenResultsRound open ? open.Shape : round;
            JsonSerializer.Serialize(writer, shape, shape.GetType(), options);
        }
        writer.WriteEndArray();
    }
}

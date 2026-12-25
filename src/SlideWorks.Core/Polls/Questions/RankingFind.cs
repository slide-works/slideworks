using System.Text.Json.Serialization;

namespace SlideWorks.Core.Polls.Questions;

// What a ranking looks for: the room's order, or one winner. On the wire it is "order" or "winner".
[JsonConverter(typeof(JsonStringEnumConverter<RankingFind>))]
public enum RankingFind
{
    [JsonStringEnumMemberName("order")]
    Order,

    [JsonStringEnumMemberName("winner")]
    Winner,
}

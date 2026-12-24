using System.Text.Json.Serialization;

namespace SlideWorks.Core.Polls.Questions;

// How a guest spends their points: 100 points, or quadratic votes. On the wire it is "points" or "quadratic".
[JsonConverter(typeof(JsonStringEnumConverter<PointsVoting>))]
public enum PointsVoting
{
    [JsonStringEnumMemberName("points")]
    Points,

    [JsonStringEnumMemberName("quadratic")]
    Quadratic,
}

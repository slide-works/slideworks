using System.Text.Json.Serialization;

namespace SlideWorks.Core.Polls.Questions;

// The ninth of a picture, thirds each way, in the order a tie for the busiest one takes them (SW-10 C3).
[JsonConverter(typeof(JsonStringEnumConverter<PinRegion>))]
public enum PinRegion
{
    [JsonStringEnumMemberName("topLeft")]
    TopLeft,

    [JsonStringEnumMemberName("top")]
    Top,

    [JsonStringEnumMemberName("topRight")]
    TopRight,

    [JsonStringEnumMemberName("left")]
    Left,

    [JsonStringEnumMemberName("middle")]
    Middle,

    [JsonStringEnumMemberName("right")]
    Right,

    [JsonStringEnumMemberName("bottomLeft")]
    BottomLeft,

    [JsonStringEnumMemberName("bottom")]
    Bottom,

    [JsonStringEnumMemberName("bottomRight")]
    BottomRight,
}

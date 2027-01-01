using System.Text.Json.Serialization;

namespace SlideWorks.Core.Wheels;

// What is asked of a wheel (SW-623 C4). On the wire as the member's name in camelCase.
[JsonConverter(typeof(JsonStringEnumConverter<WheelCommand>))]
public enum WheelCommand
{
    [JsonStringEnumMemberName("spin")]
    Spin,

    [JsonStringEnumMemberName("keepIn")]
    KeepIn,

    [JsonStringEnumMemberName("takeOff")]
    TakeOff,

    [JsonStringEnumMemberName("putBack")]
    PutBack,

    [JsonStringEnumMemberName("reset")]
    Reset,
}

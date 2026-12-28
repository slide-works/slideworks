using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Realtime.Presenting;

// What SetCountdown asks of the countdown (SW-614 C4). On the wire as the member's name in camelCase.
[JsonConverter(typeof(JsonStringEnumConverter<CountdownCommand>))]
public enum CountdownCommand
{
    [JsonStringEnumMemberName("start")]
    Start,

    [JsonStringEnumMemberName("pause")]
    Pause,

    [JsonStringEnumMemberName("add")]
    Add,

    [JsonStringEnumMemberName("subtract")]
    Subtract,

    [JsonStringEnumMemberName("reset")]
    Reset,

    [JsonStringEnumMemberName("clear")]
    Clear,

    [JsonStringEnumMemberName("replace")]
    Replace,
}

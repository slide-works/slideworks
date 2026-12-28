using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Realtime.Presenting;

// A countdown's state (SW-614 C3): "ready", "running" or "paused" on the wire. Time up is not a state: it is running with
// no time left.
[JsonConverter(typeof(JsonStringEnumConverter<CountdownState>))]
public enum CountdownState
{
    [JsonStringEnumMemberName("ready")]
    Ready,

    [JsonStringEnumMemberName("running")]
    Running,

    [JsonStringEnumMemberName("paused")]
    Paused,
}

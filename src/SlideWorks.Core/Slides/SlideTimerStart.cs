using System.Text.Json.Serialization;

namespace SlideWorks.Core.Slides;

// What starts a slide's timer. On the wire and in Slide.TimerJson it is "onArrival" or "manual".
[JsonConverter(typeof(JsonStringEnumConverter<SlideTimerStart>))]
public enum SlideTimerStart
{
    [JsonStringEnumMemberName("onArrival")]
    OnArrival,

    [JsonStringEnumMemberName("manual")]
    Manual,
}

using System.Text.Json.Serialization;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Realtime.Presenting;

namespace SlideWorks.WebApi.Realtime;

// The countdown as a guest gets it (SW-614 C3): no key, chime or start setting. Here is true when the slide on screen is
// its own slide. Clock is there while running, LeftMs otherwise.
public sealed record AudienceCountdown(
    bool Here,
    CountdownState State,
    long LimitMs,
    long WarnMs,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Label,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] RoundClock? Clock = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] long? LeftMs = null);

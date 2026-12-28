using System.Text.Json.Serialization;
using SlideWorks.Core.Polls;

namespace SlideWorks.WebApi.Realtime.Presenting;

// The countdown everyone who presents sees (SW-614 C3), and what a client sends back in PresentationResume. Key is its own
// slide. LimitMs is the full time with minutes added or taken today; SetMs the length the deck gave it. Clock is there
// while running, LeftMs while ready or paused (and always in a resume), never both. SoundBlocked is left off when false.
public sealed record PresentationCountdown(
    string Key,
    CountdownState State,
    long LimitMs,
    long SetMs,
    long WarnMs,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Label,
    bool Chime,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] RoundClock? Clock = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] long? LeftMs = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] bool SoundBlocked = false);

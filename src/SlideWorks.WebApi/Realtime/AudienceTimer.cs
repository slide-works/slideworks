using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Realtime;

// The timer of the slide on screen as a guest gets it (SW-614 C2).
public sealed record AudienceTimer(
    int LimitMs,
    int WarnMs,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Label);

using System.Text.Json.Serialization;

namespace SlideWorks.Core.Slides;

// The timer a deck's author puts on a slide (SW-614 C1). Its JSON is what Slide.TimerJson stores and what get_deck gives
// back: {seconds, label?, start, warn?, chime}. Warn is null when the author left it to the default.
public sealed record SlideTimer(
    [property: JsonPropertyName("seconds"), JsonRequired] int Seconds,
    [property: JsonPropertyName("label"), JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Label,
    [property: JsonPropertyName("start"), JsonRequired] SlideTimerStart Start,
    [property: JsonPropertyName("warn"), JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? Warn,
    [property: JsonPropertyName("chime"), JsonRequired] bool Chime)
{
    private const int SHORT_SECONDS = 120;

    private const int SHORT_WARN_SECONDS = 10;

    private const int WARN_SECONDS = 60;

    // The seconds left at which the countdown turns orange.
    [JsonIgnore]
    public int WarnSeconds => Warn ?? (Seconds <= SHORT_SECONDS ? SHORT_WARN_SECONDS : WARN_SECONDS);
}

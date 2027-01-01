using System.Text.Json.Serialization;
using SlideWorks.Core.Wheels;
using SlideWorks.WebApi.Realtime.Presenting;

namespace SlideWorks.WebApi.Realtime;

// The wheel on screen as guests get it (SW-623 C5): PresentationWheel without its key and what only a presenter needs.
// Last is there from the start of a spin, and a client must not show it until the spin's time is up.
public sealed record AudienceWheel(
    int Total,
    int On,
    IReadOnlyList<int> Off,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] WheelPick? Last,
    IReadOnlyList<string> Before,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] WheelSpin? Spin = null);

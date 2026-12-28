using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Realtime.Presenting;

// UpdatePresentation's argument (P2): the position and switches a client asks for. The server clamps the position to the
// deck's current slides and steps; last write wins.
// Opening marks the player's first move to the slide it was already on (SW-614 C4).
public sealed record PresentationUpdate(
    int Slide,
    int Step,
    bool Black,
    bool SkipDeepDives,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)] bool Opening = false);

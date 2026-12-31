using System.Text.Json.Serialization;
using SlideWorks.Core.Polls.Quick;

namespace SlideWorks.WebApi.Features.QuickPolls.Contracts;

// The body of POST api/decks/{id}/quick-polls (SW-619 C2). Slide is the 1-based slide the presenter is on. Options are A to
// D's typed texts, Lowest and Highest the Number range; long, so a number too big for the range is refused with its own
// words. A body without slide or preset, or with a preset that isn't one, is a 400.
public sealed record StartQuickPoll(
    [property: JsonRequired] int Slide,
    [property: JsonRequired] QuickPreset Preset,
    string? Question = null,
    IReadOnlyList<string>? Options = null,
    long? Lowest = null,
    long? Highest = null,
    bool HideResults = false);

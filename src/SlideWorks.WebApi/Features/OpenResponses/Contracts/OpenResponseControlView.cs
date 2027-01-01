using System.Text.Json.Serialization;
using SlideWorks.Core.OpenResponses;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Features.QuickPolls.Contracts;

namespace SlideWorks.WebApi.Features.OpenResponses.Contracts;

// The presenter's view of a word-cloud or open-text slide (open-response-control.json): every entry, hidden ones
// included. Round is left out while Phase is draft. Results stays live and Opens stays arrival in this feature (D10). Limit
// is the slide's setting in whole seconds, in every phase, not the open round's time; it is left out without one. Quick
// and Question are there only on a quick poll's word cloud or short text (SW-619 C11), which has no slide to read the
// question from; Question is "" when none was typed.
public record OpenResponseControlView(
    OpenResponseKind Kind,
    OpenResponsePhase Phase,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Round,
    int Number,
    int Revision,
    OpenResponseResults Results,
    OpenResponseOpens Opens,
    bool Revealed,
    int Guests,
    IReadOnlyList<ControlEntry> Entries,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] RoundClock? Clock = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? Limit = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] QuickControl? Quick = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Question = null);

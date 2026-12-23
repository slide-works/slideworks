using SlideWorks.WebApi.Features.Decks.Views;

namespace SlideWorks.WebApi.Features.Render.Draft;

// The slides that can be drawn, as a play view, and the ones that can't, with why. A drawn slide keeps its number in the
// request, so a refused one leaves a gap.
public sealed record DraftResult(DeckPlayView View, IReadOnlyList<DraftRefusal> Refused);

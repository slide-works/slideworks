namespace SlideWorks.WebApi.Features.Render.Server;

// What a preview drew. Drawn and NotDrawn are slide numbers in the order asked; Failed is each slide that was tried and
// could not be drawn, with the reason. NotDrawn holds the slides that were not tried.
public sealed record DeckSlidesDrawn(
    IReadOnlyList<int> Drawn,
    IReadOnlyList<(int Number, string Reason)> Failed,
    IReadOnlyList<int> NotDrawn,
    DeckSlidesStop Stop);

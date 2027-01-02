namespace SlideWorks.WebApi.Features.Results.Contracts;

// A slide of the deck, deleted ones without a Number (K4). Question is the "question" slot now, "" when the layout has none.
public sealed record ResultSlide(Guid Id, int? Number, string Layout, string SlotsJson, string Question);

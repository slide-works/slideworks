namespace SlideWorks.WebApi.Features.OpenResponses.Contracts;

// The body of hide and restore, which may be left out (SW-619 C11). Round is the round the screen was showing; quick poll
// screens always send it.
public sealed record EntryChangeRequest(string? Round = null);

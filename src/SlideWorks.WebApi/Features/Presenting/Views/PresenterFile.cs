namespace SlideWorks.WebApi.Features.Presenting.Views;

// A file as the presenter window and the remote see it (SW-569 C9). Slides are the numbers of the live slides it goes
// with. HandedOut is for the open session, and false without one.
public sealed record PresenterFile(string Id, string Name, string Size, bool Audience, string? Note, IReadOnlyList<int> Slides, bool HandedOut);

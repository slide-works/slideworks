namespace SlideWorks.WebApi.Features.Pages.Files;

// A link that needs no sign-in, and how long it stays open, in words.
public sealed record PageFileLink(string Url, string ExpiresLabel);

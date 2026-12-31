namespace SlideWorks.WebApi.Features.QuickPolls.Contracts;

// The body of POST .../quick-polls/{quick}/save (C2, C9): the saved slide's question, or none for the poll's own.
public sealed record SaveQuickPoll(string? Question = null);

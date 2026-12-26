namespace SlideWorks.WebApi.Features.Polls.Contracts;

// The body of POST .../time (C2). 10 is the only value taken.
public sealed record AddTimeRequest(int? Seconds);

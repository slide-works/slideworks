namespace SlideWorks.WebApi.Features.OpenResponses.Contracts;

// The body of POST /api/decks/{id}/slides/{slide}/response/time. 10 is the only value taken.
public sealed record AddResponseTimeRequest(int? Seconds);

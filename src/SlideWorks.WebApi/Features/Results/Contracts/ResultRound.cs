namespace SlideWorks.WebApi.Features.Results.Contracts;

// A round and when it opened, which orders it among a question's rounds. Round.Number is 0 here (K4).
public sealed record ResultRound(DateTimeOffset OpenedAt, TalkRound Round);

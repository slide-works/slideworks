namespace SlideWorks.WebApi.Features.Results.Contracts;

// One talk of TalkList. StartedOn is ready to show.
public sealed record TalkListEntry(string Id, string StartedOn, int Joined, bool Live);

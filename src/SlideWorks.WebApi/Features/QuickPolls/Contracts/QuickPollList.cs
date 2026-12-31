namespace SlideWorks.WebApi.Features.QuickPolls.Contracts;

// GET api/decks/{id}/quick-polls (C9): the deck's last ended talk and its kept quick polls. With none, Polls is empty,
// PlayedOn null and Joined 0, and the card isn't drawn.
public sealed record QuickPollList(string? PlayedOn, int Joined, IReadOnlyList<QuickPollItem> Polls);

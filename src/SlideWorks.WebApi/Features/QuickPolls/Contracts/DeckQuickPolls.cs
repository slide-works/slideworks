namespace SlideWorks.WebApi.Features.QuickPolls.Contracts;

// get_poll_results without a slide (C10): the whole deck's kept quick polls.
public sealed record DeckQuickPolls(IReadOnlyList<QuickPollResult> QuickPolls);

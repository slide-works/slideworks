using SlideWorks.WebApi.Features.Polls.Contracts;

namespace SlideWorks.WebApi.Features.QuickPolls.Contracts;

// What a quick poll action answers (C2): the presenter's view, with its Quick set.
public sealed record QuickPollView(PollControlView Poll);

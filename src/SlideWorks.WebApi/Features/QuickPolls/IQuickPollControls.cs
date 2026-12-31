using SlideWorks.WebApi.Features.Polls.Contracts;

namespace SlideWorks.WebApi.Features.QuickPolls;

// The presenter's view of a quick poll (C3), asked by PollReader last, after the slide's own question and the quiz: the
// current quick poll when it was asked on the slide at this 1-based number, else null.
public interface IQuickPollControls
{
    Task<PollControlView?> ControlAsync(string deckId, int slide);
}

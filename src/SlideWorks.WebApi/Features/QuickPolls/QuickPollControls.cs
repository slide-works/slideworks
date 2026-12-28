using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Polls.Contracts;

namespace SlideWorks.WebApi.Features.QuickPolls;

// TODO: a stand-in with no quick poll. The view read from the quick poll's rows replaces it.
[RegisterPerRequest(For = typeof(IQuickPollControls))]
public class QuickPollControls : IQuickPollControls
{
    public Task<PollControlView?> ControlAsync(string deckId, int slide) => Task.FromResult<PollControlView?>(null);
}

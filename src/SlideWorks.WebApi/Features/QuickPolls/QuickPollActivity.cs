using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Polls.Contracts;

namespace SlideWorks.WebApi.Features.QuickPolls;

// TODO: a stand-in with no quick poll. The activity read from the quick poll's rows replaces it.
[RegisterPerRequest(For = typeof(IQuickPollActivity))]
public class QuickPollActivity : IQuickPollActivity
{
    public Task<PollActivity?> ActivityAsync(string deckId, Guid sessionId, int slide) => Task.FromResult<PollActivity?>(null);
}

using Agoda.IoC.Core;
using SlideWorks.Core.Polls.Quick;
using SlideWorks.WebApi.Features.QuickPolls.Contracts;

namespace SlideWorks.WebApi.Features.QuickPolls;

// TODO: a stand-in: one sample item, an empty list and no waiting saves. The saves on the quick poll's rows replace it.
[RegisterPerRequest(For = typeof(IQuickPollSaves))]
public class QuickPollSaves : IQuickPollSaves
{
    public Task<QuickPollItem> SaveAsync(string deckId, Guid quickId, SaveQuickPoll save) => Task.FromResult(new QuickPollItem(
        "3f6a1c2e-9b47-4d58-a1f0-7c2e5b90d001", QuickPreset.YesNo, "Who has tried this?", 8, 38, "Yes 68%", QuickSaved.Waiting, null));

    public Task<QuickPollList> ListAsync(string deckId) => Task.FromResult(new QuickPollList(null, 0, []));

    public Task ApplyWaitingAsync(string deckId, Guid sessionId) => Task.CompletedTask;
}

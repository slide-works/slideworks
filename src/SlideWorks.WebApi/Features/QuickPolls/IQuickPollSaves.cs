using SlideWorks.WebApi.Features.QuickPolls.Contracts;

namespace SlideWorks.WebApi.Features.QuickPolls;

// Keeping quick polls (C9): saving one as a slide, and the last talk's list. The caller of SaveAsync and ListAsync has
// already checked that the person may present the deck.
public interface IQuickPollSaves
{
    // While the talk is live the save is only marked. Refuses as IQuickPolls does.
    Task<QuickPollItem> SaveAsync(string deckId, Guid quickId, SaveQuickPoll save);

    Task<QuickPollList> ListAsync(string deckId);

    // Adds the slides of the session's waiting saves, once its end is committed. Never fails the end of the talk.
    Task ApplyWaitingAsync(string deckId, Guid sessionId);
}

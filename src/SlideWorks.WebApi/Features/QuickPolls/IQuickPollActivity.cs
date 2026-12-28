using SlideWorks.WebApi.Features.Polls.Contracts;

namespace SlideWorks.WebApi.Features.QuickPolls;

// What a guest's phone gets of a quick poll (C4), asked by AudienceActivity last, after the slide's own question and the
// quiz: the session's current quick poll, open or closed, only when it was asked on the slide at this 1-based number, else
// null. The same rules as AudienceActivity's apply: it only reads, and never publishes.
public interface IQuickPollActivity
{
    Task<PollActivity?> ActivityAsync(string deckId, Guid sessionId, int slide);
}

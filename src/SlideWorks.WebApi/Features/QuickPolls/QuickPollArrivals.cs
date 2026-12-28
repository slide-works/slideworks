using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Features.QuickPolls;

// What closes a quick poll when the presenter leaves its slide or the talk ends (C5).
// TODO: a stand-in that only logs. The arrival rule and the end of the talk's cleanup replace it.
[RegisterSingleton(Concrete = true)]
public class QuickPollArrivals(ILogger<QuickPollArrivals> logger)
{
    // The presenter may have moved: reads where they are.
    public Task ArriveAsync(string deckId)
    {
        logger.LogDebug("No quick poll to leave on deck {DeckId}", deckId);
        return Task.CompletedTask;
    }

    // The talk is ending, or has just ended. Called twice for one end, so a repeat finds nothing to do.
    public Task EndSessionAsync(string deckId, Guid sessionId)
    {
        logger.LogDebug("No quick poll to end on deck {DeckId}, session {SessionId}", deckId, sessionId);
        return Task.CompletedTask;
    }
}

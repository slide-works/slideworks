using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Realtime.Presenting;

namespace SlideWorks.WebApi.Features.Quiz;

// Runs the quiz's arrival rule (IQuizRounds.ArriveAsync, C7) for where the presenter is. States reach observers out of
// order, from several devices and pods, so a state is only a signal for the deck: under the lock quiz-arrival:<deck id>,
// one arrival at a time across pods, each turn reads the position the registry holds now and arrives there. So the last
// signal after the last move always reads that move. A position that is no longer current when the rule has the deck's lock
// does nothing (isCurrent), so a turn whose lease lapsed can't apply an old step over a newer one: the newer move's own
// signal arrives there. It never drops a signal for being old itself.
//
// Lock order: quiz-arrival:<deck id>, then poll:<deck id> (IQuizRounds), then the feed's and the publisher's (its refresh and
// publish). It never takes poll-arrival:<deck id>. Nothing holding any of the later locks may take this one: only the
// registry's observer loop and Go live call it, holding none.
//
// It never throws: a move and Go live must not fail for the quiz. A failure is logged, and the next signal tries again.
// A deck that has no quiz takes no lock here.
//
// Registered twice, so there are two instances (a collection entry can't come from a factory). Harmless: it holds no state.
[RegisterSingleton(Concrete = true)]
[RegisterSingleton(For = typeof(IPresentationObserver), OfCollection = true)]
public sealed class QuizArrivalObserver(IServiceScopeFactory scopes, ILiveLocks locks, ILogger<QuizArrivalObserver> logger)
    : IPresentationObserver
{
    public Task OnChangedAsync(PresentationState state) => ArriveAsync(state.DeckId);

    // Also for Go live, when the presentation may already be on a quiz.
    public async Task ArriveAsync(string deckId)
    {
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var services = scope.ServiceProvider;
            // A run needs a slide with quiz settings, and those are kept when the slide changes or goes.
            if (!await services.GetRequiredService<AppDbContext>().Polls.AnyAsync(p => p.DeckId == deckId && p.Quiz != null))
            {
                return;
            }
            await using var lease = await locks.AcquireAsync(LiveKeys.QuizArrivalLock(deckId));
            var presentations = services.GetRequiredService<IPresentations>();
            if (await presentations.GetAsync(deckId) is not { } at)
            {
                return;
            }
            await services.GetRequiredService<IQuizRounds>().ArriveAsync(deckId, at.Slide, at.Step,
                async () => await presentations.GetAsync(deckId) is { } now && (now.Slide, now.Step) == (at.Slide, at.Step));
        }
        catch (Exception e)
        {
            logger.LogError(e, "The quiz arrival rule failed for deck {DeckId}", deckId);
        }
    }
}

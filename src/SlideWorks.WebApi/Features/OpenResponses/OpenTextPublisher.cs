using Agoda.IoC.Core;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Features.QuickPolls;
using SlideWorks.WebApi.Features.QuickPolls.Contracts;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Features.OpenResponses;

// Publishes the open-text slide's round as it stands: the audience copy with hidden answers left out, and the presenter
// copy with every answer. A newly opened round is already revealed and already includes its answers (D14). A singleton,
// so the rows are read through a scope.
[RegisterSingleton(For = typeof(IOpenTextPublisher))]
public sealed class OpenTextPublisher(IServiceScopeFactory scopes, IAudienceEvents events, TimeProvider clock) : IOpenTextPublisher
{
    public async Task PublishAsync(string deckId, int slide, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        await using var scope = scopes.CreateAsyncScope();
        if (await scope.ServiceProvider.GetRequiredService<OpenAnswers>().TalliesAsync(deckId, slide, cancellationToken) is not { } tallies)
        {
            return;
        }
        var (audience, presenter) = tallies;
        // By the tally's own round, so the answers and the quick poll's id can't come from different polls.
        if (presenter.Round is { } round
            && await scope.ServiceProvider.GetRequiredService<QuickPollViews>().OpenOfRoundAsync(Guid.Parse(round)) is { } open)
        {
            // Dismissed between the two reads: publish nothing, the gone event follows.
            if (open.Quick.Dismissed)
            {
                return;
            }
            // The room's copy never carries the presenter's settings.
            audience = audience with { Quick = open.Quick with { Small = false, Saved = QuickSaved.None }, Question = open.Question };
            presenter = presenter with { Quick = open.Quick, Question = open.Question };
        }
        await events.PublishAsync(audience with { Clock = RoundClocks.Restamp(audience.Clock, clock.GetUtcNow()) });
        await events.PublishAsync(presenter with { Clock = RoundClocks.Restamp(presenter.Clock, clock.GetUtcNow()) });
    }
}

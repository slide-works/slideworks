using Agoda.IoC.Core;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Features.OpenResponses.Contracts;
using SlideWorks.WebApi.Features.QuickPolls;
using SlideWorks.WebApi.Features.QuickPolls.Contracts;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Features.OpenResponses;

// Publishes a word-cloud slide's round as WordCloudReader reads it: the presenter's event with every word, then the
// audience's with the hidden words left out (D4, D6). A slide the reader returns null for publishes nothing, and a read
// that throws publishes nothing either. A singleton: the reader is per request, so it is resolved in a scope of its own
// on each call.
[RegisterSingleton(For = typeof(IWordCloudPublisher))]
public sealed class WordCloudPublisher(IServiceScopeFactory scopes, IAudienceEvents events, TimeProvider clock) : IWordCloudPublisher
{
    public async Task PublishAsync(string deckId, int slide, CancellationToken cancellationToken)
    {
        WordCloudTally? tally;
        await using (var scope = scopes.CreateAsyncScope())
        {
            tally = await scope.ServiceProvider.GetRequiredService<WordCloudReader>().ReadAsync(deckId, slide, cancellationToken);
            // By the tally's own round, so the words and the quick poll's id can't come from different polls.
            if (tally?.Round is { } round
                && await scope.ServiceProvider.GetRequiredService<QuickPollViews>().OpenOfRoundAsync(Guid.Parse(round)) is { } open)
            {
                // Dismissed between the two reads: publish nothing, the gone event follows.
                tally = open.Quick.Dismissed ? null : tally with { Quick = open.Quick, Question = open.Question };
            }
        }
        if (tally is null)
        {
            return;
        }
        await events.PublishAsync(tally with { Clock = RoundClocks.Restamp(tally.Clock, clock.GetUtcNow()) });
        // The room's copy never carries the presenter's settings.
        var quick = tally.Quick is { } asked ? asked with { Small = false, Saved = QuickSaved.None } : null;
        await events.PublishAsync(tally with { Target = OpenResponseTarget.Audience, Quick = quick, Words = [.. tally.Words.Where(w => !w.Hidden)], Clock = RoundClocks.Restamp(tally.Clock, clock.GetUtcNow()) });
    }
}

using Microsoft.Extensions.Logging.Abstractions;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Realtime;

[TestFixture]
public class InMemoryAudienceEventsTests
{
    [Test]
    public async Task PublishDelivered_WhenASubscriberThrewCancellationOnce_ShouldStillDeliverTheNextEvent()
    {
        using var events = new InMemoryAudienceEvents(NullLogger<InMemoryAudienceEvents>.Instance);
        var seen = new List<string>();
        var first = true;
        using var subscription = events.Subscribe("deck-1", audienceEvent =>
        {
            if (first)
            {
                first = false;
                throw new OperationCanceledException();
            }
            seen.Add(audienceEvent.DeckId);
            return Task.CompletedTask;
        });

        await Within(events.PublishDeliveredAsync(new AudienceEnded("deck-1")));
        await Within(events.PublishDeliveredAsync(new AudienceEnded("deck-1")));

        seen.ShouldBe(["deck-1"]);
    }

    // A wait that fails instead of hanging.
    private static async Task Within(Task task)
    {
        if (await Task.WhenAny(task, Task.Delay(Gate.DefaultLimit)) != task)
        {
            throw new TimeoutException($"Not done within {Gate.DefaultLimit.TotalSeconds:0.#} s.");
        }
        await task;
    }
}

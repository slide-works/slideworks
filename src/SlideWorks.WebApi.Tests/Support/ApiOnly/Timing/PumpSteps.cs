using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Features.OpenResponses;

namespace SlideWorks.WebApi.Tests.Support.Timing;

// For a test that waits for what a guest's words or text publish (SW-2187). The pump publishes on the thread pool, so a
// send can fall inside the half second after a publish even when the test stepped the clock in between, and then waits for
// the pump's next turn, which the fake clock has to reach.
public static class PumpSteps
{
    // Steps the clock until next completes, as the pump may not have armed its timer at the first step. next must end on
    // its own: a hub receiver's read gives up after 10 seconds.
    public static async Task<T> SteppedUntilAsync<T>(this FakeTimeProvider clock, Task<T> next)
    {
        while (!next.IsCompleted)
        {
            clock.Advance(OpenResponsePump.Interval);
            await Task.WhenAny(next, Task.Delay(TimeSpan.FromMilliseconds(50)));
        }
        return await next;
    }
}

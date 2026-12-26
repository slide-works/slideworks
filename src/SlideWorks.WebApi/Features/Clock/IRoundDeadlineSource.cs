namespace SlideWorks.WebApi.Features.Clock;

// One kind of round that closes by itself. Every registered source is asked by the one service that waits for deadlines,
// on every instance, so RunDueAsync must do each round once however many instances run it.
public interface IRoundDeadlineSource
{
    // The earliest moment something is due, or null when nothing is waiting.
    Task<DateTimeOffset?> NextAsync();

    // Does everything that is due at now.
    Task RunDueAsync(DateTimeOffset now);
}

using System.Collections.Concurrent;
using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Features.Quiz;

// How often one guest may ask for a name (C8): NAMES_PER_MINUTE tries at one and SUGGESTIONS_PER_MINUTE suggestions, each
// in a fixed one-minute window on the app's clock, whatever comes of them. Per process, like AnswerLimiter. Windows that
// have ended are swept at most once a window.
[RegisterSingleton]
public sealed class QuizNameLimiter(TimeProvider clock)
{
    public const int NAMES_PER_MINUTE = 10;

    public const int SUGGESTIONS_PER_MINUTE = 30;

    private static readonly TimeSpan WINDOW = TimeSpan.FromMinutes(1);

    private readonly ConcurrentDictionary<(string GuestId, bool Suggestion), Window> _windows = new();
    private long _nextSweepTicks;

    public bool TryName(string guestId) => TryAcquire((guestId, false), NAMES_PER_MINUTE);

    public bool TrySuggestion(string guestId) => TryAcquire((guestId, true), SUGGESTIONS_PER_MINUTE);

    private bool TryAcquire((string GuestId, bool Suggestion) key, int limit)
    {
        var now = clock.GetUtcNow();
        SweepEndedWindows(now);
        var window = _windows.AddOrUpdate(
            key,
            _ => new Window(now, 1),
            (_, current) => now - current.Start >= WINDOW ? new Window(now, 1) : current with { Count = current.Count + 1 });
        return window.Count <= limit;
    }

    private void SweepEndedWindows(DateTimeOffset now)
    {
        var due = Interlocked.Read(ref _nextSweepTicks);
        if (now.UtcTicks < due || Interlocked.CompareExchange(ref _nextSweepTicks, now.UtcTicks + WINDOW.Ticks, due) != due)
        {
            return;
        }
        foreach (var entry in _windows)
        {
            if (now - entry.Value.Start >= WINDOW)
            {
                _windows.TryRemove(entry);
            }
        }
    }

    private sealed record Window(DateTimeOffset Start, int Count);
}

using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Realtime.Captions;

// One lock per deck for the captions room and the control rules that touch it (D41): the control check, the room change and
// the hand-over on TakeControl run under it, so a call from a phone that has just lost control can't change the room after
// the take. Held for the length of one hub call or one sweep. A holder may be inside an outbound SendAsync to a joiner, so a slow
// write can stall this deck's gate for its length; it never waits for a client to process a message or call back in, and
// other decks have their own gates.
//
// An entry exists only while a caller holds or waits for the deck's lock: the last one out removes it, so the table is bounded
// by the calls in flight and a deck id that never reaches the gate costs nothing. (Callers also check the role first, so an
// anonymous caller naming arbitrary decks never gets here.)
[RegisterSingleton(Concrete = true)]
public sealed class CaptionsDeckGate
{
    private readonly Dictionary<string, Entry> _entries = new(StringComparer.Ordinal);
    private readonly Lock _lock = new();

    // The decks that have a lock right now (callers holding or waiting). For tests.
    public int ActiveCount
    {
        get
        {
            lock (_lock)
            {
                return _entries.Count;
            }
        }
    }

    // Completes once at least `users` callers hold or wait for the deck's lock (the entry's count is bumped before the wait
    // starts). For tests: a holder learns that another caller has queued behind it, without a poll or a delay.
    public Task UntilUsersAsync(string deckId, int users)
    {
        lock (_lock)
        {
            if (!_entries.TryGetValue(deckId, out var entry))
            {
                throw new InvalidOperationException("No caller holds or waits for the deck's lock.");
            }
            if (entry.Users >= users)
            {
                return Task.CompletedTask;
            }
            var source = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            entry.Watchers.Add((users, source));
            return source.Task;
        }
    }

    public async Task<IAsyncDisposable> LockAsync(string deckId)
    {
        Entry entry;
        lock (_lock)
        {
            if (!_entries.TryGetValue(deckId, out entry!))
            {
                entry = _entries[deckId] = new Entry();
            }
            entry.Users++;
            entry.Watchers.RemoveAll(w => entry.Users >= w.Users && w.Source.TrySetResult());
        }
        try
        {
            await entry.Semaphore.WaitAsync();
        }
        catch
        {
            Exit(deckId, entry);
            throw;
        }
        return new Releaser(this, deckId, entry);
    }

    private void Exit(string deckId, Entry entry)
    {
        lock (_lock)
        {
            if (--entry.Users == 0)
            {
                _entries.Remove(deckId);
            }
        }
    }

    private sealed class Entry
    {
        public SemaphoreSlim Semaphore { get; } = new(1, 1);
        public int Users { get; set; }
        public readonly List<(int Users, TaskCompletionSource Source)> Watchers = [];
    }

    private sealed class Releaser(CaptionsDeckGate gate, string deckId, Entry entry) : IAsyncDisposable
    {
        public ValueTask DisposeAsync()
        {
            entry.Semaphore.Release();
            gate.Exit(deckId, entry);
            return ValueTask.CompletedTask;
        }
    }
}

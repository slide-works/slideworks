using System.Collections.Concurrent;
using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Realtime.Captions;

// One lock per deck for the captions room and the control rules that touch it (D41): the control check, the room change and
// the hand-over on TakeControl run under it, so a call from a phone that has just lost control can't change the room after
// the take. Held for the length of one hub call or one sweep, never across a wait for a client.
[RegisterSingleton(Concrete = true)]
public sealed class CaptionsDeckGate
{
    private readonly ConcurrentDictionary<string, SemaphoreSlim> _locks = new(StringComparer.Ordinal);

    public async Task<IAsyncDisposable> LockAsync(string deckId)
    {
        var gate = _locks.GetOrAdd(deckId, _ => new SemaphoreSlim(1, 1));
        await gate.WaitAsync();
        return new Releaser(gate);
    }

    private sealed class Releaser(SemaphoreSlim gate) : IAsyncDisposable
    {
        public ValueTask DisposeAsync()
        {
            gate.Release();
            return ValueTask.CompletedTask;
        }
    }
}

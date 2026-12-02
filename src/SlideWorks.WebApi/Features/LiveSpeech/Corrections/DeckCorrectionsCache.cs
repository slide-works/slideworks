using System.Collections.Concurrent;
using Agoda.IoC.Core;
using SlideWorks.Core.Captions;

namespace SlideWorks.WebApi.Features.LiveSpeech.Corrections;

// The live reader's 30-second per-deck cache. A successful PUT calls Forget; a read that began before a Forget is not kept
// (Generation), so it cannot put the old list back.
[RegisterSingleton]
public sealed class DeckCorrectionsCache(TimeProvider clock)
{
    public static readonly TimeSpan KEEP_FOR = TimeSpan.FromSeconds(30);

    private readonly ConcurrentDictionary<string, (DateTimeOffset At, IReadOnlyList<DeckCorrection> List)> _lists = new(StringComparer.Ordinal);
    private long _generation;

    public long Generation => Interlocked.Read(ref _generation);

    public bool TryGet(string deckId, out IReadOnlyList<DeckCorrection> list)
    {
        if (_lists.TryGetValue(deckId, out var hit) && clock.GetUtcNow() - hit.At < KEEP_FOR)
        {
            list = hit.List;
            return true;
        }

        list = [];
        return false;
    }

    // Keeps the list only when no Forget has happened since the generation the read began at.
    public void Put(string deckId, IReadOnlyList<DeckCorrection> list, long readAt)
    {
        if (Generation == readAt)
        {
            _lists[deckId] = (clock.GetUtcNow(), list);
        }
    }

    public void Forget(string deckId)
    {
        Interlocked.Increment(ref _generation);
        _lists.TryRemove(deckId, out _);
    }
}

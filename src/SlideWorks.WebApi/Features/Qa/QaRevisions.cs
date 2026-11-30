using Agoda.IoC.Core;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Features.Qa;

// Each Q&A round's list revision (Q5): it moves whenever a question is added or changes state, hidden or on screen, and a
// phone re-reads its list when it does. Every revision is a "qa" ILiveSeq value, so it only increases, also after a restart
// and across pods. Held in the live store under qa-rev:<round id>, where every pod sees it; a round no pod holds yet starts
// from the sequence, so a revision is never 0.
[RegisterSingleton]
public sealed class QaRevisions(ILiveStore store, ILiveSeq seq)
{
    public async Task<long> CurrentAsync(string roundId)
    {
        var key = LiveKeys.QaRevision(roundId);
        if (await store.GetAsync<long>(key) is { } held)
        {
            return held.Value;
        }
        var started = await seq.NextAsync(LiveScopes.QA);
        if (await store.SetIfAbsentAsync(key, started, LiveKeys.AreaTtl))
        {
            return started;
        }
        // Another pod seeded it between the read and the write: its value stands.
        return (await store.GetAsync<long>(key))!.Value;
    }

    // Moves the round's revision on and returns it.
    public async Task<long> BumpAsync(string roundId)
    {
        var key = LiveKeys.QaRevision(roundId);
        while (true)
        {
            var held = await store.GetAsync<long>(key);
            var next = await seq.NextAsync(LiveScopes.QA);
            var written = held is null
                ? await store.SetIfAbsentAsync(key, next, LiveKeys.AreaTtl)
                : await store.CompareAndSetAsync(key, held.Version, next, LiveKeys.AreaTtl);
            if (written)
            {
                return next;
            }
            // A concurrent bump landed first; the next value is higher than its.
        }
    }
}

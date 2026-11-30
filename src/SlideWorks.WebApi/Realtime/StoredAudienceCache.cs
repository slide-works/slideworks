using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Translations;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Realtime;

// The audience feed's per-language cache in the live store (SW-286, C9), so a join on any pod reads what the last publish on
// any pod composed. One state per effective language under feed:<deck id>:<language>, and feed:<deck id>:langs: the
// authoritative index, holding the translation settings the states were composed under, every language cached, and an epoch.
// A payload counts only when its language is in the index and it carries the index's epoch, so a payload the index no longer
// vouches for (an invalidation that failed midway, a language dropped, a stale holder's late write) is a miss, never a hit.
// Every method runs under the deck's feed lock (LiveKeys.FeedLock), and every write to the index is a compare-and-set on the
// version read before the work it vouches for (C5): a refusal means the lease was lost and throws LiveUnavailableException.
// feed:<deck id>:langs is a versioned JSON value and not a Redis set: C9 amendment D26, so the language index and its settings
// change atomically and a stale holder's write is refused.
[RegisterSingleton]
public sealed class StoredAudienceCache(ILiveStore store)
{
    // The cached state for the guest's language, composed under the settings recorded in langs. Null when nothing is cached.
    public async Task<AudienceState?> GetAsync(string deckId, string? language)
    {
        if (await store.GetAsync<CachedLanguages>(LiveKeys.FeedLanguages(deckId)) is not { Value.Settings: { } settings } held)
        {
            return null;
        }
        var effective = AudienceSlideGroups.Effective(settings, language);
        if (!held.Value.Languages.Contains(effective, StringComparer.Ordinal))
        {
            return null;
        }
        if (await store.GetAsync<CachedState>(LiveKeys.Feed(deckId, effective)) is not { } payload || payload.Value.Epoch != held.Value.Epoch)
        {
            return null;
        }
        // The group never goes on the wire, so it is rebuilt here.
        return payload.Value.State with { Group = AudienceSlideGroups.Name(deckId, effective) };
    }

    // The index as it stands, read before the work a later store vouches for.
    public async Task<CacheFence> FenceAsync(string deckId)
    {
        var held = await store.GetAsync<CachedLanguages>(LiveKeys.FeedLanguages(deckId));
        return new CacheFence(held?.Version ?? 0, held?.Value);
    }

    // Caches the states composed under the settings, against the fence read before they were composed. When the settings moved
    // since, the index starts again under a new epoch, so the other languages' states are misses at once.
    public async Task StoreAsync(string deckId, CacheFence fence, TranslationSettings settings, IReadOnlyList<(string Language, AudienceState State)> states)
    {
        var same = fence.Held is { Settings: { } held } && SameSettings(held, settings);
        var epoch = same ? fence.Held!.Epoch : NewEpoch();
        var known = same ? fence.Held!.Languages : [];
        var languages = known.Union(states.Select(s => s.Language), StringComparer.Ordinal).ToList();
        await WriteIndexAsync(deckId, fence.Version, new CachedLanguages(settings, languages, epoch));
        foreach (var (language, state) in states)
        {
            await store.SetAsync(LiveKeys.Feed(deckId, language), new CachedState(epoch, state), LiveKeys.AreaTtl);
        }
    }

    // Drops every cached language of the deck, the ones recorded in langs whoever composed them. The index goes first, as a
    // tombstone written against the version read: a stale holder is refused, and a failure while the payloads are removed
    // leaves no index entry for them. Returns the fence for the tombstone, for the store that follows.
    public async Task<CacheFence> InvalidateAsync(string deckId)
    {
        var before = await FenceAsync(deckId);
        var tombstone = new CachedLanguages(null, [], NewEpoch());
        await WriteIndexAsync(deckId, before.Version, tombstone);
        foreach (var language in before.Held?.Languages ?? [])
        {
            await store.DeleteAsync(LiveKeys.Feed(deckId, language));
        }
        // The version of our own write, found by its epoch: anything else there means another holder wrote after it.
        if (await store.GetAsync<CachedLanguages>(LiveKeys.FeedLanguages(deckId)) is not { } mine || mine.Value.Epoch != tombstone.Epoch)
        {
            throw new LiveUnavailableException($"The audience cache of deck {deckId} changed while it was being invalidated: the feed lease was lost.", null);
        }
        return new CacheFence(mine.Version, mine.Value);
    }

    private async Task WriteIndexAsync(string deckId, long expectedVersion, CachedLanguages index)
    {
        if (!await store.CompareAndSetAsync(LiveKeys.FeedLanguages(deckId), expectedVersion, index, LiveKeys.AreaTtl))
        {
            throw new LiveUnavailableException($"The audience cache of deck {deckId} moved since it was read: the feed lease was lost.", null);
        }
    }

    private static string NewEpoch() => Guid.NewGuid().ToString("N");

    private static bool SameSettings(TranslationSettings held, TranslationSettings read)
        => held.Enabled == read.Enabled && held.Primary == read.Primary && held.Languages.SequenceEqual(read.Languages, StringComparer.Ordinal);

    // Settings null is the tombstone: nothing cached.
    public sealed record CachedLanguages(TranslationSettings? Settings, List<string> Languages, string Epoch);

    public sealed record CacheFence(long Version, CachedLanguages? Held);

    private sealed record CachedState(string Epoch, AudienceState State);
}

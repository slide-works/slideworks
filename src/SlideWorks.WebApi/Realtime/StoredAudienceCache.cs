using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Translations;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Realtime;

// The audience feed's per-language cache in the live store (SW-286, C9), so a join on any pod reads what the last publish on
// any pod composed. One state per effective language under feed:<deck id>:<language>, and feed:<deck id>:langs: the
// authoritative index, holding the translation settings the states were composed under, each language cached with the epoch of its payload, and the epoch of the store that wrote the index.
// A payload counts only when its language is in the index and it carries the index's epoch, so a payload the index no longer
// vouches for (an invalidation that failed midway, a language dropped, a stale holder's late write) is a miss, never a hit.
// Every method runs under the deck's feed lock (LiveKeys.FeedLock), and every write, payloads and index, is a compare-and-set
// on the version read before the work it vouches for (C5): a refusal means the lease was lost and throws LiveUnavailableException.
// The index is committed last, and every store attempt writes its payloads under a new epoch that only the index write publishes.
// Payloads are never deleted, only outdated by the epoch, and the TTL cleans them up.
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
        if (!held.Value.Epochs.TryGetValue(effective, out var epoch))
        {
            return null;
        }
        if (await store.GetAsync<CachedState>(LiveKeys.Feed(deckId, effective)) is not { } payload || payload.Value.Epoch != epoch)
        {
            return null;
        }
        // The group never goes on the wire, so it is rebuilt here.
        // Neither the deck id nor the group is stored: both are left off the JSON.
        return payload.Value.State with { DeckId = deckId, Group = AudienceSlideGroups.Name(deckId, effective) };
    }

    // What the writer saw before it composed: the payload versions of the languages it will write, then the index. Payloads are
    // read first, so any write by another holder after this point either moves a payload version or the index version, and the
    // writes below refuse both (C5).
    public async Task<CacheFence> FenceAsync(string deckId, IReadOnlyCollection<string> languages)
    {
        var versions = await ReadVersionsAsync(deckId, languages);
        var held = await store.GetAsync<CachedLanguages>(LiveKeys.FeedLanguages(deckId));
        return new CacheFence(held?.Version ?? 0, held?.Value, versions);
    }

    // The fence with the payload versions of more languages, for a writer that knows them only after it invalidated. The index is
    // read again after the payloads and must still be the one the fence holds, version and epoch: a payload version newer than
    // the fence means another holder has written since, and without this check the writer would take that version as its own
    // and overwrite the newer holder's payload (a lapsed holder whose index write is then refused leaves the cache unusable).
    public async Task<CacheFence> WatchAsync(CacheFence fence, string deckId, IReadOnlyCollection<string> languages)
    {
        var payloads = await ReadVersionsAsync(deckId, languages);
        var held = await store.GetAsync<CachedLanguages>(LiveKeys.FeedLanguages(deckId));
        if ((held?.Version ?? 0) != fence.Version || held?.Value.Epoch != fence.Held?.Epoch)
        {
            throw new LiveUnavailableException($"The audience cache of deck {deckId} moved while its payloads were being read: the feed lease was lost.", null);
        }
        return fence with { Payloads = payloads };
    }

    // Caches the states composed under the settings, against the fence read before they were composed. Every store attempt
    // takes a new epoch, so nothing it writes counts until the index carries it: every payload is a compare-and-set on the
    // version the fence read (0: absent) and is written under the new epoch, and the index goes last, as the one write that
    // publishes the epoch and the languages with it. A payload of an attempt whose index write is refused, or never comes, is
    // a miss. The index lists each cached language with the epoch of its payload: this attempt's languages under the new epoch,
    // and, while the settings are the same, the other languages under the epochs they were written with, so a join in one
    // language does not drop another's cache. A refusal anywhere means the lease was lost and throws LiveUnavailableException.
    public async Task StoreAsync(string deckId, CacheFence fence, TranslationSettings settings, IReadOnlyList<(string Language, AudienceState State)> states)
    {
        var epoch = NewEpoch();
        var epochs = fence.Held is { Settings: { } held } && SameSettings(held, settings)
            ? new Dictionary<string, string>(fence.Held.Epochs, StringComparer.Ordinal)
            : new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var (language, state) in states)
        {
            if (!fence.Payloads.TryGetValue(language, out var expected))
            {
                throw new InvalidOperationException($"The fence for deck {deckId} did not watch the payload of language {language}.");
            }
            if (!await store.CompareAndSetAsync(LiveKeys.Feed(deckId, language), expected, new CachedState(epoch, state), LiveKeys.AreaTtl))
            {
                throw new LiveUnavailableException($"The audience cache of deck {deckId} moved since it was read: the feed lease was lost.", null);
            }
            epochs[language] = epoch;
        }
        await WriteIndexAsync(deckId, fence.Version, new CachedLanguages(settings, epochs, epoch));
    }

    // Drops every cached language of the deck with one write: the index becomes a tombstone under a new epoch, written against
    // the version read, so a stale holder is refused. Payloads are not deleted (a delete is a write no lease protects): their
    // epoch no longer matches the index, so readers miss them, and the TTL removes them. Returns the fence for the tombstone,
    // for the store that follows.
    public async Task<CacheFence> InvalidateAsync(string deckId)
    {
        var before = await store.GetAsync<CachedLanguages>(LiveKeys.FeedLanguages(deckId));
        var tombstone = new CachedLanguages(null, new Dictionary<string, string>(), NewEpoch());
        await WriteIndexAsync(deckId, before?.Version ?? 0, tombstone);
        // The version of our own write, found by its epoch: anything else there means another holder wrote after it.
        if (await store.GetAsync<CachedLanguages>(LiveKeys.FeedLanguages(deckId)) is not { } mine || mine.Value.Epoch != tombstone.Epoch)
        {
            throw new LiveUnavailableException($"The audience cache of deck {deckId} changed while it was being invalidated: the feed lease was lost.", null);
        }
        return new CacheFence(mine.Version, mine.Value, new Dictionary<string, long>());
    }

    private async Task<IReadOnlyDictionary<string, long>> ReadVersionsAsync(string deckId, IReadOnlyCollection<string> languages)
    {
        var versions = new Dictionary<string, long>();
        foreach (var language in languages)
        {
            versions[language] = (await store.GetAsync<CachedState>(LiveKeys.Feed(deckId, language)))?.Version ?? 0;
        }
        return versions;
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

    // D30: the index is {settings, epochs: {language: epoch}} (accepted over C9/D26's {settings, languages[]}), so a store keeps
    // the other languages cached under their own epochs. Settings null is the tombstone: nothing cached. Epochs maps each cached language to the epoch its payload carries; Epoch is
    // the store attempt's own (unique, and what the index write publishes).
    public sealed record CachedLanguages(TranslationSettings? Settings, IReadOnlyDictionary<string, string> Epochs, string Epoch);

    public sealed record CacheFence(long Version, CachedLanguages? Held, IReadOnlyDictionary<string, long> Payloads);

    private sealed record CachedState(string Epoch, AudienceState State);
}

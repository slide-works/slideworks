using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Translations;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Realtime;

// The audience feed's per-language cache in the live store (SW-286, C9), so a join on any pod reads what the last publish on
// any pod composed. One state per effective language under feed:<deck id>:<language>, and feed:<deck id>:langs holding the
// translation settings the states were composed under and every language cached, so an invalidation drops all of them, not
// only the languages of the seats connected right now. Every method runs under the deck's feed lock (LiveKeys.FeedLock).
[RegisterSingleton]
public sealed class StoredAudienceCache(ILiveStore store)
{
    // The cached state for the guest's language, composed under the settings recorded in langs. Null when nothing is cached.
    public async Task<AudienceState?> GetAsync(string deckId, string? language)
    {
        if (await store.GetAsync<CachedLanguages>(LiveKeys.FeedLanguages(deckId)) is not { } held)
        {
            return null;
        }
        var effective = AudienceSlideGroups.Effective(held.Value.Settings, language);
        if (!held.Value.Languages.Contains(effective, StringComparer.Ordinal))
        {
            return null;
        }
        if (await store.GetAsync<AudienceState>(LiveKeys.Feed(deckId, effective)) is not { } state)
        {
            return null;
        }
        // The group never goes on the wire, so it is rebuilt here.
        return state.Value with { Group = AudienceSlideGroups.Name(deckId, effective) };
    }

    // Caches the states composed under the settings. When the settings moved since the last store, the other languages' states
    // were composed under the old ones and go first.
    public async Task StoreAsync(string deckId, TranslationSettings settings, IReadOnlyList<(string Language, AudienceState State)> states)
    {
        var held = await store.GetAsync<CachedLanguages>(LiveKeys.FeedLanguages(deckId));
        if (held is not null && !SameSettings(held.Value.Settings, settings))
        {
            await InvalidateAsync(deckId);
            held = null;
        }
        var known = held?.Value.Languages ?? [];
        var languages = known.Union(states.Select(s => s.Language), StringComparer.Ordinal).ToList();
        // Under a lease that may have lapsed: the write lands only on the version read. A refused write stores nothing, a miss
        // for the next join, and never a state without its language recorded.
        if (!await store.CompareAndSetAsync(LiveKeys.FeedLanguages(deckId), held?.Version ?? 0, new CachedLanguages(settings, languages), LiveKeys.AreaTtl))
        {
            return;
        }
        foreach (var (language, state) in states)
        {
            await store.SetAsync(LiveKeys.Feed(deckId, language), state, LiveKeys.AreaTtl);
        }
    }

    // Drops every cached language of the deck, the ones recorded in langs whoever composed them.
    public async Task InvalidateAsync(string deckId)
    {
        if (await store.GetAsync<CachedLanguages>(LiveKeys.FeedLanguages(deckId)) is not { } held)
        {
            return;
        }
        foreach (var language in held.Value.Languages)
        {
            await store.DeleteAsync(LiveKeys.Feed(deckId, language));
        }
        await store.DeleteAsync(LiveKeys.FeedLanguages(deckId));
    }

    private static bool SameSettings(TranslationSettings held, TranslationSettings read)
        => held.Enabled == read.Enabled && held.Primary == read.Primary && held.Languages.SequenceEqual(read.Languages, StringComparer.Ordinal);

    private sealed record CachedLanguages(TranslationSettings Settings, List<string> Languages);
}

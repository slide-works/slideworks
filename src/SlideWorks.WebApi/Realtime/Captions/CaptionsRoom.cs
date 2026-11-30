using System.Collections.Concurrent;
using Agoda.IoC.Core;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Realtime.Captions;

[RegisterSingleton(For = typeof(ICaptionsRoom))]
public sealed class CaptionsRoom : ICaptionsRoom, IDisposable
{
    private readonly ILiveStore _store;
    private readonly IPodSignals _signals;
    private readonly ILivePods _pods;
    private readonly IDisposable _subscription;

    // Short on purpose: ILiveStore versions are never reused across key recreation, so a tombstone that lapses cannot let a stale CAS through.
    private static readonly TimeSpan TOMBSTONE_TTL = TimeSpan.FromMinutes(1);

    // Pod-local plumbing: deck -> the connection speaking for it, for the rooms whose speaker is on this pod.
    private readonly ConcurrentDictionary<string, string> _spokenHere = new(StringComparer.Ordinal);

    public CaptionsRoom(ILiveStore store, IPodSignals signals, ILivePods pods)
    {
        _store = store;
        _signals = signals;
        _pods = pods;
        _subscription = signals.Subscribe<CaptionsRoomChanged>(OnChangedAsync);
    }

    public async Task<CaptionsRoomState> CurrentAsync(string deckId)
    {
        var stored = await _store.GetAsync<CaptionsRoomState>(LiveKeys.Captions(deckId));
        return stored is null ? CaptionsRoomState.Off with { Version = 0 } : stored.Value with { Version = stored.Version };
    }

    public IReadOnlyList<string> DecksSpokenBy(string connectionId)
        => [.. _spokenHere.Where(spoken => spoken.Value == connectionId).Select(spoken => spoken.Key)];

    public async Task<IReadOnlyList<string>> DecksAsync() => await _store.SetMembersAsync(LiveKeys.CAPTION_DECKS);

    public async Task<CaptionsRoomState> SetAsync(string deckId, CaptionsRoomState state)
    {
        var key = LiveKeys.Captions(deckId);
        CaptionsRoomState stored;
        if (state.State == CaptionsRunState.Off)
        {
            // Off is a short-lived tombstone, written against the version read like any other state, so a holder whose lease
            // lapsed cannot wipe a newer room. The listing goes once the tombstone is in.
            var tombstone = CaptionsRoomState.Off;
            stored = tombstone with { Version = await WriteAsync(deckId, key, tombstone, state.Version, TOMBSTONE_TTL) };
            await _store.SetRemoveAsync(LiveKeys.CAPTION_DECKS, deckId);
        }
        else
        {
            var write = state.SpeakerConnectionId is not null && state.SpeakerPodId is null ? state with { SpeakerPodId = _pods.Id } : state;
            await _store.SetAddAsync(LiveKeys.CAPTION_DECKS, deckId, LiveKeys.AreaTtl);
            stored = write with { Version = await WriteAsync(deckId, key, write, state.Version, LiveKeys.AreaTtl) };
        }
        Index(deckId, stored);
        await _signals.PublishAsync(new CaptionsRoomChanged(deckId));
        return stored;
    }

    // A state read by CurrentAsync carries its version and is written only if that is still the stored one; a refusal means the
    // holder's lock lease lapsed while it worked (C5). A state with no version is written as it is.
    private async Task<long> WriteAsync(string deckId, string key, CaptionsRoomState write, long? expected, TimeSpan ttl)
    {
        if (expected is not { } version)
        {
            return await _store.SetAsync(key, write, ttl);
        }
        var written = await _store.CompareAndSetVersionAsync(key, version, write, ttl);
        if (written == 0)
        {
            throw new LiveUnavailableException($"The captions room of {deckId} changed while its holder was working on it.", null);
        }
        return written;
    }

    public void Dispose() => _subscription.Dispose();

    // A change from any pod: forget a deck this pod indexed whose speaker has moved on or gone.
    private async Task OnChangedAsync(CaptionsRoomChanged changed)
    {
        if (_spokenHere.ContainsKey(changed.DeckId))
        {
            Index(changed.DeckId, await CurrentAsync(changed.DeckId));
        }
    }

    private void Index(string deckId, CaptionsRoomState state)
    {
        if (state.State != CaptionsRunState.Off && state.SpeakerConnectionId is { } connectionId && state.SpeakerPodId == _pods.Id)
        {
            _spokenHere[deckId] = connectionId;
        }
        else
        {
            _spokenHere.TryRemove(deckId, out _);
        }
    }
}

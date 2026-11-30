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
            await _store.DeleteAsync(key);
            await _store.SetRemoveAsync(LiveKeys.CAPTION_DECKS, deckId);
            stored = state with { Version = 0 };
        }
        else
        {
            var write = state.SpeakerConnectionId is not null && state.SpeakerPodId is null ? state with { SpeakerPodId = _pods.Id } : state;
            await _store.SetAddAsync(LiveKeys.CAPTION_DECKS, deckId, LiveKeys.AreaTtl);
            if (write.Version is { } expected)
            {
                if (!await _store.CompareAndSetAsync(key, expected, write, LiveKeys.AreaTtl))
                {
                    throw new InvalidOperationException($"The captions room of {deckId} changed while its holder was working on it.");
                }
                stored = write with { Version = expected + 1 };
            }
            else
            {
                stored = write with { Version = await _store.SetAsync(key, write, LiveKeys.AreaTtl) };
            }
        }
        Index(deckId, stored);
        await _signals.PublishAsync(new CaptionsRoomChanged(deckId));
        return stored;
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

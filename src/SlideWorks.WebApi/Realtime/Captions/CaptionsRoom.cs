using System.Collections.Concurrent;
using Agoda.IoC.Core;
using Microsoft.Extensions.Logging.Abstractions;

namespace SlideWorks.WebApi.Realtime.Captions;

[RegisterSingleton(For = typeof(ICaptionsRoom))]
public sealed class CaptionsRoom : ICaptionsRoom
{
    private readonly ConcurrentDictionary<string, CaptionsRoomState> _rooms = new(StringComparer.Ordinal);

    private readonly ILogger<CaptionsRoom> _log;
    private readonly Lock _subscribersGate = new();
    private Action<string, CaptionsRoomState>[] _subscribers = [];

    public CaptionsRoom(ILogger<CaptionsRoom>? log = null)
    {
        _log = log ?? NullLogger<CaptionsRoom>.Instance;
    }

    // Fires after every Set, on the thread that called it and while that caller holds CaptionsDeckGate, so a handler must not
    // block and must not take the gate. A handler that throws is logged and the others still run. Subscribing or
    // unsubscribing, also from a handler, takes effect from the next Set.
    public event Action<string, CaptionsRoomState>? Changed
    {
        add
        {
            if (value == null)
            {
                return;
            }
            lock (_subscribersGate)
            {
                _subscribers = [.. _subscribers, value];
            }
        }
        remove
        {
            if (value == null)
            {
                return;
            }
            lock (_subscribersGate)
            {
                var index = Array.IndexOf(_subscribers, value);
                if (index >= 0)
                {
                    _subscribers = [.. _subscribers[..index], .. _subscribers[(index + 1)..]];
                }
            }
        }
    }

    public CaptionsRoomState Current(string deckId) => _rooms.GetValueOrDefault(deckId, CaptionsRoomState.Off);

    public IReadOnlyList<string> DecksSpokenBy(string connectionId)
        => [.. _rooms.Where(r => r.Value.SpeakerConnectionId == connectionId).Select(r => r.Key)];

    public CaptionsRoomState Set(string deckId, CaptionsRoomState state)
    {
        if (state.State == CaptionsRunState.Off)
        {
            _rooms.TryRemove(deckId, out _);
        }
        else
        {
            _rooms[deckId] = state;
        }
        Action<string, CaptionsRoomState>[] subscribers;
        lock (_subscribersGate)
        {
            subscribers = _subscribers;
        }
        foreach (var subscriber in subscribers)
        {
            try
            {
                subscriber(deckId, state);
            }
            catch (Exception exception)
            {
                _log.LogError(exception, "A captions room change handler for {DeckId} threw", deckId);
            }
        }
        return state;
    }
}

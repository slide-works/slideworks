using System.Collections.Concurrent;
using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Realtime.Captions;

[RegisterSingleton(For = typeof(ICaptionsRoom))]
public sealed class CaptionsRoom : ICaptionsRoom
{
    private readonly ConcurrentDictionary<string, CaptionsRoomState> _rooms = new(StringComparer.Ordinal);

    public event Action<string, CaptionsRoomState>? Changed;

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
        Changed?.Invoke(deckId, state);
        return state;
    }
}

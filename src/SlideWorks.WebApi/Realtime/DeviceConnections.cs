using Agoda.IoC.Core;
using Microsoft.AspNetCore.SignalR;
using SlideWorks.WebApi.Features.DeviceSessions;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Realtime;

// The open deck-hub connections of each device session (K5). DeckHub adds a connection a device bearer opened and
// removes it when it closes; when a session ends, IDeviceSessions.EndAsync tells this observer and every connection of
// that session is aborted at once. The connections are per pod, so the end goes out as a DeviceSessionEnded pod signal and
// every pod (this one included) aborts the connections it holds. A failed abort of one socket is logged and the rest still run.
// When the signal cannot be published (live state unreachable) the connections of this pod are aborted first, since a session
// that ended must not keep its sockets, and then the LiveUnavailableException propagates (C5, D19): sockets on other pods
// may still be authenticated, so the caller must see 503 live_unavailable rather than success.
//
// Add, Remove and OnEndedAsync change the map under one lock, so a Remove that empties a session's set can't drop a
// connection an Add has just put in it, and an end takes every connection added before it.
//
// A session can end after the hub authenticated a connection and before AddAsync registers it; OnEndedAsync then finds
// nothing to abort. So AddAsync registers first and then re-reads the session by id, and aborts the connection when it is
// no longer live. EndAsync commits the end before it calls any observer, so either OnEndedAsync runs after the add and
// aborts the connection, or it ran before it and the re-read sees the committed end. The store is read in a scope of its
// own, as DeviceBearerHandler does, because this is a singleton.
[RegisterSingleton(Concrete = true)]
[RegisterSingleton(For = typeof(IDeviceSessionEndedObserver), Factory = typeof(Seam))]
public sealed partial class DeviceConnections : IDeviceSessionEndedObserver
{
    private readonly Lock _lock = new();

    private readonly IServiceScopeFactory _scopes;

    private readonly IPodSignals _signals;

    private readonly ILogger<DeviceConnections> _logger;

    public DeviceConnections(IServiceScopeFactory scopes, IPodSignals signals, ILogger<DeviceConnections> logger)
    {
        _scopes = scopes;
        _signals = signals;
        _logger = logger;
        // The subscription lasts as long as this singleton.
        _ = signals.Subscribe<DeviceSessionEnded>(signal => AbortAllAsync(Guid.Parse(signal.SessionId)));
    }

    private readonly Dictionary<Guid, Dictionary<string, HubCallerContext>> _bySession = [];

    public async Task AddAsync(Guid sessionId, HubCallerContext connection)
    {
        lock (_lock)
        {
            if (!_bySession.TryGetValue(sessionId, out var connections))
            {
                connections = [];
                _bySession[sessionId] = connections;
            }
            connections[connection.ConnectionId] = connection;
        }
        bool live;
        await using (var scope = _scopes.CreateAsyncScope())
        {
            live = await scope.ServiceProvider.GetRequiredService<IDeviceSessions>().IsLiveByIdAsync(sessionId);
        }
        if (!live)
        {
            Remove(sessionId, connection.ConnectionId);
            Abort(sessionId, connection);
        }
    }

    public void Remove(Guid sessionId, string connectionId)
    {
        lock (_lock)
        {
            if (_bySession.TryGetValue(sessionId, out var connections) && connections.Remove(connectionId) && connections.Count == 0)
            {
                _bySession.Remove(sessionId);
            }
        }
    }

    public async Task OnEndedAsync(Guid sessionId)
    {
        try
        {
            await _signals.PublishAsync(new DeviceSessionEnded(sessionId.ToString()));
        }
        catch (LiveUnavailableException e)
        {
            LogAbortFailed(e, sessionId);
            await AbortAllAsync(sessionId);
            throw;
        }
    }

    // This pod's connections of the session.
    private Task AbortAllAsync(Guid sessionId)
    {
        try
        {
            List<HubCallerContext> ended;
            lock (_lock)
            {
                if (!_bySession.Remove(sessionId, out var connections))
                {
                    return Task.CompletedTask;
                }
                ended = [.. connections.Values];
            }
            foreach (var connection in ended)
            {
                Abort(sessionId, connection);
            }
        }
        catch (Exception e)
        {
            LogAbortFailed(e, sessionId);
        }
        return Task.CompletedTask;
    }

    private void Abort(Guid sessionId, HubCallerContext connection)
    {
        try
        {
            connection.Abort();
        }
        catch (Exception e)
        {
            LogAbortFailed(e, sessionId);
        }
    }

    [LoggerMessage(Level = LogLevel.Warning, Message = "Dropping the hub connections of device session {SessionId} failed")]
    private partial void LogAbortFailed(Exception exception, Guid sessionId);

    public sealed class Seam : IComponentFactory<IDeviceSessionEndedObserver>
    {
        public IDeviceSessionEndedObserver Build(IComponentResolver c) => c.Resolve<DeviceConnections>();
    }
}

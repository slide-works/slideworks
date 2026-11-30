using Microsoft.AspNetCore.SignalR;
using SlideWorks.WebApi.Infrastructure.Setup;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Tests.Presenting;

// DeckHub's lifetime manager (the in-process or the Redis one underneath) whose group adds, and whose sends of the presentation
// state to a group, can be made to fail. Armed per test; off by default. Register with Register, resolve the singleton to arm it.
public sealed class FaultyGroups(HubLifetimeManager<DeckHub> inner) : HubLifetimeManager<DeckHub>, IDisposable
{
    private volatile bool _failAdds;
    private volatile bool _failStateSends;
    private Action? _whenAddFails;
    private (string ConnectionId, TaskCompletionSource Entered, TaskCompletionSource Released)? _held;

    public static void Register(IServiceCollection services)
        => services.AddSingleton<HubLifetimeManager<DeckHub>>(sp => new FaultyGroups(ActivatorUtilities.CreateInstance<ScaleOutHubLifetimeManager<DeckHub>>(sp)));

    // Every group add fails; whenFailing runs first, on the adding call's thread (what else goes wrong at that moment).
    public void FailGroupAdds(bool on = true, Action? whenFailing = null)
    {
        _whenAddFails = whenFailing;
        _failAdds = on;
    }

    // Group adds for this connection never answer until Release, like the Redis backplane's wait for an ack from a pod that
    // no longer owns the connection, and (like it) the wait ignores the cancellation token. Returns the task that completes
    // when the first such add has been called.
    public Task HoldAddsFor(string connectionId)
    {
        var entered = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        _held = (connectionId, entered, new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously));
        return entered.Task;
    }

    public void ReleaseHeldAdds() => _held?.Released.TrySetResult();

    public void FailStateSends(bool on = true) => _failStateSends = on;

    public override async Task AddToGroupAsync(string connectionId, string groupName, CancellationToken cancellationToken = default)
    {
        if (_held is { } held && held.ConnectionId == connectionId)
        {
            held.Entered.TrySetResult();
            await held.Released.Task;
            return;
        }
        await AddAsync(connectionId, groupName, cancellationToken);
    }

    private Task AddAsync(string connectionId, string groupName, CancellationToken cancellationToken)
    {
        if (!_failAdds)
        {
            return inner.AddToGroupAsync(connectionId, groupName, cancellationToken);
        }
        _whenAddFails?.Invoke();
        throw new InvalidOperationException("The group add failed (test).");
    }

    public override Task SendGroupAsync(string groupName, string methodName, object?[] args, CancellationToken cancellationToken = default)
        => _failStateSends && methodName == DeckHub.PRESENTATION_STATE_METHOD
            ? throw new InvalidOperationException("The group send failed (test).")
            : inner.SendGroupAsync(groupName, methodName, args, cancellationToken);

    public override Task OnConnectedAsync(HubConnectionContext connection) => inner.OnConnectedAsync(connection);

    public override Task OnDisconnectedAsync(HubConnectionContext connection) => inner.OnDisconnectedAsync(connection);

    public override Task SendAllAsync(string methodName, object?[] args, CancellationToken cancellationToken = default)
        => inner.SendAllAsync(methodName, args, cancellationToken);

    public override Task SendAllExceptAsync(string methodName, object?[] args, IReadOnlyList<string> excludedConnectionIds, CancellationToken cancellationToken = default)
        => inner.SendAllExceptAsync(methodName, args, excludedConnectionIds, cancellationToken);

    public override Task SendConnectionAsync(string connectionId, string methodName, object?[] args, CancellationToken cancellationToken = default)
        => inner.SendConnectionAsync(connectionId, methodName, args, cancellationToken);

    public override Task SendConnectionsAsync(IReadOnlyList<string> connectionIds, string methodName, object?[] args, CancellationToken cancellationToken = default)
        => inner.SendConnectionsAsync(connectionIds, methodName, args, cancellationToken);

    public override Task SendGroupsAsync(IReadOnlyList<string> groupNames, string methodName, object?[] args, CancellationToken cancellationToken = default)
        => inner.SendGroupsAsync(groupNames, methodName, args, cancellationToken);

    public override Task SendGroupExceptAsync(string groupName, string methodName, object?[] args, IReadOnlyList<string> excludedConnectionIds, CancellationToken cancellationToken = default)
        => inner.SendGroupExceptAsync(groupName, methodName, args, excludedConnectionIds, cancellationToken);

    public override Task SendUserAsync(string userId, string methodName, object?[] args, CancellationToken cancellationToken = default)
        => inner.SendUserAsync(userId, methodName, args, cancellationToken);

    public override Task SendUsersAsync(IReadOnlyList<string> userIds, string methodName, object?[] args, CancellationToken cancellationToken = default)
        => inner.SendUsersAsync(userIds, methodName, args, cancellationToken);

    public override Task RemoveFromGroupAsync(string connectionId, string groupName, CancellationToken cancellationToken = default)
        => inner.RemoveFromGroupAsync(connectionId, groupName, cancellationToken);

    public void Dispose() => (inner as IDisposable)?.Dispose();
}

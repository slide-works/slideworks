using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.TeamDirectory.Groups;
using SlideWorks.WebApi.Features.TeamDirectory.Runs;
using SlideWorks.WebApi.Features.TeamDirectory.Users;

namespace SlideWorks.WebApi.Features.TeamDirectory.Listener;

// The SCIM endpoints the directory sync calls (C2). They have no authentication: what protects them is that they are a
// second, empty Kestrel host, bound to loopback only, that shares nothing with the app's pipeline, plus the guards in
// ListenerPipeline. It runs only when SLIDEWORKS_DIRECTORY_PORT is set.
//
// It starts in StartedAsync, after the app's own server, so a port that is taken (by another program or by the app
// itself) stops the server with an error naming the setting, and it is up before ApplicationStarted.
[RegisterSingleton(For = typeof(IHostedService))]
public sealed class DirectoryListener(DirectorySettings settings, ILoggerFactory loggers, ILogger<DirectoryListener> logger, IServiceScopeFactory scopes)
    : IHostedLifecycleService, IAsyncDisposable
{
    public const string BASE_PATH = "/scim/v2";

    private WebApplication? _listener;

    public Task StartingAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    public Task StartAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    public async Task StartedAsync(CancellationToken cancellationToken)
    {
        if (settings.Port is not { } port)
        {
            return;
        }
        // Built outside this execution context: whatever watches the app's own host being built (a diagnostic listener
        // held in an AsyncLocal) would otherwise take this one for it and add the app's services to it.
        Task starting;
        using (ExecutionContext.SuppressFlow())
        {
            starting = Task.Run(() => ListenAsync(port, cancellationToken), cancellationToken);
        }
        await starting;
        logger.LogInformation("The team directory answers on loopback port {Port}", port);
    }

    public Task StoppingAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    // Waits for the requests in flight, so none of them outlives the app's services.
    public async Task StopAsync(CancellationToken cancellationToken)
    {
        if (_listener is { } listener)
        {
            await listener.StopAsync(cancellationToken);
        }
    }

    public Task StoppedAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    public async ValueTask DisposeAsync()
    {
        if (_listener is { } listener)
        {
            _listener = null;
            await listener.DisposeAsync();
        }
    }

    private async Task ListenAsync(int port, CancellationToken cancellationToken)
    {
        var builder = WebApplication.CreateEmptyBuilder(new WebApplicationOptions());
        builder.WebHost.UseKestrelCore().ConfigureKestrel(kestrel =>
        {
            // 127.0.0.1 and [::1], and nothing else.
            kestrel.ListenLocalhost(port);
            kestrel.Limits.MaxRequestBodySize = ListenerPipeline.MAX_BODY_BYTES;
            kestrel.AddServerHeader = false;
        });
        builder.Services.AddRoutingCore();
        builder.Services.AddSingleton(loggers);
        builder.Services.AddSingleton<IHostLifetime, ListenerLifetime>();

        _listener = builder.Build();
        ListenerPipeline.Use(_listener, scopes, logger);
        var scim = _listener.MapGroup(BASE_PATH);
        GroupEndpoints.Map(scim);
        UserEndpoints.Map(scim);
        RunEndpoints.Map(scim);
        try
        {
            await _listener.StartAsync(cancellationToken);
        }
        catch (IOException e)
        {
            throw new InvalidOperationException($"{DirectorySettings.PORT} is {port}, and that port can't be bound. Is something else listening on it?", e);
        }
    }
}

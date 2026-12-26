using System.Collections.Concurrent;
using System.Diagnostics;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;

namespace SlideWorks.LoadTest;

// The screens that show the presenter's view (--screens, --slow-screen): each is an owner connection that calls
// WatchAudience, as the presenter window and the big screen do, and so receives every pollControl. The slow one reaches the
// app through SlowLink. They only listen: the Presenter drives the deck. With neither option there are none.
public sealed class PresenterScreens(LoadOptions options) : IAsyncDisposable
{
    // How long the run waits at its end for a screen to receive what the others have.
    private static readonly TimeSpan CATCH_UP = TimeSpan.FromSeconds(30);

    private readonly List<(string Name, ConcurrentQueue<ScreenResult.Message> Messages, HubConnection Hub)> _screens = [];
    private readonly List<(long From, long To)> _answering = [];
    private SlowLink? _link;

    public async Task StartAsync(CancellationToken ct)
    {
        for (var i = 1; i <= options.Screens; i++)
        {
            await ConnectAsync($"screen {i}", options.Url, ct);
        }
        if (options.SlowScreenKbit is { } kbit)
        {
            _link = new SlowLink(options.Url, kbit);
            await ConnectAsync("slow screen", _link.Url, ct);
        }
    }

    // An answer window, in Stopwatch ticks, for the rates.
    public void Answering(long from, long to) => _answering.Add((from, to));

    public async Task<IReadOnlyList<ScreenResult>> FinishAsync(CancellationToken ct)
    {
        var started = Stopwatch.GetTimestamp();
        while (_screens.Count > 1 && Stopwatch.GetElapsedTime(started) < CATCH_UP
            && _screens.Select(s => s.Messages.Count).Distinct().Count() > 1)
        {
            await Task.Delay(TimeSpan.FromMilliseconds(200), TimeProvider.System, ct);
        }
        return ScreenResult.From([.. _screens.Select(s => (s.Name, (IReadOnlyList<ScreenResult.Message>)[.. s.Messages]))], _answering, Stopwatch.Frequency);
    }

    public async ValueTask DisposeAsync()
    {
        foreach (var screen in _screens)
        {
            await screen.Hub.DisposeAsync();
        }
        if (_link is not null)
        {
            await _link.DisposeAsync();
        }
    }

    private async Task ConnectAsync(string name, Uri url, CancellationToken ct)
    {
        var hub = Presenter.Hub(url, options.OwnerCookie!);
        var messages = new ConcurrentQueue<ScreenResult.Message>();
        hub.On<JsonElement>("audienceEvent", e =>
        {
            if (e.TryGetProperty("type", out var type) && type.GetString() == "pollControl")
            {
                messages.Enqueue(new ScreenResult.Message(e.GetProperty("control").GetProperty("seq").GetInt64(), Encoding.UTF8.GetByteCount(e.GetRawText()), Stopwatch.GetTimestamp()));
            }
        });
        _screens.Add((name, messages, hub));
        await hub.StartAsync(ct);
        await hub.InvokeAsync("WatchAudience", options.Deck, ct);
    }
}

using System.Diagnostics;

namespace SlideWorks.LoadTest;

// Whether the tool itself is keeping up: its process's CPU time, and how late a 100 ms timer on its thread pool fires,
// which is also how late a phone's message can be handled. A slow read while either is high says little about the app.
public sealed class ToolLoad : IAsyncDisposable
{
    private static readonly TimeSpan TICK = TimeSpan.FromMilliseconds(100);

    private readonly Lock _gate = new();
    private readonly CancellationTokenSource _stop = new();
    private readonly Task _ticking;
    private long _since = Stopwatch.GetTimestamp();
    private double _worstMs;
    private TimeSpan _cpu = CpuTime();

    public ToolLoad() => _ticking = Task.Run(TickAsync, CancellationToken.None);

    // Starts a span: what Read gives is counted from here.
    public void Start()
    {
        lock (_gate)
        {
            _worstMs = 0;
            _cpu = CpuTime();
        }
    }

    // The CPU time since Start, and the longest a tick was late, the one still waited for included.
    public (double CpuMs, double LateMs) Read()
    {
        lock (_gate)
        {
            return ((CpuTime() - _cpu).TotalMilliseconds, Math.Max(_worstMs, Late()));
        }
    }

    public async ValueTask DisposeAsync()
    {
        await _stop.CancelAsync();
        await _ticking;
        _stop.Dispose();
    }

    private static TimeSpan CpuTime()
    {
        using var process = Process.GetCurrentProcess();
        return process.TotalProcessorTime;
    }

    private double Late() => Math.Max(0, (Stopwatch.GetElapsedTime(_since) - TICK).TotalMilliseconds);

    private async Task TickAsync()
    {
        try
        {
            while (true)
            {
                await Task.Delay(TICK, TimeProvider.System, _stop.Token);
                lock (_gate)
                {
                    _worstMs = Math.Max(_worstMs, Late());
                    _since = Stopwatch.GetTimestamp();
                }
            }
        }
        catch (OperationCanceledException) when (_stop.IsCancellationRequested)
        {
            // The run is over.
        }
    }
}

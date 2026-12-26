using System.Diagnostics;
using System.Globalization;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace SlideWorks.LoadHost;

// What the app under load cost, for the load tool's --host-stats: ten times a second, one line of the process's working set,
// CPU time and allocated bytes, and the database commands EF has run with the time they took (to the first row, then reading
// the rows, which includes turning them into objects). It listens to EF's diagnostic events and changes nothing in the app.
// The counts cover the whole process, the load host's own seed included; the tool takes differences. Off unless
// LOADHOST_STATS names the file. Allocated bytes are read precisely: the runtime's quick estimate lags by as much as one
// action allocates, so an action could read as 0.
public sealed class LoadStats : IObserver<DiagnosticListener>, IObserver<KeyValuePair<string, object?>>
{
    private static LoadStats? _running;

    private readonly StreamWriter _file;
    private readonly Lock _gate = new();
    private long _commands;
    private double _commandMs;
    private double _readingMs;

    private LoadStats(string path) => _file = new StreamWriter(new FileStream(path, FileMode.Create, FileAccess.Write, FileShare.Read)) { AutoFlush = true };

    // Once per process; it runs until the process ends.
    public static void StartFromEnvironment()
    {
        if (_running is not null || Environment.GetEnvironmentVariable("LOADHOST_STATS") is not { Length: > 0 } path)
        {
            return;
        }
        _running = new LoadStats(path);
        DiagnosticListener.AllListeners.Subscribe(_running);
        _ = _running.WriteAsync();
    }

    public void OnNext(DiagnosticListener value)
    {
        if (value.Name == "Microsoft.EntityFrameworkCore")
        {
            value.Subscribe(this);
        }
    }

    public void OnNext(KeyValuePair<string, object?> value)
    {
        lock (_gate)
        {
            switch (value.Value)
            {
                case CommandExecutedEventData command:
                    _commands++;
                    _commandMs += command.Duration.TotalMilliseconds;
                    break;
                case DataReaderDisposingEventData reader:
                    _readingMs += reader.Duration.TotalMilliseconds;
                    break;
            }
        }
    }

    public void OnCompleted()
    {
        // Nothing to end: the process is going.
    }

    public void OnError(Exception error) => throw error;

    private async Task WriteAsync()
    {
        using var process = Process.GetCurrentProcess();
        using var tick = new PeriodicTimer(TimeSpan.FromMilliseconds(100));
        while (await tick.WaitForNextTickAsync())
        {
            process.Refresh();
            // Outside the lock: the precise count is slow, and every database event waits for the lock.
            var allocated = GC.GetTotalAllocatedBytes(precise: true);
            string line;
            lock (_gate)
            {
                line = string.Create(CultureInfo.InvariantCulture,
                    $"{TimeProvider.System.GetUtcNow().ToUnixTimeMilliseconds()} {process.WorkingSet64} {process.TotalProcessorTime.TotalMilliseconds:F0} {allocated} {_commands} {_commandMs:F1} {_readingMs:F1};");
            }
            await _file.WriteLineAsync(line);
        }
    }
}

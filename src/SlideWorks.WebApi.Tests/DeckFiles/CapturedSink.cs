using System.Collections.Concurrent;
using Serilog;
using Serilog.Configuration;
using Serilog.Core;
using Serilog.Events;

namespace SlideWorks.WebApi.Tests.DeckFiles;

// A Serilog sink a test host names in its configuration (Serilog:WriteTo), as an operator names one, so the test reads
// every event the app's own logger writes: its message and all its properties in one line.
public static class CapturedSink
{
    private static readonly ConcurrentDictionary<string, LogLines> SINKS = new();

    public static LoggerConfiguration Captured(this LoggerSinkConfiguration sinks, string key) => sinks.Sink(Of(key));

    // The configuration that adds the sink named key to a host.
    public static IReadOnlyDictionary<string, string?> Config(string key) => new Dictionary<string, string?>
    {
        ["Serilog:Using:0"] = typeof(CapturedSink).Assembly.GetName().Name,
        ["Serilog:WriteTo:captured:Name"] = nameof(Captured),
        ["Serilog:WriteTo:captured:Args:key"] = key,
    };

    public static IReadOnlyCollection<string> Lines(string key) => Of(key).Written;

    private static LogLines Of(string key) => SINKS.GetOrAdd(key, _ => new LogLines());

    private sealed class LogLines : ILogEventSink
    {
        private readonly ConcurrentQueue<string> _lines = new();

        public IReadOnlyCollection<string> Written => _lines;

        public void Emit(LogEvent logEvent)
            => _lines.Enqueue($"{logEvent.RenderMessage()} {string.Join(' ', logEvent.Properties.Select(p => $"{p.Key}={p.Value}"))} {logEvent.Exception}");
    }
}

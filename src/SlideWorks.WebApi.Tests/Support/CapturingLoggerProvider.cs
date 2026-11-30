using System.Collections.Concurrent;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace SlideWorks.WebApi.Tests.Support;

// Records the log lines of the classes it replaces the logger of, as "Category: message". Call Replace<T> from ConfigureTestServices, then read Lines.
public sealed class CapturingLoggerProvider : ILoggerProvider
{
    private readonly ConcurrentQueue<string> _lines = new();

    private readonly Lock _gate = new();
    private readonly List<(Func<string, bool> Match, TaskCompletionSource Seen)> _waiters = [];

    public IReadOnlyList<string> Lines => [.. _lines];

    // Completes when a line matching the predicate has been logged, now or later; the test side's signal that a background step ended.
    public Task WhenLogged(Func<string, bool> match)
    {
        var seen = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        lock (_gate)
        {
            if (_lines.Any(match))
            {
                seen.SetResult();
            }
            else
            {
                _waiters.Add((match, seen));
            }
        }
        return seen.Task;
    }

    private void Add(string line)
    {
        lock (_gate)
        {
            _lines.Enqueue(line);
            _waiters.RemoveAll(w => w.Match(line) && w.Seen.TrySetResult());
        }
    }

    // Serilog owns the logger factory and ignores ILoggerProvider registrations, so a test captures a class's log by
    // replacing its ILogger<T> in ConfigureTestServices.
    public static CapturingLoggerProvider Replace<T>(IServiceCollection services)
    {
        var provider = new CapturingLoggerProvider();
        services.AddSingleton<ILogger<T>>(new Typed<T>(provider.CreateLogger(typeof(T).FullName!)));
        return provider;
    }

    public ILogger CreateLogger(string categoryName) => new Capture(categoryName, Add);

    public void Dispose()
    {
    }

    private sealed class Capture(string category, Action<string> add) : ILogger
    {
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
            => add(exception is null ? $"{category}: {formatter(state, exception)}" : $"{category}: {formatter(state, exception)}\n{exception}");
    }

    private sealed class Typed<T>(ILogger inner) : ILogger<T>
    {
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => inner.BeginScope(state);

        public bool IsEnabled(LogLevel logLevel) => inner.IsEnabled(logLevel);

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
            => inner.Log(logLevel, eventId, state, exception, formatter);
    }
}

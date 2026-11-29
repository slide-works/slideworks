using Microsoft.Extensions.Logging;

namespace SlideWorks.WebApi.Tests.Support;

// An ILogger<T> that keeps every message, formatted and with its exception, so a test can read the log or wait for a line.
public sealed class CollectedLogger<T> : ILogger<T>
{
    public CollectedItems<string> Messages { get; } = new();

    public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

    public bool IsEnabled(LogLevel logLevel) => true;

    public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
        => Messages.Add(exception is null ? formatter(state, exception) : $"{formatter(state, exception)}\n{exception}");
}

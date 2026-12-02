using System.Diagnostics.Metrics;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.Core.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine.Metrics;

namespace SlideWorks.WebApi.Tests.TranslationEngine.Metrics;

// The real ITranslationMetrics (SW-943 K6): the instruments are read with a MeterListener on the instance's own meter, the
// Seq event through a capturing logger, and the last hour on a FakeTimeProvider.
[TestFixture]
public class TranslationMetricsTests
{
    private readonly FakeTimeProvider _clock = new(DateTimeOffset.FromUnixTimeSeconds(TimeProvider.System.GetUtcNow().ToUnixTimeSeconds()));
    private TranslationInstruments _instruments = null!;
    private CapturingLogger _logger = null!;
    private TranslationMetrics _metrics = null!;

    [SetUp]
    public void SetUp()
    {
        _instruments = new TranslationInstruments();
        _logger = new CapturingLogger();
        _metrics = new TranslationMetrics(_instruments, _clock, _logger);
    }

    [TearDown]
    public void TearDown() => _instruments.Dispose();

    [Test]
    public void Record_WhenCalled_ShouldIncrementRequestsWithTags()
    {
        var measurements = Listen<long>("slideworks.translation.requests", () =>
            _metrics.Record(Call("hy-mt2", "th", "en", TranslationOutcome.TimedOut, TranslationSource.Try)));

        var measurement = measurements.ShouldHaveSingleItem();
        measurement.Value.ShouldBe(1);
        measurement.Tags.ShouldBe(new Dictionary<string, object?>
        {
            ["model"] = "hy-mt2",
            ["pair"] = "en-th",
            ["outcome"] = "timedOut",
            ["source"] = "try",
        }, ignoreOrder: true);
    }

    [Test]
    public void Record_WhenCalled_ShouldRecordDurationSecondsWithSource()
    {
        var measurements = Listen<double>("slideworks.translation.duration", () =>
            _metrics.Record(Call(null, "en", "th", TranslationOutcome.NotConfigured, TranslationSource.Live, latencyMs: 1500)));

        var measurement = measurements.ShouldHaveSingleItem();
        measurement.Value.ShouldBe(1.5);
        measurement.Tags["source"].ShouldBe("live");
        measurement.Tags["model"].ShouldBe("none");
        measurement.Tags["outcome"].ShouldBe("notConfigured");
    }

    [Test]
    public void Record_WhenCalled_ShouldCountTokensByModel()
    {
        var tokensIn = Listen<long>("slideworks.translation.tokens.in", () =>
            _metrics.Record(Call("gemma", "en", "th", TranslationOutcome.Translated, TranslationSource.Live, tokensIn: 12, tokensOut: 7)));
        var tokensOut = Listen<long>("slideworks.translation.tokens.out", () =>
            _metrics.Record(Call("gemma", "en", "th", TranslationOutcome.Translated, TranslationSource.Live, tokensIn: 12, tokensOut: 7)));

        tokensIn.ShouldHaveSingleItem().Value.ShouldBe(12);
        tokensOut.ShouldHaveSingleItem().Value.ShouldBe(7);
        tokensOut[0].Tags.ShouldBe(new Dictionary<string, object?> { ["model"] = "gemma" });
    }

    [Test]
    public void Record_WhenCalled_ShouldLogSeqEventWithoutText()
    {
        _metrics.Record(Call("hy-mt2", "th", "en", TranslationOutcome.Translated, TranslationSource.Live, latencyMs: 420, tokensIn: 30, tokensOut: 25));

        var entry = _logger.Entries.ShouldHaveSingleItem();
        entry.Level.ShouldBe(LogLevel.Information);
        entry.Template.ShouldBe("Translation {ModelId} {Pair} {Outcome} {Source} {LatencyMs} {TokensIn} {TokensOut}");
        entry.Message.ShouldBe("Translation hy-mt2 en-th translated live 420 30 25");
    }

    [Test]
    public void Record_WhenInstrumentsThrow_ShouldWarnWithoutThrowing()
    {
        var record = Call("hy-mt2", "th", "en", TranslationOutcome.Translated, TranslationSource.Live);
        var failing = new TranslationMetrics(_instruments, new ThrowingTimeProvider(), _logger);

        Should.NotThrow(() => failing.Record(record));

        var entry = _logger.Entries.ShouldHaveSingleItem();
        entry.Level.ShouldBe(LogLevel.Warning);
        entry.Message.ShouldBe("Translation metrics could not record a call");
        entry.Exception.ShouldBeOfType<InvalidOperationException>();
    }

    [Test]
    public void LastHour_WhenCallsOlderThanHour_ShouldExcludeThem()
    {
        _metrics.Record(Call("hy-mt2", "th", "en", TranslationOutcome.Translated, TranslationSource.Live, latencyMs: 100));
        _clock.Advance(TimeSpan.FromMinutes(30));
        _metrics.Record(Call("hy-mt2", "th", "en", TranslationOutcome.Translated, TranslationSource.Live, latencyMs: 300));
        _clock.Advance(TimeSpan.FromMinutes(31));

        var window = _metrics.LastHour("hy-mt2");

        window.ShouldBe(new ModelWindow(1, 300, 300));
    }

    [Test]
    public void LastHour_WhenTryCalls_ShouldExcludeThem()
    {
        _metrics.Record(Call("hy-mt2", "th", "en", TranslationOutcome.Translated, TranslationSource.Try, latencyMs: 100));

        _metrics.LastHour("hy-mt2").ShouldBe(new ModelWindow(0, null, null));
    }

    [Test]
    public void LastHour_WhenNoCalls_ShouldReturnNullPercentiles()
    {
        _metrics.LastHour("hy-mt2").ShouldBe(new ModelWindow(0, null, null));
    }

    [Test]
    public void LastHour_WhenOnlyFailedCalls_ShouldCountThemWithNullPercentiles()
    {
        _metrics.Record(Call("hy-mt2", "th", "en", TranslationOutcome.TimedOut, TranslationSource.Live, latencyMs: 5000));

        _metrics.LastHour("hy-mt2").ShouldBe(new ModelWindow(1, null, null));
    }

    [Test]
    public void LastHour_WhenTwentyCalls_ShouldReturnP50AndP95()
    {
        for (var i = 1; i <= 20; i++)
        {
            _metrics.Record(Call("hy-mt2", "th", "en", TranslationOutcome.Translated, TranslationSource.Live, latencyMs: i * 10));
        }
        _metrics.Record(Call("gemma", "th", "en", TranslationOutcome.Translated, TranslationSource.Live, latencyMs: 9999));

        _metrics.LastHour("hy-mt2").ShouldBe(new ModelWindow(20, 100, 190));
    }

    private static TranslationCallRecord Call(
        string? model, string from, string to, TranslationOutcome outcome, TranslationSource source, int latencyMs = 100, int tokensIn = 0, int tokensOut = 0)
        => new(model, from, to, outcome, source, latencyMs, tokensIn, tokensOut);

    private List<Reading<T>> Listen<T>(string instrumentName, Action act) where T : struct
    {
        var measurements = new List<Reading<T>>();
        using var listener = new MeterListener();
        listener.InstrumentPublished = (instrument, l) =>
        {
            if (ReferenceEquals(instrument.Meter, _instruments.Meter) && instrument.Name == instrumentName)
            {
                l.EnableMeasurementEvents(instrument);
            }
        };
        listener.SetMeasurementEventCallback<T>((_, value, tags, _) =>
            measurements.Add(new Reading<T>(value, tags.ToArray().ToDictionary(tag => tag.Key, tag => tag.Value))));
        listener.Start();
        act();
        return measurements;
    }

    private sealed record Reading<T>(T Value, Dictionary<string, object?> Tags);

    private sealed class ThrowingTimeProvider : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => throw new InvalidOperationException("clock");
    }

    private sealed record Entry(LogLevel Level, string Template, string Message, Exception? Exception);

    private sealed class CapturingLogger : ILogger<TranslationMetrics>
    {
        private readonly List<Entry> _entries = [];

        public IReadOnlyList<Entry> Entries => _entries;

        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
        {
            var template = state is IReadOnlyList<KeyValuePair<string, object?>> values
                ? values.First(pair => pair.Key == "{OriginalFormat}").Value?.ToString() ?? ""
                : "";
            _entries.Add(new Entry(logLevel, template, formatter(state, exception), exception));
        }
    }
}

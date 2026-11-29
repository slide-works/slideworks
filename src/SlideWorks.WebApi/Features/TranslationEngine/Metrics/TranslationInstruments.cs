using System.Diagnostics;
using System.Diagnostics.Metrics;
using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Features.TranslationEngine.Metrics;

// The translation instruments (SW-943 K6) on the Meter "SlideWorks.Translation": the request counter, the duration
// histogram (seconds) and the token counters. Tags are ids, the pair, the outcome and the source, never the text (D18).
[RegisterSingleton(Concrete = true)]
public sealed class TranslationInstruments : IDisposable
{
    public const string METER_NAME = "SlideWorks.Translation";

    private readonly Meter _meter = new(METER_NAME);
    private readonly Counter<long> _requests;
    private readonly Histogram<double> _duration;
    private readonly Counter<long> _tokensIn;
    private readonly Counter<long> _tokensOut;

    public TranslationInstruments()
    {
        _requests = _meter.CreateCounter<long>("slideworks.translation.requests");
        _duration = _meter.CreateHistogram<double>("slideworks.translation.duration", unit: "s");
        _tokensIn = _meter.CreateCounter<long>("slideworks.translation.tokens.in");
        _tokensOut = _meter.CreateCounter<long>("slideworks.translation.tokens.out");
    }

    // The meter, so a test's MeterListener can listen to this instance only.
    public Meter Meter => _meter;

    public void Add(string model, string pair, string outcome, string source, double durationSeconds, int tokensIn, int tokensOut)
    {
        var tags = new TagList { { "model", model }, { "pair", pair }, { "outcome", outcome }, { "source", source } };
        _requests.Add(1, tags);
        _duration.Record(durationSeconds, tags);
        var modelTag = new KeyValuePair<string, object?>("model", model);
        _tokensIn.Add(tokensIn, modelTag);
        _tokensOut.Add(tokensOut, modelTag);
    }

    public void Dispose() => _meter.Dispose();
}

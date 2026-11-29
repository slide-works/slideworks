using OpenTelemetry.Exporter;
using OpenTelemetry.Metrics;
using SlideWorks.WebApi.Features.TranslationEngine.Metrics;

namespace SlideWorks.WebApi.Infrastructure.Setup;

// Metrics export (SW-943 D15): the translation Meter is always registered, and the OTLP exporter (http/protobuf, every
// 30 s) only when SLIDEWORKS_OTLP_ENDPOINT is set. Its value is the full metrics URL, used as is. Metrics only: no traces,
// no logs. The setting is read when the meter provider is built, not here, so tests' configuration overrides apply.
public static class TelemetrySetup
{
    public const string ENDPOINT_SETTING = "SLIDEWORKS_OTLP_ENDPOINT";
    private const int EXPORT_INTERVAL_MS = 30_000;

    public static IServiceCollection AddSlideWorksTelemetry(this IServiceCollection services)
    {
        services.AddOpenTelemetry()
            .WithMetrics(metrics => metrics.AddMeter(TranslationInstruments.METER_NAME));
        services.ConfigureOpenTelemetryMeterProvider((provider, metrics) =>
        {
            var endpoint = provider.GetRequiredService<IConfiguration>()[ENDPOINT_SETTING];
            if (string.IsNullOrWhiteSpace(endpoint))
            {
                return;
            }
            // AddOtlpExporter registers services, which this deferred callback may not do, so the reader is built by hand.
            var options = new OtlpExporterOptions { Endpoint = new Uri(endpoint), Protocol = OtlpExportProtocol.HttpProtobuf };
            metrics.AddReader(new PeriodicExportingMetricReader(new OtlpMetricExporter(options), EXPORT_INTERVAL_MS));
        });
        return services;
    }
}

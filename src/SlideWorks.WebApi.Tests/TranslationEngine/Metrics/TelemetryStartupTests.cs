using System.Net;

namespace SlideWorks.WebApi.Tests.TranslationEngine.Metrics;

// The server starts with and without SLIDEWORKS_OTLP_ENDPOINT (SW-943 D15). With it set, the meter provider is built with
// the OTLP exporter on the unreachable URL, which must not stop startup.
[TestFixture]
public class TelemetryStartupWithEndpointTests : ApiTestFixture
{
    protected override Dictionary<string, string?> ExtraConfig => new() { ["SLIDEWORKS_OTLP_ENDPOINT"] = "http://127.0.0.1:1/opentelemetry/v1/metrics" };

    [Test]
    public async Task Startup_WhenOtlpEndpointSet_ShouldStart()
    {
        using var health = await Client.GetAsync("/health");

        health.StatusCode.ShouldBe(HttpStatusCode.OK);
    }
}

[TestFixture]
public class TelemetryStartupWithoutEndpointTests : ApiTestFixture
{
    [Test]
    public async Task Startup_WhenOtlpEndpointUnset_ShouldStart()
    {
        using var health = await Client.GetAsync("/health");

        health.StatusCode.ShouldBe(HttpStatusCode.OK);
    }
}

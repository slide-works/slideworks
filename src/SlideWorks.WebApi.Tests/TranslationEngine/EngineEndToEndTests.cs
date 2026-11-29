using System.Diagnostics.Metrics;
using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.Core.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine.Metrics;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.TranslationEngine;

// The engine's seams meeting in one app (SW-943): the admin API, the stored settings, the real translator, the real model
// caller over the translation-models client, the metrics and the admin view's last hour. Only the llama-servers are
// stood in, by a FakeLlamaServer. The fixture shares one database, so a test that changes the default puts it back.
[TestFixture]
public class EngineEndToEndTests : ApiTestFixture
{
    private const string BASE = "/api/admin/translations";

    private readonly FakeLlamaServer _llama = new();

    protected override TestUser SignedInAs => TestUser.Ada;

    protected override Dictionary<string, string?> ExtraConfig => new(TranslationTestModels.Config());

    protected override Dictionary<string, HttpMessageHandler> NamedHandlers => new()
    {
        [TranslationHttp.CLIENT_NAME] = _llama,
    };

    [SetUp]
    public void ResetLlama() => _llama.Reset();

    [OneTimeTearDown]
    public void DisposeLlama() => _llama.Dispose();

    [Test]
    public async Task AdminChangesDefault_WhenTranslating_ShouldUseItOnNextCall()
    {
        var before = await TranslateAsync();
        before.ModelId.ShouldBe(TranslationTestModels.HY);

        try
        {
            (await Client.PutAsJsonAsync($"{BASE}/default", new { modelId = TranslationTestModels.GEMMA })).EnsureSuccessStatusCode();

            var after = await TranslateAsync();

            after.Outcome.ShouldBe(TranslationOutcome.Translated);
            after.ModelId.ShouldBe(TranslationTestModels.GEMMA);
            _llama.RequestsTo(TranslationTestModels.HY_HOST).ShouldHaveSingleItem();
            _llama.RequestsTo(TranslationTestModels.GEMMA_HOST).ShouldHaveSingleItem();
        }
        finally
        {
            (await Client.PutAsJsonAsync($"{BASE}/default", new { modelId = TranslationTestModels.HY })).EnsureSuccessStatusCode();
        }
    }

    [Test]
    public async Task Translate_WhenHyMt2_ShouldRecordMetricAndLastHourCall()
    {
        var callsBefore = await LastHourCallsAsync(TranslationTestModels.HY);
        var requests = new List<(long Value, Dictionary<string, object?> Tags)>();
        var instruments = Factory.Services.GetRequiredService<TranslationInstruments>();
        using var listener = new MeterListener();
        listener.InstrumentPublished = (instrument, l) =>
        {
            if (ReferenceEquals(instrument.Meter, instruments.Meter) && instrument.Name == "slideworks.translation.requests")
            {
                l.EnableMeasurementEvents(instrument);
            }
        };
        listener.SetMeasurementEventCallback<long>((_, value, tags, _) =>
        {
            lock (requests)
            {
                requests.Add((value, tags.ToArray().ToDictionary(tag => tag.Key, tag => tag.Value)));
            }
        });
        listener.Start();

        var result = await TranslateAsync();

        result.Outcome.ShouldBe(TranslationOutcome.Translated);
        result.ModelId.ShouldBe(TranslationTestModels.HY);
        var recorded = requests.ShouldHaveSingleItem();
        recorded.Value.ShouldBe(1);
        recorded.Tags["model"].ShouldBe(TranslationTestModels.HY);
        recorded.Tags["pair"].ShouldBe("en-th");
        recorded.Tags["outcome"].ShouldBe("translated");
        recorded.Tags["source"].ShouldBe("live");
        (await LastHourCallsAsync(TranslationTestModels.HY)).ShouldBe(callsBefore + 1);
    }

    private async Task<TranslationResult> TranslateAsync()
    {
        var translator = Factory.Services.GetRequiredService<ITranslator>();
        return await translator.TranslateAsync(
            new TranslationRequest("Put it into the box.", "en", "th", TranslationContext.None, TranslationSource.Live),
            CancellationToken.None);
    }

    // The model card's live calls in the last hour, as the admin page reads them.
    private async Task<int> LastHourCallsAsync(string modelId)
    {
        using var view = JsonDocument.Parse(await Client.GetStringAsync(BASE));
        var card = view.RootElement.GetProperty("models").EnumerateArray().Single(model => model.GetProperty("id").GetString() == modelId);
        return card.GetProperty("calls").GetInt32();
    }
}

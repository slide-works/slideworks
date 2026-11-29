using System.Text.Json;
using System.Text.Json.Nodes;
using SlideWorks.WebApi.Features.DeviceSessions.Views;
using SlideWorks.WebApi.Features.LiveSpeech.Corrections;
using SlideWorks.WebApi.Features.LiveSpeech.Pairing;
using SlideWorks.WebApi.Features.LiveSpeech.SpeakerView;
using SlideWorks.WebApi.Features.LiveSpeech.SpeechModels;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Contracts;

// The live speech records (L4 to L7) against their samples in src/contracts/screens. Each sample is read into its record
// and written back with the API's JSON options, so the JSON must equal the sample exactly: names, nesting, value kinds
// and enum strings.
[TestFixture]
public class LiveSpeechRecordShapeTests
{
    [TestCase("speech-models.json")]
    public void Record_WhenSpeechModelsRoundTrip_ShouldMatchTheSample(string file)
    {
        JsonNode.DeepEquals(RoundTrip<SpeechModelsView>(file), Sample(file)).ShouldBeTrue(file);
    }

    [TestCase("admin-speech.json")]
    public void Record_WhenAdminSpeechRoundTrips_ShouldMatchTheSample(string file)
    {
        JsonNode.DeepEquals(RoundTrip<AdminSpeechView>(file), Sample(file)).ShouldBeTrue(file);
    }

    [Test]
    public void Record_WhenDeckCorrectionsViewRoundTrips_ShouldMatchTheSample()
    {
        var view = Example("deck-corrections.json").GetProperty("view");

        var json = JsonSerializer.SerializeToNode(JsonSerializer.Deserialize<DeckCorrectionsView>(view.GetRawText(), JsonSerializerOptions.Web), JsonSerializerOptions.Web);

        JsonNode.DeepEquals(json, JsonNode.Parse(view.GetRawText())).ShouldBeTrue(json?.ToJsonString());
    }

    [Test]
    public void Record_WhenPutDeckCorrectionsRequestRoundTrips_ShouldMatchTheSample()
    {
        var request = Example("deck-corrections.json").GetProperty("request");

        var json = JsonSerializer.SerializeToNode(JsonSerializer.Deserialize<PutDeckCorrectionsRequest>(request.GetRawText(), JsonSerializerOptions.Web), JsonSerializerOptions.Web);

        JsonNode.DeepEquals(json, JsonNode.Parse(request.GetRawText())).ShouldBeTrue(json?.ToJsonString());
    }

    [Test]
    public void Record_WhenDuplicateHeardIsRefused_ShouldWriteTheSampleErrorBody()
    {
        var sample = Example("deck-corrections.json").GetProperty("duplicateHeard");
        var refusal = new RefusalResponse(sample.GetProperty("error").GetString()!, sample.GetProperty("message").GetString()!);

        var json = JsonSerializer.SerializeToNode(refusal, JsonSerializerOptions.Web);

        JsonNode.DeepEquals(json, JsonNode.Parse(sample.GetRawText())).ShouldBeTrue(json?.ToJsonString());
        sample.GetProperty("error").GetString().ShouldBe("duplicate_heard");
    }

    [TestCase("pairing.json")]
    public void Record_WhenPairingRoundTrips_ShouldMatchTheSample(string file)
    {
        JsonNode.DeepEquals(RoundTrip<PairingView>(file), Sample(file)).ShouldBeTrue(file);
    }

    [TestCase("pair-exchange.json")]
    public void Record_WhenPairExchangeRoundTrips_ShouldMatchTheSample(string file)
    {
        JsonNode.DeepEquals(RoundTrip<DeviceSessionExchangeView>(file), Sample(file)).ShouldBeTrue(file);
    }

    [TestCase("speaker-view-token.json")]
    public void Record_WhenSpeakerViewTokenRoundTrips_ShouldMatchTheSample(string file)
    {
        JsonNode.DeepEquals(RoundTrip<SpeakerViewToken>(file), Sample(file)).ShouldBeTrue(file);
    }

    [Test]
    public void Record_WhenAdminModelInputIsWritten_ShouldUseTheWireNames()
    {
        var model = Example("speech-models.json").GetProperty("models")[0];
        var input = JsonSerializer.Deserialize<AdminSpeechModelInput>(model.GetRawText(), JsonSerializerOptions.Web)!;

        var json = JsonSerializer.SerializeToElement(input, JsonSerializerOptions.Web);

        json.EnumerateObject().Select(p => p.Name).ShouldBe(["id", "purpose", "engine", "modelType", "languages", "files", "licence"]);
    }

    [Test]
    public void Record_WhenPairRequestIsRead_ShouldTakeCodeAndDeviceName()
    {
        var request = JsonSerializer.Deserialize<PairRequest>("""{ "code": "abc", "deviceName": "Phone" }""", JsonSerializerOptions.Web);

        request.ShouldBe(new PairRequest("abc", "Phone"));
    }

    // The sample read into its record and written back with the API's JSON options.
    private static JsonNode? RoundTrip<T>(string file)
        => JsonSerializer.SerializeToNode(JsonSerializer.Deserialize<T>(Example(file).GetRawText(), JsonSerializerOptions.Web), JsonSerializerOptions.Web);

    private static JsonNode? Sample(string file) => JsonNode.Parse(Example(file).GetRawText());

    private static JsonElement Example(string file) =>
        JsonSerializer.Deserialize<JsonElement>(File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), file)));
}

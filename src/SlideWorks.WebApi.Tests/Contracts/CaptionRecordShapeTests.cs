using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.Captions;
using SlideWorks.WebApi.Realtime.Presenting;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Contracts;

// SW-884's caption and control samples (L1, L2, D40) against their records: each sample is read into its record with the app's
// JSON options and written back, and the JSON must equal the sample exactly. The events are written through the base type, as the relay does.
[TestFixture]
public class CaptionRecordShapeTests : ApiTestFixture
{
    [TestCase("partial")]
    [TestCase("final")]
    public void CaptionSegment_WhenReadAndWritten_ShouldMatchTheContractSample(string variant)
    {
        var example = Read(ScreenShapes.CaptionSegmentFile).GetProperty(variant);

        var json = Serialise(example.Deserialize<CaptionSegment>(AppJsonOptions())!);

        SameJson(json, example).ShouldBeTrue(Differs(json, example));
        JsonShape.AssertMatches(json, example, $"caption-segment.json {variant}", ScreenShapes.CaptionSegment);
    }

    [TestCase("live")]
    [TestCase("pausedBySpeaker")]
    [TestCase("off")]
    public void CaptionsUpdate_WhenReadAndWritten_ShouldMatchTheContractSample(string variant)
    {
        var example = Read(ScreenShapes.CaptionsUpdateFile).GetProperty(variant);

        var json = Serialise(example.Deserialize<CaptionsUpdate>(AppJsonOptions())!);

        SameJson(json, example).ShouldBeTrue(Differs(json, example));
    }

    [TestCase("partial")]
    [TestCase("finalTranslated")]
    [TestCase("finalNotTranslated")]
    [TestCase("finalDebug")]
    [TestCase("pausedLeftApp")]
    [TestCase("pausedHandedOver")]
    [TestCase("reconnecting")]
    public void AudienceEvent_WhenReadAndWrittenAsCaptions_ShouldMatchEachVariant(string variant)
    {
        var example = Read(Path.Combine(JsonShape.ScreensDirectory(), "captions.json")).GetProperty(variant);

        var audienceEvent = example.Deserialize<AudienceEvent>(AppJsonOptions())!;
        var json = Serialise(audienceEvent);

        SameJson(json, example).ShouldBeTrue(Differs(json, example));
        json.TryGetProperty("deckId", out _).ShouldBeFalse();
        json.TryGetProperty("group", out _).ShouldBeFalse();
    }

    [Test]
    public void PresentationControl_WhenReadAndWritten_ShouldMatchTheContractSample()
    {
        var example = Read(ScreenShapes.PresentationControlFile).GetProperty("presentationControl");

        var json = Serialise(example.Deserialize<PresentationControl>(AppJsonOptions())!);

        SameJson(json, example).ShouldBeTrue(Differs(json, example));
    }

    [Test]
    public void ControlTaken_WhenReadAndWritten_ShouldMatchTheContractSampleWithCaptionsPausedHandedOver()
    {
        var example = Read(ScreenShapes.PresentationControlFile).GetProperty("controlTaken");

        var taken = example.Deserialize<ControlTaken>(AppJsonOptions())!;
        var json = Serialise(taken);

        SameJson(json, example).ShouldBeTrue(Differs(json, example));
        taken.Captions.PausedBy.ShouldBe(CaptionsPausedBy.HandedOver);
    }

    [TestCase(CaptionsPausedBy.HandedOver, "handedOver")]
    [TestCase(CaptionsPausedBy.LeftApp, "leftApp")]
    public void CaptionsPausedBy_WhenWritten_ShouldBeCamelCase(CaptionsPausedBy pausedBy, string wire)
    {
        Serialise(pausedBy).GetString().ShouldBe(wire);
    }

    private JsonSerializerOptions AppJsonOptions() =>
        Factory.Services.GetRequiredService<IOptions<JsonOptions>>().Value.JsonSerializerOptions;

    private JsonElement Serialise<T>(T value) => JsonSerializer.SerializeToElement(value, AppJsonOptions());

    private static JsonElement Read(string path) => JsonSerializer.Deserialize<JsonElement>(File.ReadAllText(path));

    private static bool SameJson(JsonElement actual, JsonElement example) =>
        JsonNode.DeepEquals(JsonNode.Parse(actual.GetRawText()), JsonNode.Parse(example.GetRawText()));

    private static string Differs(JsonElement actual, JsonElement example) =>
        $"The record's JSON differs from the example.\nRecord:  {actual.GetRawText()}\nExample: {example.GetRawText()}";
}

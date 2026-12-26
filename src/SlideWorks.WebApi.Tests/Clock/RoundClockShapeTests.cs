using System.Text.Json;
using System.Text.Json.Nodes;
using SlideWorks.Core.OpenResponses;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Features.OpenResponses.Contracts;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Clock;

// The records that carry a round's clock against src/contracts/screens/round-clock.json: each sample is read and written
// back exactly, and, with its clock, limit and late taken out, is written without them.
[TestFixture]
public class RoundClockShapeTests
{
    private const string DECK = "7Kq2xYp9LmQa";

    private static readonly string[] _samples =
    [
        "pollActivity", "pollControl", "openResponseControl", "guestWordCloud", "guestOpenText", "staleLate",
        "events.audienceState", "events.pollControl", "events.wordCloud", "events.openText",
    ];

    [TestCaseSource(nameof(_samples))]
    public void Json_WhenEachSample_ShouldRoundTrip(string sample)
    {
        var example = Sample(sample);

        var json = Written(sample, example);

        SameJson(json, example).ShouldBeTrue($"Record:  {json.GetRawText()}\nExample: {example.GetRawText()}");
    }

    [TestCaseSource(nameof(_samples))]
    public void Json_WhenThereIsNoLimit_ShouldBeAsBefore(string sample)
    {
        var bare = Without(Sample(sample), "clock", "limit", "late");

        var json = Written(sample, bare);

        // As text, so a property that moved fails too: without a limit a record is byte for byte what it was.
        json.GetRawText().ShouldBe(bare.GetRawText());
    }

    private static JsonElement Written(string sample, JsonElement example) => sample switch
    {
        "pollActivity" => Write(Read<PollActivity>(example)),
        "pollControl" => Write(Read<PollControlView>(example)),
        "openResponseControl" => Write(Read<OpenResponseControlView>(example)),
        "guestWordCloud" or "guestOpenText" => Write(Read<GuestResponseView>(example)),
        "staleLate" => Write(new StaleAnswer(GuestPollOf(example.GetProperty("current")), example.TryGetProperty("late", out var late) && late.GetBoolean())),
        "events.audienceState" => Write<AudienceEvent>(Read<AudienceState>(example)),
        "events.pollControl" => Write<AudienceEvent>(new PollControl(DECK, Read<PollControlView>(example.GetProperty("control")))),
        "events.wordCloud" => Write<AudienceEvent>(new WordCloudTally(
            DECK, OpenResponseTarget.Audience, Number(example, "slide"), Read<OpenResponsePhase>(example.GetProperty("phase")),
            example.GetProperty("round").GetString(), Number(example, "number"), Number(example, "revision"),
            example.GetProperty("revealed").GetBoolean(), Number(example, "guests"), Read<CloudWord[]>(example.GetProperty("words")), ClockOf(example))),
        "events.openText" => Write<AudienceEvent>(new OpenTextTally(
            DECK, OpenResponseTarget.Audience, Number(example, "slide"), Read<OpenResponsePhase>(example.GetProperty("phase")),
            example.GetProperty("round").GetString(), Number(example, "number"), Number(example, "revision"),
            example.GetProperty("revealed").GetBoolean(), Number(example, "guests"), Read<WallAnswer[]>(example.GetProperty("answers")), ClockOf(example))),
        _ => throw new ArgumentOutOfRangeException(nameof(sample), sample, "No record for this sample."),
    };

    private static GuestPollView GuestPollOf(JsonElement view)
    {
        var tally = view.GetProperty("tally");
        return new GuestPollView(
            Read<PollActivity>(view.GetProperty("activity")),
            Read<MyAnswer>(view.GetProperty("mine")),
            new PollTally(DECK, PollTallyTarget.Audience, tally.GetProperty("round").GetString()!, Number(tally, "answered"), Read<int[]>(tally.GetProperty("counts"))),
            view.GetProperty("joinedLate").GetBoolean());
    }

    private static RoundClock? ClockOf(JsonElement record) => record.TryGetProperty("clock", out var clock) ? Read<RoundClock>(clock) : null;

    private static int Number(JsonElement record, string name) => record.GetProperty(name).GetInt32();

    private static JsonElement Sample(string path)
    {
        var file = JsonSerializer.Deserialize<JsonElement>(File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), "round-clock.json")));
        return path.Split('.').Aggregate(file, (element, name) => element.GetProperty(name));
    }

    // The sample with these properties removed wherever they are.
    private static JsonElement Without(JsonElement sample, params string[] names)
    {
        var node = JsonNode.Parse(sample.GetRawText())!;
        Strip(node, names);
        return JsonSerializer.SerializeToElement(node);
    }

    private static void Strip(JsonNode? node, string[] names)
    {
        if (node is JsonObject record)
        {
            foreach (var name in names)
            {
                record.Remove(name);
            }
            foreach (var property in record)
            {
                Strip(property.Value, names);
            }
        }
        else if (node is JsonArray array)
        {
            foreach (var item in array)
            {
                Strip(item, names);
            }
        }
    }

    private static T Read<T>(JsonElement sample) => sample.Deserialize<T>(JsonSerializerOptions.Web)!;

    private static JsonElement Write<T>(T record) => JsonSerializer.SerializeToElement(record, JsonSerializerOptions.Web);

    private static bool SameJson(JsonElement actual, JsonElement example) =>
        JsonNode.DeepEquals(JsonNode.Parse(actual.GetRawText()), JsonNode.Parse(example.GetRawText()));
}

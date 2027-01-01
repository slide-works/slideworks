using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using SlideWorks.Core.Slides;
using SlideWorks.WebApi.Features.Decks.Mcp;
using SlideWorks.WebApi.Features.Decks.Views;
using SlideWorks.WebApi.Features.Presenting.Views;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.Presenting;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Presenting;

// SW-614's countdown.json (C2 to C4) against its records: each sample is read into its record with the app's JSON options
// and written back, and the JSON must equal the sample exactly. Then: with nothing to say, each of the places leaves the
// field off.
[TestFixture]
public class CountdownShapeTests : ApiTestFixture
{
    private const string SAMPLE_FILE = "countdown.json";

    [Test]
    public void SlideTimerView_WhenReadAndWritten_ShouldMatchTheSample()
    {
        var sample = Sample("slide");

        var json = RoundTrip<SlideTimerView>(sample);

        SameJson(json, sample).ShouldBeTrue(Differs(json, sample));
    }

    [Test]
    public void SlideTimer_WhenReadAndWritten_ShouldMatchTheSample()
    {
        var sample = Sample("getDeckTimer");

        var json = RoundTrip<SlideTimer>(sample);

        SameJson(json, sample).ShouldBeTrue(Differs(json, sample));
    }

    [TestCase(120, null, 10)]
    [TestCase(121, null, 60)]
    [TestCase(1500, 300, 300)]
    public void SlideTimer_WhenWarnIsLeftOutOrGiven_ShouldTurnOrangeAtThatTime(int seconds, int? warn, int expected)
    {
        var timer = new SlideTimer(seconds, null, SlideTimerStart.OnArrival, warn, false);

        var warnSeconds = timer.WarnSeconds;

        warnSeconds.ShouldBe(expected);
    }

    [TestCase("ready", CountdownState.Ready)]
    [TestCase("running", CountdownState.Running)]
    [TestCase("paused", CountdownState.Paused)]
    [TestCase("up", CountdownState.Running)]
    public void PresentationCountdown_WhenReadAndWritten_ShouldMatchTheSample(string name, CountdownState state)
    {
        var sample = Sample("presentation").GetProperty(name);

        var countdown = sample.Deserialize<PresentationCountdown>(AppJsonOptions())!;
        var json = Serialise(countdown);

        SameJson(json, sample).ShouldBeTrue(Differs(json, sample));
        countdown.State.ShouldBe(state);
        (countdown.Clock is null).ShouldNotBe(countdown.LeftMs is null);
    }

    [Test]
    public void PresentationCountdown_WhenSoundIsBlocked_ShouldSaySo()
    {
        var countdown = Sample("presentation").GetProperty("paused").Deserialize<PresentationCountdown>(AppJsonOptions())!;

        var json = Serialise(countdown with { SoundBlocked = true });

        json.GetProperty("soundBlocked").GetBoolean().ShouldBeTrue();
    }

    [Test]
    public void PresentationUpdate_WhenOpening_ShouldMatchTheSample()
    {
        var sample = Sample("opening");

        var update = sample.Deserialize<PresentationUpdate>(AppJsonOptions())!;
        var json = Serialise(update);

        SameJson(json, sample).ShouldBeTrue(Differs(json, sample));
        update.Opening.ShouldBeTrue();
    }

    [Test]
    public void PresentationResume_WhenItHasACountdown_ShouldMatchTheSample()
    {
        var sample = Sample("resume");

        var resume = sample.Deserialize<PresentationResume>(AppJsonOptions())!;
        var json = Serialise(resume);

        SameJson(json, sample).ShouldBeTrue(Differs(json, sample));
        resume.Countdown!.LeftMs.ShouldBe(1122000);
    }

    [TestCase("readyHere", true)]
    [TestCase("runningHere", true)]
    [TestCase("pausedElsewhere", false)]
    [TestCase("upElsewhere", false)]
    public void AudienceCountdown_WhenReadAndWritten_ShouldMatchTheSample(string name, bool here)
    {
        var sample = Sample("audience").GetProperty(name);

        var countdown = sample.Deserialize<AudienceCountdown>(AppJsonOptions())!;
        var json = Serialise(countdown);

        SameJson(json, sample).ShouldBeTrue(Differs(json, sample));
        countdown.Here.ShouldBe(here);
    }

    [Test]
    public void AudienceTimer_WhenReadAndWritten_ShouldMatchTheSample()
    {
        var sample = Sample("audienceTimer");

        var json = RoundTrip<AudienceTimer>(sample);

        SameJson(json, sample).ShouldBeTrue(Differs(json, sample));
    }

    [Test]
    public void CountdownRequest_WhenReadAndWritten_ShouldMatchTheSample()
    {
        var sample = Sample("request");

        var request = sample.Deserialize<CountdownRequest>(AppJsonOptions())!;
        var json = Serialise(request);

        SameJson(json, sample).ShouldBeTrue(Differs(json, sample));
        request.Command.ShouldBe(CountdownCommand.Start);
    }

    [TestCase(CountdownCommand.Start, "start")]
    [TestCase(CountdownCommand.Pause, "pause")]
    [TestCase(CountdownCommand.Add, "add")]
    [TestCase(CountdownCommand.Subtract, "subtract")]
    [TestCase(CountdownCommand.Reset, "reset")]
    [TestCase(CountdownCommand.Clear, "clear")]
    [TestCase(CountdownCommand.Replace, "replace")]
    public void CountdownCommand_WhenWritten_ShouldBeCamelCase(CountdownCommand command, string wire)
    {
        Serialise(command).GetString().ShouldBe(wire);
    }

    [Test]
    public void Serialize_WhenNoTimer_ShouldLeaveTheFieldOff()
    {
        var slots = JsonSerializer.SerializeToElement(new { headline = "Write the check" });
        var state = new PresentationState("7Kq2abcdEFGH", "p-3f9c2a", 1, 1, 0, false, false, new PresentationTimer(TimerState.NotStarted, 0), null, []);
        object[] places =
        [
            new DeckPlaySlide(1, "bullets", null, false, "light", 0, slots),
            new PresenterSlide(1, "bullets", null, false, "light", 0, slots, null, null),
            new DeckPageSlide(Guid.Empty, 1, "bullets", null, false, "light", null, 0, null, "/d/7Kq2abcdEFGH/deck#1", slots),
            new GetDeckSlide(1, "bullets", null, false, "light", 0, 1, slots, null),
            new AudienceSlide(1, 2, "bullets", slots, 0, 0, false),
        ];

        foreach (var place in places)
        {
            var json = JsonSerializer.SerializeToElement(place, place.GetType(), AppJsonOptions());
            json.TryGetProperty("timer", out _).ShouldBeFalse(place.GetType().Name);
            json.TryGetProperty("wheel", out _).ShouldBeFalse(place.GetType().Name);
        }
        Serialise(state).TryGetProperty("countdown", out _).ShouldBeFalse();
        Serialise(state).TryGetProperty("wheel", out _).ShouldBeFalse();
        Serialise(new PresentationResume(1, 0, false, false, state.Timer)).TryGetProperty("countdown", out _).ShouldBeFalse();
        var audience = Serialise(new AudienceState("7Kq2abcdEFGH", 1, AudiencePhase.Lobby, null, 1, null, null, null));
        audience.TryGetProperty("countdown", out _).ShouldBeFalse();
        audience.TryGetProperty("wheel", out _).ShouldBeFalse();
        Serialise(new PresentationUpdate(1, 0, false, false)).TryGetProperty("opening", out _).ShouldBeFalse();
    }

    private JsonSerializerOptions AppJsonOptions() =>
        Factory.Services.GetRequiredService<IOptions<JsonOptions>>().Value.JsonSerializerOptions;

    private JsonElement Serialise<T>(T value) => JsonSerializer.SerializeToElement(value, AppJsonOptions());

    private JsonElement RoundTrip<T>(JsonElement sample) => Serialise(sample.Deserialize<T>(AppJsonOptions())!);

    private static JsonElement Sample(string name)
    {
        var path = Path.Combine(JsonShape.ScreensDirectory(), SAMPLE_FILE);
        return JsonSerializer.Deserialize<JsonElement>(File.ReadAllText(path)).GetProperty(name);
    }

    private static bool SameJson(JsonElement actual, JsonElement example) =>
        JsonNode.DeepEquals(JsonNode.Parse(actual.GetRawText()), JsonNode.Parse(example.GetRawText()));

    private static string Differs(JsonElement actual, JsonElement example) =>
        $"The record's JSON differs from the example.\nRecord:  {actual.GetRawText()}\nExample: {example.GetRawText()}";
}

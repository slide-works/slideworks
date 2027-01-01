using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using SlideWorks.Core.Wheels;
using SlideWorks.WebApi.Realtime.Presenting;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Presenting;

// SW-623's wheel.json (C3) against what PresentationWheel.From makes, with the app's JSON options, and SetWheel's
// argument (C4) as the server reads it.
[TestFixture]
public class WheelShapeTests : ApiTestFixture
{
    private const string SAMPLE_FILE = "wheel.json";

    private const string KEY = "0f8c2f5a4b7e4c1d9a3e6b2d7c5f1a90";

    private const long SPUN_AT = 1798761600000;

    private static readonly WheelState Spun = new(
        4, [new WheelMark(2, "Ploy", true)], new WheelPick(1, "Noor"), false, ["Ploy"], -0.2);

    [TestCase("ready")]
    [TestCase("spinning")]
    [TestCase("landed")]
    public void View_WhenSerialised_ShouldMatchTheSample(string name)
    {
        var sample = Sample(name);
        var now = DateTimeOffset.FromUnixTimeMilliseconds(SPUN_AT);
        var view = name switch
        {
            "ready" => PresentationWheel.From(
                KEY, WheelRules.New(new WheelFacts(["Ben", "Noor", "Ploy", "Mateo"], false)), null, TimeSpan.Zero, now),
            "spinning" => PresentationWheel.From(KEY, Spun, SPUN_AT, TimeSpan.Zero, now),
            _ => PresentationWheel.From(KEY, Spun, SPUN_AT, TimeSpan.FromMilliseconds(WheelRules.SPIN_MS), now),
        };

        var json = JsonSerializer.SerializeToElement(view, MvcOptions());

        SameJson(json, sample).ShouldBeTrue($"Record:  {json.GetRawText()}\nExample: {sample.GetRawText()}");
    }

    [Test]
    public void View_WhenPartWayThroughASpin_ShouldSayWhatIsLeft()
    {
        var now = DateTimeOffset.FromUnixTimeMilliseconds(SPUN_AT + 1200);

        var view = PresentationWheel.From(KEY, Spun, SPUN_AT, TimeSpan.FromMilliseconds(1200), now);

        view.Spin.ShouldNotBeNull();
        view.Spin.Id.ShouldBe(SPUN_AT);
        (view.Spin.Clock.ClosesAt - view.Spin.Clock.Now).ShouldBe(3800);
    }

    [Test]
    public void Request_WhenTheCommandIsMissing_ShouldBeRefused()
    {
        foreach (var options in new[] { MvcOptions(), HubOptions() })
        {
            var read = () => JsonSerializer.Deserialize<WheelRequest>($$"""{"key":"{{KEY}}"}""", options);

            read.ShouldThrow<JsonException>().Message.ShouldContain("command");
        }
    }

    [TestCase("null")]
    [TestCase("\"stop\"")]
    [TestCase("\"\"")]
    [TestCase("0")]
    [TestCase("\"0\"")]
    [TestCase("\"spin,spin\"")]
    [TestCase("\"keepIn,takeOff\"")]
    [TestCase("\"spin, reset\"")]
    [TestCase("\"Spin\"")]
    [TestCase("\" spin\"")]
    public void Request_WhenTheCommandIsNoCommand_ShouldBeRefused(string command)
    {
        foreach (var options in new[] { MvcOptions(), HubOptions() })
        {
            var read = () => JsonSerializer.Deserialize<WheelRequest>($$"""{"command":{{command}},"key":"{{KEY}}"}""", options);

            read.ShouldThrow<JsonException>();
        }
    }

    [TestCase("spin", WheelCommand.Spin)]
    [TestCase("keepIn", WheelCommand.KeepIn)]
    [TestCase("takeOff", WheelCommand.TakeOff)]
    [TestCase("putBack", WheelCommand.PutBack)]
    [TestCase("reset", WheelCommand.Reset)]
    public void Request_WhenSent_ShouldReadTheCommand(string wire, WheelCommand expected)
    {
        var json = $$"""{"command":"{{wire}}","key":"{{KEY}}","index":2}""";

        var request = JsonSerializer.Deserialize<WheelRequest>(json, HubOptions());

        request.ShouldBe(new WheelRequest(expected, KEY, 2));
        JsonSerializer.Serialize(request, HubOptions()).ShouldBe(json);
    }

    [Test]
    public void Draw_WhenCalled_ShouldStayInItsBounds()
    {
        var draw = Factory.Services.GetRequiredService<IWheelDraw>();

        var picks = Enumerable.Range(0, 1000).Select(_ => draw.Pick(3)).ToList();
        var lands = Enumerable.Range(0, 1000).Select(_ => draw.Land()).ToList();

        draw.ShouldBeOfType<WheelDraw>();
        draw.ShouldBeSameAs(Factory.Services.GetRequiredService<IWheelDraw>());
        picks.ShouldAllBe(pick => pick >= 0 && pick < 3);
        lands.ShouldAllBe(land => land >= -0.35 && land <= 0.35);
        draw.Pick(1).ShouldBe(0);
    }

    private JsonSerializerOptions MvcOptions() =>
        Factory.Services.GetRequiredService<IOptions<JsonOptions>>().Value.JsonSerializerOptions;

    private JsonSerializerOptions HubOptions() =>
        Factory.Services.GetRequiredService<IOptions<JsonHubProtocolOptions>>().Value.PayloadSerializerOptions;

    private static JsonElement Sample(string name)
    {
        var path = Path.Combine(JsonShape.ScreensDirectory(), SAMPLE_FILE);
        return JsonSerializer.Deserialize<JsonElement>(File.ReadAllText(path)).GetProperty(name);
    }

    private static bool SameJson(JsonElement actual, JsonElement example) =>
        JsonNode.DeepEquals(JsonNode.Parse(actual.GetRawText()), JsonNode.Parse(example.GetRawText()));
}

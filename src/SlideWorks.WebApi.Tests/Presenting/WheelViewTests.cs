using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Rendering;
using SlideWorks.Core.Wheels;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Render;
using SlideWorks.WebApi.Features.Render.Draft;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.Presenting;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Presenting;

// Where the wheel has its place (SW-623 C1, C5): the slides of each view, and a guest's state.
[TestFixture]
[CancelAfter(60000)]
public class WheelViewTests : ApiTestFixture
{
    private const string WHEEL_SLOTS = """{"headline":"Who's next?","entries":["Ben","Noor"]}""";

    private static readonly DateTimeOffset SpunAt = DateTimeOffset.FromUnixTimeMilliseconds(1798761600000);

    [Test]
    public async Task Views_WhenTheSlideIsAWheel_ShouldCarryItsKey()
    {
        var deck = await OwnDeckAsync();
        var key = await MakeFirstSlideAWheelAsync(deck);

        var play = await SlidesAsync($"/api/play/{deck}");
        var presenter = await SlidesAsync($"/api/decks/{deck}/presenter");
        var page = await SlidesAsync($"/api/decks/{deck}");

        foreach (var slides in new[] { play, presenter })
        {
            slides.GetArrayLength().ShouldBe(PresentingSeed.SLIDES);
            slides[0].GetProperty("wheel").GetRawText().ShouldBe($$"""{"key":"{{key}}"}""");
            slides.EnumerateArray().Skip(1).ShouldAllBe(slide => !slide.EnumerateObject().Any(p => p.Name == "wheel"));
        }
        page[0].GetProperty("layout").GetString().ShouldBe("wheel");
        page[0].TryGetProperty("wheel", out _).ShouldBeFalse();
    }

    // A template's own layout named `wheel` may have any slots.
    [TestCase("""{"headline":"Who's next?"}""")]
    [TestCase("""{"headline":"Who's next?","entries":"Ben, Noor"}""")]
    [TestCase("""{"headline":"Who's next?","entries":[1,2]}""")]
    public async Task Views_WhenAWheelSlidesSlotsCantBeRead_ShouldLeaveTheWheelOff(string slots)
    {
        var deck = await OwnDeckAsync();
        await MakeFirstSlideAWheelAsync(deck, slots);

        var play = await SlidesAsync($"/api/play/{deck}");
        var presenter = await SlidesAsync($"/api/decks/{deck}/presenter");

        foreach (var slides in new[] { play, presenter })
        {
            slides.GetArrayLength().ShouldBe(PresentingSeed.SLIDES);
            slides[0].GetProperty("layout").GetString().ShouldBe("wheel");
            slides[0].TryGetProperty("wheel", out _).ShouldBeFalse();
        }
    }

    [Test]
    public async Task JoinCode_WhenTheSlideOnScreenIsAWheel_ShouldGiveTheGuestsSlideNoKey()
    {
        var deck = await OwnDeckAsync();
        await MakeFirstSlideAWheelAsync(deck);
        var live = await Client.PostAsync($"/api/decks/{deck}/live", null);
        var code = (await live.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString();

        var guest = await Client.GetFromJsonAsync<JsonElement>($"/api/join/{code}");

        var current = guest.GetProperty("state").GetProperty("current");
        current.GetProperty("layout").GetString().ShouldBe("wheel");
        current.TryGetProperty("wheel", out _).ShouldBeFalse();
    }

    [Test]
    public async Task Draft_WhenASlideIsAWheel_ShouldGiveItAnEmptyKey()
    {
        using var headless = ClientFor(TestUser.Anonymous);
        var body = $$$"""{"template":"talk","version":0,"title":"Q3 roadmap","slides":[{"layout":"wheel","slots":{{{WHEEL_SLOTS}}}},{"layout":"quote","slots":{"quote":"Ship it","attribution":"Sam Rivera"}}],"images":[]}""";
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/render/draft") { Content = new StringContent(body, Encoding.UTF8, "application/json") };
        request.Headers.Add(RenderController.TOKEN_HEADER, Factory.Services.GetRequiredService<IRenderTokens>().Issue(DraftSubject.Of("talk", 0), RenderPurpose.Draft));

        using var response = await headless.SendAsync(request);

        var answer = await response.Content.ReadFromJsonAsync<JsonElement>();
        var slides = answer.GetProperty("view").GetProperty("slides");
        slides.GetArrayLength().ShouldBe(2, answer.GetRawText());
        slides[0].GetProperty("wheel").GetRawText().ShouldBe("""{"key":""}""");
        slides[1].TryGetProperty("wheel", out _).ShouldBeFalse();
    }

    [Test]
    public void AudienceWheel_WhenSerialised_ShouldMatchTheGuestSample()
    {
        var sample = GuestSample();

        var wheel = sample.Deserialize<AudienceWheel>(AppJsonOptions())!;
        var json = Serialise(wheel);

        JsonNode.DeepEquals(JsonNode.Parse(json.GetRawText()), JsonNode.Parse(sample.GetRawText())).ShouldBeTrue(json.GetRawText());
        json.EnumerateObject().Select(p => p.Name).ShouldBe(["total", "on", "off", "last", "before", "spin"]);
    }

    [Test]
    public void AudienceWheel_WhenNothingWasPicked_ShouldLeaveLastAndSpinOff()
    {
        var json = Serialise(new AudienceWheel(2, 2, [], null, []));

        json.EnumerateObject().Select(p => p.Name).ShouldBe(["total", "on", "off", "before"]);
    }

    [Test]
    public void Restamp_WhenTheWheelIsStillSpinning_ShouldMoveItsClockToNow()
    {
        var state = Guests(Spinning());
        var now = SpunAt.AddMilliseconds(WheelRules.SPIN_MS - 1);

        var sent = AudienceCountdowns.Restamp(state, now);

        var spin = sent.Wheel.ShouldNotBeNull().Spin.ShouldNotBeNull();
        spin.ShouldBe(state.Wheel!.Spin! with { Clock = state.Wheel.Spin.Clock with { Now = now.ToUnixTimeMilliseconds() } });
    }

    [TestCase(0)]
    [TestCase(1000)]
    public void Restamp_WhenTheSpinIsOver_ShouldLeaveItOff(int after)
    {
        var state = Guests(Spinning());

        var sent = AudienceCountdowns.Restamp(state, SpunAt.AddMilliseconds(WheelRules.SPIN_MS + after));

        var wheel = sent.Wheel.ShouldNotBeNull();
        wheel.Spin.ShouldBeNull();
        wheel.Last.ShouldBe(state.Wheel!.Last);
    }

    private static AudienceWheel Spinning()
        => new(4, 3, [2], new WheelPick(1, "Noor"), ["Ploy"], new WheelSpin(
            SpunAt.ToUnixTimeMilliseconds(),
            new RoundClock(SpunAt.ToUnixTimeMilliseconds() + WheelRules.SPIN_MS, WheelRules.SPIN_MS, SpunAt.ToUnixTimeMilliseconds()),
            -0.2));

    private static AudienceState Guests(AudienceWheel wheel)
        => new("7Kq2abcdEFGH", 1, AudiencePhase.Live, null, 1, null, null, null, Wheel: wheel);

    private static JsonElement GuestSample()
    {
        var path = Path.Combine(JsonShape.ScreensDirectory(), "wheel.json");
        return JsonSerializer.Deserialize<JsonElement>(File.ReadAllText(path)).GetProperty("guest");
    }

    private JsonSerializerOptions AppJsonOptions() =>
        Factory.Services.GetRequiredService<IOptions<JsonOptions>>().Value.JsonSerializerOptions;

    private JsonElement Serialise<T>(T value) => JsonSerializer.SerializeToElement(value, AppJsonOptions());

    private async Task<string> OwnDeckAsync()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        return await PresentingSeed.CreateDeckAsync(agent);
    }

    // Turns slide 1 into a wheel on its row, and returns the key its views should carry.
    private async Task<string> MakeFirstSlideAWheelAsync(string deck, string slots = WHEEL_SLOTS)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var slide = await db.Slides.SingleAsync(s => s.DeckId == deck && s.DeletedAt == null && s.Position == 0);
        slide.Layout = "wheel";
        slide.SlotsJson = slots;
        slide.Steps = 1;
        await db.SaveChangesAsync();
        return slide.Id.ToString("N");
    }

    private async Task<JsonElement> SlidesAsync(string path)
        => (await Client.GetFromJsonAsync<JsonElement>(path)).GetProperty("slides");
}

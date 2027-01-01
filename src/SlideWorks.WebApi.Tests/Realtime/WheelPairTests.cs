using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Wheels;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Presenting;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Realtime;

// SW-623's two sides joined on real parts, with only the draw named by the test: the wheel goes in over MCP, the
// presenter spins it over the hub against the real registry, and guests get it from the real feed. Every state is held
// to the samples in wheel.json, which the client's types are tested against.
[TestFixture]
[CancelAfter(60000)]
public class WheelPairTests : ApiTestFixture
{
    private const int WHEEL = PresentingSeed.SLIDES + 1;

    private const string NOOR_TH = "นูร์";
    private const string PLOY_TH = "พลอย";

    private readonly FixedWheelDraw _draw = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services => services
        .AddSingleton<IWheelDraw>(_draw);

    [Test]
    public async Task Wheel_WhenNextSpinsIt_ShouldReachThePresenterAndBothLanguagesWithOnePick()
    {
        var deck = await DeckWithAWheelAsync();
        await using var presenter = await PresentationStates.ConnectAsync(Factory, TestUser.Sam);
        await presenter.JoinAsync(deck, "k-1");
        var code = await GoLiveAsync(deck);
        await using var english = await GuestClient.ConnectAsync(Factory);
        await using var thai = await GuestClient.ConnectAsync(Factory);
        var received = new List<string>();
        received.Add((await english.Connection.InvokeAsync<JsonElement>("JoinAudience", code)).GetRawText());
        received.Add((await thai.Connection.InvokeAsync<JsonElement>("JoinAudience", code)).GetRawText());
        received.Add((await thai.Connection.InvokeAsync<JsonElement>("SetLanguage", code, "th")).GetRawText());

        var ready = (await presenter.UpdateAsync(deck, WHEEL, 0)).GetProperty("wheel");

        var key = ready.GetProperty("key").GetString()!;
        (await SlideKeyAsync(deck)).ShouldBe(key);
        JsonShape.AssertMatches(ready, Sample("ready"), "wheel.json ready");
        ready.GetProperty("total").GetInt32().ShouldBe(4);
        ready.GetProperty("on").GetInt32().ShouldBe(4);
        ready.GetProperty("canSpin").GetBoolean().ShouldBeTrue();
        foreach (var guest in new[] { english, thai })
        {
            var unspun = await NextWheelAsync(guest, received, _ => true);
            unspun.EnumerateObject().Select(p => p.Name).ShouldBe(["total", "on", "off", "before"], ignoreOrder: true);
        }

        // Next: the one spin.
        _draw.Queue(1);
        var moved = await presenter.UpdateAsync(deck, WHEEL, 1);

        moved.GetProperty("step").GetInt32().ShouldBe(1);
        var first = moved.GetProperty("wheel");
        var firstId = AssertSpun(first, "spinning", "Noor");
        foreach (var (guest, name) in new[] { (english, "Noor"), (thai, NOOR_TH) })
        {
            var seen = await NextWheelAsync(guest, received, wheel => wheel.TryGetProperty("spin", out _));
            AssertSpun(seen, "guest", name).ShouldBe(firstId);
        }

        // The same press again, as a second device sends it: nothing is queued, so a second draw would throw.
        var again = await presenter.UpdateAsync(deck, WHEEL, 1);
        again.GetProperty("wheel").GetProperty("spin").GetProperty("id").GetInt64().ShouldBe(firstId);

        // It lands. Nothing is sent for that, so whoever asks afterwards is told.
        Clock.Advance(TimeSpan.FromMilliseconds(WheelRules.SPIN_MS));
        await using var window = await PresentationStates.ConnectAsync(Factory, TestUser.Sam);
        var landed = (await window.JoinAsync(deck, "k-2")).GetProperty("state").GetProperty("wheel");
        JsonShape.AssertMatches(landed, Sample("landed"), "wheel.json landed");
        landed.GetProperty("last").GetProperty("name").GetString().ShouldBe("Noor");
        await using var late = await GuestClient.ConnectAsync(Factory);
        var joined = (await late.Connection.InvokeAsync<JsonElement>("JoinAudience", code)).GetProperty("wheel");
        joined.GetProperty("last").GetProperty("name").GetString().ShouldBe("Noor");
        joined.TryGetProperty("spin", out _).ShouldBeFalse(joined.GetRawText());

        // Again: Noor comes off, so the second of the three left is Ploy.
        _draw.Queue(1);
        var second = (await presenter.SetWheelAsync(deck, new { command = "spin", key })).GetProperty("wheel");

        var secondId = AssertSpun(second, "spinning", "Ploy");
        secondId.ShouldBeGreaterThan(firstId);
        Ints(second, "off").ShouldBe([1]);
        Ints(second, "picked").ShouldBe([1]);
        second.GetProperty("on").GetInt32().ShouldBe(3);
        foreach (var (guest, name) in new[] { (english, "Ploy"), (thai, PLOY_TH) })
        {
            var seen = await NextWheelAsync(
                guest, received, wheel => wheel.TryGetProperty("spin", out var spin) && spin.GetProperty("id").GetInt64() != firstId);
            AssertSpun(seen, "guest", name).ShouldBe(secondId);
            Ints(seen, "off").ShouldBe([1]);
            // Before keeps no index, so it goes as stored.
            seen.GetProperty("before").EnumerateArray().Select(n => n.GetString()).ShouldBe(["Noor"]);
        }

        received.Count.ShouldBeGreaterThan(6);
        foreach (var message in received)
        {
            message.ShouldNotContain(key, Case.Insensitive);
            message.ShouldNotContain("\"key\"");
            message.ShouldNotContain("canSpin");
        }
    }

    private long Now => Clock.GetUtcNow().ToUnixTimeMilliseconds();

    // A wheel just spun: the sample's members, this pick, and five seconds left of a spin made now.
    private long AssertSpun(JsonElement wheel, string sample, string name)
    {
        JsonShape.AssertMatches(wheel, Sample(sample), $"wheel.json {sample}");
        wheel.GetProperty("last").GetProperty("name").GetString().ShouldBe(name);
        var spin = wheel.GetProperty("spin");
        var clock = spin.GetProperty("clock");
        clock.GetProperty("now").GetInt64().ShouldBe(Now);
        clock.GetProperty("closesAt").GetInt64().ShouldBe(Now + WheelRules.SPIN_MS);
        return spin.GetProperty("id").GetInt64();
    }

    private static IEnumerable<int> Ints(JsonElement wheel, string name) => wheel.GetProperty(name).EnumerateArray().Select(i => i.GetInt32());

    private static JsonElement Sample(string name)
    {
        using var contract = JsonDocument.Parse(File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), "wheel.json")));
        return contract.RootElement.GetProperty(name).Clone();
    }

    private async Task<string> DeckWithAWheelAsync()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await PresentingSeed.CreateDeckAsync(agent);
        var (isError, json) = await agent.CallToolAsync("add_slide", new
        {
            deck,
            layout = "wheel",
            slots = new { headline = "Who goes first?", entries = new[] { "Ben", "Noor", "Ploy", "Mateo" } },
        });
        isError.ShouldBeFalse(json.ToString());
        (isError, json) = await agent.CallToolAsync("set_translations", new { deck, enabled = true, primary = "en", languages = new[] { "th" } });
        isError.ShouldBeFalse(json.ToString());
        await new TranslationRowSeed(Factory.Services).LinesAsync(deck, WHEEL, new Dictionary<string, IReadOnlyDictionary<string, (string Text, string From)>>
        {
            ["th"] = new Dictionary<string, (string Text, string From)> { ["/entries/1"] = (NOOR_TH, "Noor"), ["/entries/2"] = (PLOY_TH, "Ploy") },
        });
        return deck;
    }

    // The key the presenter window's drawn slide carries, which the state's wheel is matched to.
    private async Task<string?> SlideKeyAsync(string deck)
    {
        var view = await Client.GetFromJsonAsync<JsonElement>($"/api/decks/{deck}/presenter");
        return view.GetProperty("slides")[WHEEL - 1].GetProperty("wheel").GetProperty("key").GetString();
    }

    private async Task<string> GoLiveAsync(string deck)
    {
        var response = await Client.PostAsync($"/api/decks/{deck}/live", null);
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString()!;
    }

    // The wheel of the next audienceState on the wheel's slide that fits. Every frame read on the way is kept for the
    // check on what guests are told.
    private static async Task<JsonElement> NextWheelAsync(GuestClient guest, List<string> received, Func<JsonElement, bool> fits)
    {
        while (true)
        {
            var frame = await guest.NextAudienceAsync();
            received.Add(frame.GetRawText());
            if (frame.GetProperty("type").GetString() == "audienceState" && frame.TryGetProperty("wheel", out var wheel) && fits(wheel))
            {
                return wheel;
            }
        }
    }
}

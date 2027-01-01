using System.Text.Json;
using Microsoft.AspNetCore.SignalR;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.Presenting;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Presenting;

// SW-623 C4 over real HubConnections against the real registry: who SetWheel refuses, which requests it reads and what
// a request without a key does.
[TestFixture]
[CancelAfter(30000)]
public class WheelHubTests : WheelFixture
{
    private const string KEY = "8f14e45fceea467a9d2b1c3d4e5f6a7b";

    [Test]
    public async Task SetWheel_WhenTheConnectionHasNotJoined_ShouldBeRefused()
    {
        var deck = await OwnDeckAsync();
        var owner = await ConnectAsync();

        var refused = await Should.ThrowAsync<HubException>(() => owner.SetWheelAsync(deck, Spin()));

        refused.Message.ShouldContain(DeckHub.NOT_PRESENTING);
    }

    [Test]
    public async Task SetWheel_WhenPhoneWithoutControl_ShouldBeRefused()
    {
        var deck = await OwnDeckAsync();
        var holder = await ConnectAsync();
        await holder.JoinAsync(deck, "k-1", "phone");
        var other = await ConnectAsync();
        await other.JoinAsync(deck, "k-2", "phone");

        var refused = await Should.ThrowAsync<HubException>(() => other.SetWheelAsync(deck, Spin()));

        refused.Message.ShouldContain(DeckHub.NOT_IN_CONTROL);
    }

    [TestCase("""{"command":"spin","key":"k"}""")]
    [TestCase("""{"command":"keepIn","key":"k","index":null}""")]
    [TestCase("""{"command":"takeOff","key":"k","index":1}""")]
    [TestCase("""{"command":"putBack","key":"k","index":0}""")]
    [TestCase("""{"command":"reset","key":"k"}""")]
    public async Task SetWheel_WhenSentAsJson_ShouldReadEveryCommand(string request)
    {
        var deck = await OwnDeckAsync();
        var owner = await ConnectAsync();
        var joined = (await owner.JoinAsync(deck, "k-1")).GetProperty("state");

        var state = await owner.SetWheelAsync(deck, JsonSerializer.Deserialize<JsonElement>(request));

        state.GetProperty("seq").GetInt64().ShouldBe(joined.GetProperty("seq").GetInt64());
        state.TryGetProperty("wheel", out _).ShouldBeFalse();
    }

    [TestCase("""{"key":"k"}""")]
    [TestCase("""{"command":null,"key":"k"}""")]
    [TestCase("""{"command":"whirl","key":"k"}""")]
    [TestCase("""{"command":0,"key":"k"}""")]
    [TestCase("""{"command":"0","key":"k"}""")]
    public async Task SetWheel_WhenTheCommandIsNoCommand_ShouldBeRefused(string request)
    {
        var deck = await OwnDeckAsync();
        var owner = await ConnectAsync();
        await owner.JoinAsync(deck, "k-1");
        // The same connection is heard with a good request, so the refusal is the request's.
        await owner.SetWheelAsync(deck, Spin());

        var refused = await Should.ThrowAsync<HubException>(() => owner.SetWheelAsync(deck, JsonSerializer.Deserialize<JsonElement>(request)));

        refused.Message.ShouldContain("SetWheel");
    }

    [TestCase(false)]
    [TestCase(true)]
    public async Task SetWheel_WhenThereIsNoRequest_ShouldBeRefused(bool onAWheel)
    {
        var (deck, _) = await WheelDeckAsync();
        var owner = await PresentAsync(deck);
        await owner.UpdateAsync(deck, onAWheel ? WHEEL : 1, 0);

        var refused = await Should.ThrowAsync<HubException>(() => owner.SetWheelAsync(deck, (object?)null));

        refused.Message.ShouldContain(Presentations.NO_WHEEL_COMMAND);
    }

    [TestCase("""{"command":"spin"}""", false)]
    [TestCase("""{"command":"spin","key":null}""", false)]
    [TestCase("""{"command":"spin"}""", true)]
    [TestCase("""{"command":"spin","key":null}""", true)]
    public async Task SetWheel_WhenThereIsNoKey_ShouldChangeNothing(string request, bool onAWheel)
    {
        var (deck, _) = await WheelDeckAsync();
        var owner = await PresentAsync(deck);
        var before = await owner.UpdateAsync(deck, onAWheel ? WHEEL : 1, 0);

        var state = await owner.SetWheelAsync(deck, JsonSerializer.Deserialize<JsonElement>(request));

        (Seq(state), Step(state), HasWheel(state)).ShouldBe((Seq(before), 0, onAWheel));
    }

    // The button that names the last pick sends no index (SW-623 D11), so an edit can't take somebody else off.
    [Test]
    public async Task SetWheel_WhenTakeOffHasNoIndexAfterAnEdit_ShouldTakeThePickedNameOffAtTheNextSpin()
    {
        var (deck, key) = await WheelDeckAsync(after: "keep");
        var owner = await PresentAsync(deck);
        await SpinAsync(owner, deck, pick: 1);
        Land();
        await StoreWheelAsync(deck, WHEEL, ["Kim", .. Four], after: "keep");

        var taken = await owner.SetWheelAsync(deck, new { command = "takeOff", key });
        Draw.Queue(0);
        var next = await owner.SetWheelAsync(deck, Command("spin", key));

        Wheel(taken).GetProperty("stays").GetBoolean().ShouldBeFalse();
        (Last(next), Wheel(next).GetProperty("on").GetInt32()).ShouldBe(("Kim", 4));
        // Noor, third in the list as the slide has it now.
        Off(next).ShouldBe([2]);
    }

    private static object Spin() => new { command = "spin", key = KEY };

    private async Task<string> OwnDeckAsync() => (await DeckAsync()).Deck;
}

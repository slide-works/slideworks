using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.Core.Wheels;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Presenting;

// One wheel as two pods serve it (SW-623 C4): hosts A and B on one database and one Redis prefix (TwoInstances).
[TestFixture]
[CancelAfter(120000)]
public class WheelScaleOutTests
{
    private readonly FakeTimeProvider _clock = new(DateTimeOffset.FromUnixTimeSeconds(TimeProvider.System.GetUtcNow().ToUnixTimeSeconds()));

    [Test]
    public async Task Spin_WhenAnotherPodReadsIt_ShouldHaveTheSameTimeLeft()
    {
        var draw = new FixedWheelDraw();
        draw.Queue(1);
        await using var pods = await TwoInstances.StartAsync(_clock, configureServices: services => services.AddSingleton<IWheelDraw>(draw));
        await using var agent = await McpTestClient.ConnectAsAsync(pods.A.Factory, TestUser.Sam);
        var deck = await PresentingSeed.CreateDeckAsync(agent);
        await StoreWheelAsync(pods, deck);
        await using var onA = await PresentationStates.ConnectAsync(pods.A.Factory, TestUser.Sam);
        await using var onB = await PresentationStates.ConnectAsync(pods.B.Factory, TestUser.Sam);
        await onA.JoinAsync(deck, "k-a");
        await onA.UpdateAsync(deck, 2, 0);
        var spun = await onA.UpdateAsync(deck, 2, 1);

        _clock.Advance(TimeSpan.FromSeconds(2));
        var seen = (await onB.JoinAsync(deck, "k-b")).GetProperty("state");

        (Id(spun), Left(spun)).ShouldBe((Id(seen), 5000L));
        Left(seen).ShouldBe(3000L);
        seen.GetProperty("wheel").GetProperty("last").GetProperty("name").GetString().ShouldBe("Noor");
    }

    private static long Id(JsonElement state) => state.GetProperty("wheel").GetProperty("spin").GetProperty("id").GetInt64();

    private static long Left(JsonElement state)
    {
        var clock = state.GetProperty("wheel").GetProperty("spin").GetProperty("clock");
        return clock.GetProperty("closesAt").GetInt64() - clock.GetProperty("now").GetInt64();
    }

    // Makes slide 2 a wheel (no tool is needed for the row itself).
    private static async Task StoreWheelAsync(TwoInstances pods, string deck)
    {
        await using var scope = pods.A.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var slide = await db.Slides.SingleAsync(s => s.DeckId == deck && s.DeletedAt == null && s.Position == 1);
        slide.Layout = "wheel";
        slide.Steps = 1;
        slide.SlotsJson = """{"headline":"Who goes first?","entries":["Ben","Noor","Ploy","Mateo"]}""";
        await db.SaveChangesAsync();
    }
}

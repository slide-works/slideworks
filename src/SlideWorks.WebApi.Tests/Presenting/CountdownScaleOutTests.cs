using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Presenting;

// One countdown as two pods serve it (SW-614 C4): hosts A and B on one database and one Redis prefix (TwoInstances).
[TestFixture]
[CancelAfter(120000)]
public class CountdownScaleOutTests
{
    private readonly FakeTimeProvider _clock = new(DateTimeOffset.FromUnixTimeSeconds(TimeProvider.System.GetUtcNow().ToUnixTimeSeconds()));

    [Test]
    public async Task SetCountdown_WhenOneInstanceStartsAndTheOtherPauses_ShouldShareOneCountdown()
    {
        await using var pods = await TwoInstances.StartAsync(_clock);
        await using var agent = await McpTestClient.ConnectAsAsync(pods.A.Factory, TestUser.Sam);
        var deck = await PresentingSeed.CreateDeckAsync(agent);
        var key = await StoreTimerAsync(pods, deck);
        await using var onA = await PresentationStates.ConnectAsync(pods.A.Factory, TestUser.Sam);
        await using var onB = await PresentationStates.ConnectAsync(pods.B.Factory, TestUser.Sam);
        await onA.JoinAsync(deck, "k-a");
        await onB.JoinAsync(deck, "k-b");
        await onA.UpdateAsync(deck, 2, 0);

        await onA.SetCountdownAsync(deck, "start", key);
        _clock.Advance(TimeSpan.FromSeconds(20));
        var paused = await onB.SetCountdownAsync(deck, "pause", key);
        var seen = await onA.NextAsync();
        while (seen.GetProperty("seq").GetInt64() < paused.GetProperty("seq").GetInt64())
        {
            seen = await onA.NextAsync();
        }

        var countdown = seen.GetProperty("countdown");
        (countdown.GetProperty("state").GetString(), countdown.GetProperty("leftMs").GetInt64()).ShouldBe(("paused", 220_000L));
    }

    [Test]
    public async Task ReportCountdownSound_WhenSaidOnOneInstance_ShouldBeInTheOthersState()
    {
        await using var pods = await TwoInstances.StartAsync(_clock);
        await using var agent = await McpTestClient.ConnectAsAsync(pods.A.Factory, TestUser.Sam);
        var deck = await PresentingSeed.CreateDeckAsync(agent);
        await StoreTimerAsync(pods, deck, chime: true);
        await using var onA = await PresentationStates.ConnectAsync(pods.A.Factory, TestUser.Sam);
        await using var onB = await PresentationStates.ConnectAsync(pods.B.Factory, TestUser.Sam);
        await onA.JoinAsync(deck, "k-a");
        await onB.JoinAsync(deck, "k-b", "audience");
        await onA.UpdateAsync(deck, 2, 0);

        var said = await onB.ReportCountdownSoundAsync(deck, true);
        var seen = await onA.NextAsync();
        while (seen.GetProperty("seq").GetInt64() < said.GetProperty("seq").GetInt64())
        {
            seen = await onA.NextAsync();
        }

        seen.GetProperty("countdown").GetProperty("soundBlocked").GetBoolean().ShouldBeTrue();
    }

    // Writes a manual four-minute timer to slide 2 (no tool sets one) and returns the slide's key.
    private static async Task<string> StoreTimerAsync(TwoInstances pods, string deck, bool chime = false)
    {
        await using var scope = pods.A.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var slide = await db.Slides.SingleAsync(s => s.DeckId == deck && s.DeletedAt == null && s.Position == 1);
        slide.TimerJson = chime ? """{"seconds":240,"start":"manual","chime":true}""" : """{"seconds":240,"start":"manual","chime":false}""";
        await db.SaveChangesAsync();
        return slide.Id.ToString("N");
    }
}

using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Features.Clock;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Clock;

// A deck that can't be announced, because something holds its feed lock, and another whose round is due (SW-11 C1).
[TestFixture]
[CancelAfter(60000)]
public class HungDeckTests : PollTestFixture
{
    private const int LIMIT = 10;

    // The deck of each refresh that started, and of each that ended well.
    private readonly CollectedItems<string> _started = new();

    private readonly CollectedItems<string> _refreshed = new();

    protected override void ConfigurePollServices(IServiceCollection services)
    {
        var registered = services.Last(d => d.ServiceType == typeof(IAudienceRelay));
        services.Remove(registered);
        services.AddSingleton<IAudienceRelay>(provider => new WatchedRelay(
            (IAudienceRelay)ActivatorUtilities.CreateInstance(provider, registered.ImplementationType!), _started, _refreshed));
    }

    [Test]
    public async Task Run_WhenOneDecksFeedLockIsHeld_ShouldCloseTheOtherOnTimeAndAnnounceTheFirstLater()
    {
        var hung = await OpenWithLimitAsync();
        Clock.Advance(TimeSpan.FromSeconds(1));
        var other = await OpenWithLimitAsync();
        var startedAtOpen = Count(_started, other.DeckId);
        var refreshedAtOpen = Count(_refreshed, hung.DeckId);
        var held = await Factory.Services.GetRequiredService<ILiveLocks>().AcquireAsync(LiveKeys.FeedLock(hung.DeckId));
        var hungStarted = Count(_started, hung.DeckId);

        // The hung deck's round is due, 600 ms past its limit.
        Clock.Advance(TimeSpan.FromSeconds(LIMIT - 1) + TimeSpan.FromMilliseconds(600));
        await Bounded.AwaitAsync(_started.WhenAsync(decks => decks.Count(d => d == hung.DeckId) > hungStarted), "The hung deck's announcement");
        // The other's is due a second later, long before the lock's holder gives up.
        Clock.Advance(RoundAnnouncements.Wait);
        await Bounded.AwaitAsync(_started.WhenAsync(decks => decks.Count(d => d == other.DeckId) > startedAtOpen), "The other deck's close");
        var whileHeld = Count(_refreshed, hung.DeckId) - refreshedAtOpen;
        await held.DisposeAsync();
        await Bounded.AwaitAsync(_refreshed.WhenAsync(decks => decks.Count(d => d == hung.DeckId) > refreshedAtOpen), "The hung deck's refresh");

        whileHeld.ShouldBe(0);
    }

    private static int Count(CollectedItems<string> decks, string deckId) => decks.Items.Count(d => d == deckId);

    private async Task<SeededPoll> OpenWithLimitAsync()
    {
        var poll = await SeedPollAsync();
        await Rows.SettingsAsync(poll.SlideId, PollSettings.Default with { Limit = LIMIT });
        (await Client.PostAsync($"/api/decks/{poll.DeckId}/polls/{poll.Slide}/open", null)).EnsureSuccessStatusCode();
        return poll;
    }

    private sealed class WatchedRelay(IAudienceRelay inner, CollectedItems<string> started, CollectedItems<string> refreshed) : IAudienceRelay
    {
        public Task<AudienceState?> CurrentAsync(string deckId, string? language) => inner.CurrentAsync(deckId, language);

        public Task StartedAsync(string deckId) => inner.StartedAsync(deckId);

        public Task EndedAsync(string deckId) => inner.EndedAsync(deckId);

        public async Task RefreshAsync(string deckId)
        {
            started.Add(deckId);
            await inner.RefreshAsync(deckId);
            refreshed.Add(deckId);
        }
    }
}

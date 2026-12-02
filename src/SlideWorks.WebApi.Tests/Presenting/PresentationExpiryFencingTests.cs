using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Realtime.Presenting;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Presenting;

// The 2-hour idle expiry is a CAS-fenced transition (C5: writes under a lease are fenced by the version read). A call whose
// lock lease lapsed after it read an idle state must not expire (delete) what another pod has written since.
[TestFixture]
[CancelAfter(30000)]
public class PresentationExpiryFencingTests : ApiTestFixture
{
    protected override Action<IServiceCollection>? ConfigureTestServices => services
        => services.Decorate<ILiveStore>((_, inner) => new AfterReadLiveStore(inner));

    private AfterReadLiveStore Store => (AfterReadLiveStore)Factory.Services.GetRequiredService<ILiveStore>();

    private IPresentations Registry => Factory.Services.GetRequiredService<IPresentations>();

    [Test]
    public async Task Start_WhenAnotherPodWritesAfterTheStaleRead_ShouldKeepTheNewerState()
    {
        var deck = await OwnDeckAsync();
        await Registry.StartAsync(deck);
        Clock.Advance(Presentations.KEEP_IDLE + TimeSpan.FromMinutes(1));
        var key = LiveKeys.Present(deck);
        Store.Arm(key, async inner =>
        {
            var current = (await inner.GetAsync<JsonObject>(key))!;
            current.Value["slide"] = 5;
            current.Value["idleSince"] = null;
            (await inner.CompareAndSetAsync(key, current.Version, current.Value, LiveKeys.AreaTtl)).ShouldBeTrue();
        });

        await Should.ThrowAsync<LiveUnavailableException>(() => Registry.StartAsync(deck));

        var kept = (await Store.Underneath.GetAsync<JsonObject>(key))!.Value;
        kept["slide"]!.GetValue<int>().ShouldBe(5);
        (kept["ended"]?.GetValue<bool>() ?? false).ShouldBeFalse();
        (await Registry.GetAsync(deck))!.Slide.ShouldBe(5);
        (await Store.Underneath.SetMembersAsync(LiveKeys.PRESENT_DECKS)).ShouldContain(deck);
    }

    [Test]
    public async Task Start_WhenTheStateSatIdlePastTheKeep_ShouldMakeAFreshEpochAndRefreshTheDeckSet()
    {
        var deck = await OwnDeckAsync();
        var first = await Registry.StartAsync(deck);
        Clock.Advance(Presentations.KEEP_IDLE + TimeSpan.FromMinutes(1));

        (await Registry.GetAsync(deck)).ShouldBeNull();
        var second = await Registry.StartAsync(deck);

        second.Epoch.ShouldNotBe(first.Epoch);
        (await Store.Underneath.SetMembersAsync(LiveKeys.PRESENT_DECKS)).ShouldContain(deck);
        (await Registry.GetAsync(deck))!.Epoch.ShouldBe(second.Epoch);
    }

    // The store issues each version from one counter shared by every key, so a write to another key between two writes of a
    // deck's state must not make the second one look stale (it is not: the holder keeps the version the store gave it).
    [Test]
    public async Task Change_WhenOtherKeysAreWrittenBetweenTwoWrites_ShouldNotRefuseTheDecksOwn()
    {
        var deck = await OwnDeckAsync();
        await Registry.StartAsync(deck);

        await Store.Underneath.SetAsync("test:unrelated-1", "x", LiveKeys.AreaTtl);
        await Registry.TalkLengthChangedAsync(deck, 20);
        await Store.Underneath.SetAsync("test:unrelated-2", "y", LiveKeys.AreaTtl);
        await Registry.TalkLengthChangedAsync(deck, 30);

        (await Registry.GetAsync(deck))!.TalkMinutes.ShouldBe(30);
    }

    private async Task<string> OwnDeckAsync()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        return await PresentingSeed.CreateDeckAsync(agent);
    }
}

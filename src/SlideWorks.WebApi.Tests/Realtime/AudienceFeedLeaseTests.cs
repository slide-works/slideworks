using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.LiveState;
using SlideWorks.WebApi.Realtime.Presenting;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Presenting;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Realtime;

// A failing live store must never leave the deck's feed lease held (a held lease is renewed for as long as the process lives).
[TestFixture]
[CancelAfter(60000)]
public class AudienceFeedLeaseTests : ApiTestFixture
{
    private HookedLiveStore _hooks = null!;

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        services.AddSingleton<SettablePresentations>().AddSingleton<IPresentations>(provider => provider.GetRequiredService<SettablePresentations>());
        var original = services.Last(d => d.ServiceType == typeof(ILiveStore));
        services.Remove(original);
        services.AddSingleton(provider =>
        {
            var inner = original.ImplementationFactory?.Invoke(provider) as ILiveStore
                ?? (ILiveStore)ActivatorUtilities.CreateInstance(provider, original.ImplementationType!);
            var (store, hooks) = HookedLiveStore.Wrap(inner);
            _hooks = hooks;
            return store;
        });
    };

    [Test]
    public async Task Refresh_WhenTheCacheCannotBeInvalidated_ShouldReleaseTheFeedLease()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await PresentingSeed.CreateDeckAsync(agent);
        (await Client.PostAsync($"/api/decks/{deck}/live", null)).EnsureSuccessStatusCode();
        _ = Factory.Services.GetRequiredService<ILiveStore>();
        _hooks.Before = (method, args) =>
        {
            if (method == nameof(ILiveStore.CompareAndSetAsync) && args[0]!.ToString()!.EndsWith(":langs", StringComparison.Ordinal))
            {
                throw new LiveUnavailableException("down", null);
            }
        };

        await Should.ThrowAsync<LiveUnavailableException>(() => Factory.Services.GetRequiredService<IAudienceRelay>().RefreshAsync(deck));

        _hooks.Before = null;
        using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(3));
        await using var again = await Factory.Services.GetRequiredService<ILiveLocks>().AcquireAsync(LiveKeys.FeedLock(deck), limit.Token);
    }
}

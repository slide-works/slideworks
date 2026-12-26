using System.Net;
using System.Net.Http.Json;
using System.Reflection;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Templates;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Clock;

// Time passes while an answer is put together, so the clock's now is stamped as its last step. Each test moves the fake
// clock inside a read the request makes after the activity is composed.
[TestFixture]
public class RoundClockSendTests : PollTestFixture
{
    private const int LIMIT_MS = 60_000;

    private static readonly TimeSpan _slow = TimeSpan.FromSeconds(2);

    // Run once, inside the next call of the named method.
    private readonly Dictionary<string, Action> _during = [];

    protected override void ConfigurePollServices(IServiceCollection services)
    {
        FakePollTallies.AddTo(services);
        Wrap<IDeckLooks>(services, nameof(IDeckLooks.ForAsync));
        Wrap<IAudienceRoster>(services, nameof(IAudienceRoster.JoinAsync));
    }

    private FakePollTallies Tallies => Factory.Services.GetRequiredService<FakePollTallies>();

    [Test]
    public async Task Send_WhenThePollViewIsSlowToRead_ShouldCarryTheTimeOfSending()
    {
        var (poll, _) = await LiveWithALimitAsync();
        await using var guest = await GuestClient.ConnectAsync(Factory);
        await guest.Connection.InvokeAsync("JoinAudience", poll.Code);

        var response = await SlowTallyAsync(() => guest.GetPollAsync(poll.Code));

        var view = await response.Content.ReadFromJsonAsync<JsonElement>();
        NowOf(view.GetProperty("activity")).ShouldBe(Clock.GetUtcNow().ToUnixTimeMilliseconds());
    }

    [Test]
    public async Task Send_WhenAStaleAnswersViewIsSlowToRead_ShouldCarryTheTimeOfSending()
    {
        var (poll, _) = await LiveWithALimitAsync();
        await using var guest = await GuestClient.ConnectAsync(Factory);
        await guest.Connection.InvokeAsync("JoinAudience", poll.Code);

        var response = await SlowTallyAsync(() => guest.AnswerAsync(poll.Code, new AnswerRequest(Guid.NewGuid().ToString(), [0], 0)));

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        var stale = await response.Content.ReadFromJsonAsync<JsonElement>();
        NowOf(stale.GetProperty("current").GetProperty("activity")).ShouldBe(Clock.GetUtcNow().ToUnixTimeMilliseconds());
    }

    [Test]
    public async Task Send_WhenTheJoinViewIsSlowToRead_ShouldCarryTheTimeOfSending()
    {
        var (poll, _) = await LiveWithALimitAsync();
        _during[nameof(IDeckLooks.ForAsync)] = () => Clock.Advance(_slow);

        var view = await Client.GetFromJsonAsync<JsonElement>($"/api/join/{poll.Code}");

        _during.ShouldBeEmpty();
        NowOf(view.GetProperty("state").GetProperty("activity")).ShouldBe(Clock.GetUtcNow().ToUnixTimeMilliseconds());
    }

    [Test]
    public async Task Send_WhenJoiningTheRosterIsSlow_ShouldCarryTheTimeOfSending()
    {
        var (poll, _) = await LiveWithALimitAsync();
        await using var guest = await GuestClient.ConnectAsync(Factory);
        _during[nameof(IAudienceRoster.JoinAsync)] = () => Clock.Advance(_slow);

        var state = await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", poll.Code);

        _during.ShouldBeEmpty();
        NowOf(state.GetProperty("activity")).ShouldBe(Clock.GetUtcNow().ToUnixTimeMilliseconds());
    }

    // Makes the request, moving the clock while the request waits for the round's tally.
    private async Task<HttpResponseMessage> SlowTallyAsync(Func<Task<HttpResponseMessage>> request)
    {
        var reading = Tallies.BlockNextRead();
        var response = request();
        await reading;
        Clock.Advance(_slow);
        Tallies.ReleaseRead();
        return await response;
    }

    private async Task<(SeededPoll Poll, Guid Round)> LiveWithALimitAsync()
    {
        var poll = await SeedPollAsync();
        var round = await Rows.RoundAsync(poll.SlideId, poll.SessionId);
        await Rows.LimitAsync(round.Id, LIMIT_MS, Clock.GetUtcNow().AddSeconds(45));
        await RefreshAudienceAsync(poll.DeckId);
        return (poll, round.Id);
    }

    private static long NowOf(JsonElement activity) => activity.GetProperty("clock").GetProperty("now").GetInt64();

    // The app's own service, with a call of one method running what _during holds for it first.
    private void Wrap<T>(IServiceCollection services, string method)
        where T : class
    {
        var registered = services.Single(s => s.ServiceType == typeof(T));
        services.Remove(registered);
        services.Add(new ServiceDescriptor(typeof(T), provider =>
        {
            var real = (T)(registered.ImplementationFactory?.Invoke(provider) ?? ActivatorUtilities.CreateInstance(provider, registered.ImplementationType!));
            var wrapped = DispatchProxy.Create<T, BeforeCall>();
            var proxy = (BeforeCall)(object)wrapped;
            proxy.Real = real;
            proxy.Before = called =>
            {
                if (called == method && _during.Remove(method, out var run))
                {
                    run();
                }
            };
            return wrapped;
        }, registered.Lifetime));
    }

    public class BeforeCall : DispatchProxy
    {
        public object Real { get; set; } = null!;

        public Action<string> Before { get; set; } = null!;

        protected override object? Invoke(MethodInfo? targetMethod, object?[]? args)
        {
            Before(targetMethod!.Name);
            return targetMethod.Invoke(Real, BindingFlags.DoNotWrapExceptions, null, args, null);
        }
    }
}

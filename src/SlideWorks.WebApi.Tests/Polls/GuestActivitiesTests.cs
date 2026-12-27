using System.Threading.Channels;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Polls;

// The sharing of the activity between phones that ask at once. The build itself is stood in by one that is held until the
// test lets it go, and whose question says what it was built for and what was on screen when it read.
[TestFixture]
[CancelAfter(60000)]
public class GuestActivitiesTests : ApiTestFixture
{
    private static readonly Guid _session = Guid.NewGuid();

    protected override Action<IServiceCollection>? ConfigureTestServices => services
        => services.AddSingleton<HeldActivity>().AddScoped<IAudienceActivity>(provider => provider.GetRequiredService<HeldActivity>());

    private HeldActivity Builds => Factory.Services.GetRequiredService<HeldActivity>();

    private GuestActivities Activities => Factory.Services.GetRequiredService<GuestActivities>();

    [Test]
    public async Task Activity_WhenManyAskWhileOneIsBuilding_ShouldBuildOnceMoreForThemAll()
    {
        var first = Activities.ForSessionAsync("many", _session, null);
        var running = await Builds.NextAsync();

        var waiting = Enumerable.Range(0, 100).Select(_ => Activities.ForSessionAsync("many", _session, null)).ToList();
        running.Finish();
        var next = await Builds.NextAsync();
        next.Finish();
        await first;
        var all = await Task.WhenAll(waiting);

        all.ShouldAllBe(activity => ReferenceEquals(activity, all[0]));
        Builds.Started("many").ShouldBe(2);
    }

    [Test]
    public async Task Activity_AskedAfterAChange_ShouldNeverBeTheStateBeforeIt()
    {
        Builds.Show("changed", "before");
        var early = Activities.ForSessionAsync("changed", _session, null);
        var running = await Builds.NextAsync();

        Builds.Show("changed", "after");
        var late = Activities.ForSessionAsync("changed", _session, null);
        running.Finish();
        (await Builds.NextAsync()).Finish();

        (await early)!.Question.ShouldEndWith("before");
        (await late)!.Question.ShouldEndWith("after");
    }

    [Test]
    public async Task Activity_ForAnotherDeckSessionOrLanguage_ShouldNeverBeShared()
    {
        var other = Guid.NewGuid();
        (string Deck, Guid Session, string? Language)[] keys = [("one", _session, null), ("two", _session, null), ("one", other, null), ("one", _session, "th")];

        var asked = keys.Select(key => Activities.ForSessionAsync(key.Deck, key.Session, key.Language)).ToList();
        foreach (var _ in keys)
        {
            (await Builds.NextAsync()).Finish();
        }
        var activities = await Task.WhenAll(asked);

        activities.Select(activity => activity!.Question).ShouldBe(keys.Select(key => $"{key.Deck} {key.Session} {key.Language} "));
    }

    [Test]
    public async Task Activity_WhenABuildFails_ShouldFailOnlyThoseWhoWaitedForIt()
    {
        var first = Activities.ForSessionAsync("failing", _session, null);
        var running = await Builds.NextAsync();
        var second = Activities.ForSessionAsync("failing", _session, null);

        running.Fail();
        (await Builds.NextAsync()).Finish();

        await Should.ThrowAsync<TimeoutException>(() => first);
        (await second).ShouldNotBeNull();
    }

    private sealed class HeldBuild
    {
        private readonly TaskCompletionSource _done = new(TaskCreationOptions.RunContinuationsAsynchronously);

        public Task Done => _done.Task;

        public void Finish() => _done.SetResult();

        public void Fail() => _done.SetException(new TimeoutException("The build failed."));
    }

    private sealed class HeldActivity : IAudienceActivity
    {
        private readonly Lock _gate = new();
        private readonly Dictionary<string, string> _shown = new(StringComparer.Ordinal);
        private readonly List<string> _started = [];
        private readonly Channel<HeldBuild> _builds = Channel.CreateUnbounded<HeldBuild>();

        public void Show(string deckId, string text)
        {
            lock (_gate)
            {
                _shown[deckId] = text;
            }
        }

        public int Started(string deckId)
        {
            lock (_gate)
            {
                return _started.Count(deck => deck == deckId);
            }
        }

        public Task<HeldBuild> NextAsync() => _builds.Reader.ReadAsync(TestContext.CurrentContext.CancellationToken).AsTask();

        public async Task<PollActivity?> ForSessionAsync(string deckId, Guid sessionId, string? language)
        {
            var build = new HeldBuild();
            string shown;
            lock (_gate)
            {
                _started.Add(deckId);
                shown = _shown.GetValueOrDefault(deckId, "");
            }
            await _builds.Writer.WriteAsync(build);
            await build.Done;
            return new PollActivity(null, 1, PollPhase.Draft, $"{deckId} {sessionId} {language} {shown}", [], PollPick.One, null, PollResults.AfterClose, false, null);
        }

        public Task<PollActivity?> ForDeckAsync(string deckId, string? language) => Task.FromResult<PollActivity?>(null);

        public Task<PollActivity?> ForCodeAsync(string code, string? language) => Task.FromResult<PollActivity?>(null);
    }
}

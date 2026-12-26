using Microsoft.Extensions.Time.Testing;
using SlideWorks.WebApi.Features.Clock;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Clock;

// What a deadline source's turn does with its announcements (SW-11 C1).
[TestFixture]
[CancelAfter(60000)]
[FixtureLifeCycle(LifeCycle.InstancePerTestCase)]
public class RoundAnnouncementsTests
{
    private readonly CollectedLogger<RoundAnnouncements> _log = new();
    private readonly FakeTimeProvider _clock = new();
    private readonly CollectedItems<Guid> _told = new();

    private RoundAnnouncements Announcements => new(_log, _clock);

    [Test]
    public async Task Run_WhenTheAnnouncementFailed_ShouldAnnounceItUntilItWorks()
    {
        var announcements = Announcements;
        var round = Guid.NewGuid();
        var failures = 2;
        Task Announce(Guid id)
        {
            _told.Add(id);
            return failures-- > 0 ? Task.FromException(new InvalidOperationException("The store is away.")) : Task.CompletedTask;
        }

        await announcements.RunAsync(Closed(round), Announce);
        for (var turn = 0; turn < 3; turn++)
        {
            _clock.Advance(RoundAnnouncements.Between);
            await announcements.RunAsync(Closed(), Announce);
        }

        _told.Items.ShouldBe([round, round, round]);
    }

    [Test]
    public async Task Run_WhenTurnsComeFasterThanTheSpacing_ShouldNotUseUpTheAttempts()
    {
        var announcements = Announcements;
        var round = Guid.NewGuid();

        await announcements.RunAsync(Closed(round), Fail);
        for (var turn = 0; turn < RoundAnnouncements.MAX_ATTEMPTS + 5; turn++)
        {
            await announcements.RunAsync(Closed(), Fail);
        }
        var atOnce = _told.Items.Count;
        _clock.Advance(RoundAnnouncements.Between - TimeSpan.FromMilliseconds(1));
        await announcements.RunAsync(Closed(), Fail);
        var justBefore = _told.Items.Count;
        _clock.Advance(TimeSpan.FromMilliseconds(1));
        await announcements.RunAsync(Closed(), Fail);

        atOnce.ShouldBe(1);
        justBefore.ShouldBe(1);
        _told.Items.Count.ShouldBe(2);
    }

    [Test]
    public void Between_ShouldStayBelowTheIdleSleep()
    {
        RoundAnnouncements.Between.ShouldBeLessThan(RoundDeadlines.Idle);
    }

    [Test]
    public async Task Run_WhenItNeverWorks_ShouldGiveUpAndSayWhich()
    {
        var announcements = Announcements;
        var round = Guid.NewGuid();

        await announcements.RunAsync(Closed(round), Fail);
        for (var turn = 0; turn < RoundAnnouncements.MAX_ATTEMPTS + 5; turn++)
        {
            _clock.Advance(RoundAnnouncements.Between);
            await announcements.RunAsync(Closed(), Fail);
        }

        _told.Items.Count.ShouldBe(RoundAnnouncements.MAX_ATTEMPTS);
        _log.Messages.Items[^1].ShouldBe($"Gave up announcing that round {round} closed after {RoundAnnouncements.MAX_ATTEMPTS} attempts");
    }

    [Test]
    public async Task Run_WhenOneAnnouncementHangs_ShouldAnnounceTheOthersAndEndAfterTheWait()
    {
        var announcements = Announcements;
        var hanging = Guid.NewGuid();
        var other = Guid.NewGuid();
        var release = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        Task Announce(Guid id)
        {
            _told.Add(id);
            return id == hanging ? release.Task : Task.CompletedTask;
        }

        var turn = announcements.RunAsync(Closed(hanging, other), Announce);
        await Bounded.AwaitAsync(_told.WhenAsync(told => told.Count == 2), "Both announcements");
        var waitedForTheHang = !turn.IsCompleted;
        _clock.Advance(RoundAnnouncements.Wait);
        await Bounded.AwaitAsync(turn, "The end of the turn");
        _clock.Advance(RoundAnnouncements.Between);
        await Bounded.AwaitAsync(announcements.RunAsync(Closed(), Announce), "A turn while it still runs");
        var drained = announcements.DrainAsync();
        var drainedEarly = drained.IsCompleted;
        release.SetResult();
        await Bounded.AwaitAsync(drained, "The hanging announcement");

        waitedForTheHang.ShouldBeTrue();
        drainedEarly.ShouldBeFalse();
        _told.Items.Count(id => id == hanging).ShouldBe(1);
    }

    [Test]
    public async Task Run_WhenARoundClosesAgainDuringItsAnnouncement_ShouldAnnounceItOnceMore()
    {
        var announcements = Announcements;
        var round = Guid.NewGuid();
        var release = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        Task Announce(Guid id)
        {
            _told.Add(id);
            return release.Task;
        }

        var turn = announcements.RunAsync(Closed(round), Announce);
        await Bounded.AwaitAsync(_told.WhenAsync(told => told.Count == 1), "The first announcement");
        _clock.Advance(RoundAnnouncements.Wait);
        await Bounded.AwaitAsync(turn, "The end of the turn");
        await Bounded.AwaitAsync(announcements.RunAsync(Closed(round), Announce), "The turn that closed it again");
        release.SetResult();
        await Bounded.AwaitAsync(announcements.DrainAsync(), "The first announcement ending");
        await announcements.RunAsync(Closed(), Announce);
        await announcements.RunAsync(Closed(), Announce);

        _told.Items.ShouldBe([round, round]);
    }

    private static Func<Task<IReadOnlyCollection<Guid>>> Closed(params Guid[] rounds) => () => Task.FromResult<IReadOnlyCollection<Guid>>(rounds);

    private Task Fail(Guid id)
    {
        _told.Add(id);
        return Task.FromException(new InvalidOperationException("The store is away."));
    }
}

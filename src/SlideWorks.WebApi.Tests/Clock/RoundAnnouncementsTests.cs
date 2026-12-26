using SlideWorks.WebApi.Features.Clock;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Clock;

// What a deadline source does with an announcement that fails (SW-11 C1).
[TestFixture]
public class RoundAnnouncementsTests
{
    private readonly CollectedLogger<RoundAnnouncements> _log = new();

    [Test]
    public async Task Retry_WhenTheAnnouncementFailed_ShouldAnnounceItUntilItWorks()
    {
        var announcements = new RoundAnnouncements(_log);
        var round = Guid.NewGuid();
        var told = new List<Guid>();
        var failures = 2;
        Task Announce(Guid id)
        {
            told.Add(id);
            return failures-- > 0 ? Task.FromException(new InvalidOperationException("The store is away.")) : Task.CompletedTask;
        }

        await announcements.AnnounceAsync(round, Announce);
        await announcements.RetryAsync(Announce);
        await announcements.RetryAsync(Announce);
        await announcements.RetryAsync(Announce);

        told.ShouldBe([round, round, round]);
    }

    [Test]
    public async Task Retry_WhenItNeverWorks_ShouldGiveUpAndSayWhich()
    {
        var announcements = new RoundAnnouncements(_log);
        var round = Guid.NewGuid();
        var attempts = 0;
        Task Announce(Guid id)
        {
            attempts++;
            return Task.FromException(new InvalidOperationException("The store is away."));
        }

        await announcements.AnnounceAsync(round, Announce);
        for (var turn = 0; turn < RoundAnnouncements.MAX_ATTEMPTS + 5; turn++)
        {
            await announcements.RetryAsync(Announce);
        }

        attempts.ShouldBe(RoundAnnouncements.MAX_ATTEMPTS);
        _log.Messages.Items[^1].ShouldBe($"Gave up announcing that round {round} closed after {RoundAnnouncements.MAX_ATTEMPTS} attempts");
    }
}

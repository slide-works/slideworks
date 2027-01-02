using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Results;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.SessionResults;

// The time a talk keeps of its first read (SW-12 K6).
[TestFixture]
public class TalkReadsTests : PollTestFixture
{
    [Test]
    public async Task Mark_WhenCalledTwice_ShouldKeepTheFirstTime()
    {
        var talk = await SeedPollAsync();
        await EndAsync(talk);
        Clock.Advance(TimeSpan.FromHours(1));
        var first = Clock.GetUtcNow();
        await MarkAsync(talk);
        Clock.Advance(TimeSpan.FromDays(1));

        await MarkAsync(talk);

        (await ReadAtAsync(talk)).ShouldBe(first);
    }

    [Test]
    public async Task Mark_WhenTheTalkIsRunning_ShouldRecordNothing()
    {
        var talk = await SeedPollAsync();

        await MarkAsync(talk);
        var whileRunning = await ReadAtAsync(talk);
        await EndAsync(talk);
        await MarkAsync(talk);

        whileRunning.ShouldBeNull();
        (await ReadAtAsync(talk)).ShouldBe(Clock.GetUtcNow());
    }

    [Test]
    public async Task Mark_WhenAnotherTalkHasEndedToo_ShouldRecordOnlyTheOneRead()
    {
        var read = await SeedPollAsync();
        await EndAsync(read);
        var unread = await SeedPollAsync();
        await EndAsync(unread);

        await MarkAsync(read);

        (await ReadAtAsync(read)).ShouldBe(Clock.GetUtcNow());
        (await ReadAtAsync(unread)).ShouldBeNull();
    }

    [Test]
    public async Task Talk_WhenItsResultsAreOpened_ShouldRecordTheRead()
    {
        var talk = await SeedPollAsync();
        await EndAsync(talk);
        Clock.Advance(TimeSpan.FromMinutes(5));

        using var response = await Client.GetAsync($"/api/decks/{talk.DeckId}/results/{talk.SessionId}");

        response.EnsureSuccessStatusCode();
        (await ReadAtAsync(talk)).ShouldBe(Clock.GetUtcNow());
    }

    private async Task EndAsync(SeededPoll talk)
        => (await Client.DeleteAsync($"/api/decks/{talk.DeckId}/live")).EnsureSuccessStatusCode();

    private async Task MarkAsync(SeededPoll talk)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<ITalkReads>().MarkAsync(talk.SessionId, CancellationToken.None);
    }

    private async Task<DateTimeOffset?> ReadAtAsync(SeededPoll talk)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.AudienceSessions.AsNoTracking().Where(s => s.Id == talk.SessionId).Select(s => s.ResultsFirstReadAt).SingleAsync();
    }
}

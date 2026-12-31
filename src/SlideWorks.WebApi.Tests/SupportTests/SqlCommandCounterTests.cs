using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Tests.Support.ApiOnly;

namespace SlideWorks.WebApi.Tests.SupportTests;

[TestFixture]
public class SqlCommandCounterTests : ApiTestFixture
{
    private readonly SqlCommandCounter _counter = new();

    // The app's own background work (RoundDeadlines looks for due rounds as it starts) is counted too, so these tests go by their own query.
    private int OwnReads => _counter.Texts.Count(sql => sql.Contains("\"Decks\"", StringComparison.Ordinal));

    protected override Action<IServiceCollection>? ConfigureTestServices => _counter.AddTo;

    [Test]
    public async Task Count_WhenOneQueryRuns_ShouldBeOneAndKeepItsText()
    {
        _counter.Reset();

        await using (var scope = Factory.Services.CreateAsyncScope())
        {
            await scope.ServiceProvider.GetRequiredService<AppDbContext>().Decks.CountAsync();
        }

        OwnReads.ShouldBe(1);
        _counter.Count.ShouldBeGreaterThanOrEqualTo(1);
    }

    [Test]
    public async Task Reset_WhenCommandsRan_ShouldForgetThem()
    {
        await using (var scope = Factory.Services.CreateAsyncScope())
        {
            await scope.ServiceProvider.GetRequiredService<AppDbContext>().Decks.CountAsync();
        }
        OwnReads.ShouldBeGreaterThan(0);

        _counter.Reset();

        OwnReads.ShouldBe(0);
    }

    [Test]
    public async Task RequestCount_WhenCommandsRunInARequestAndBesideIt_ShouldCountOnlyTheRequests()
    {
        _counter.Reset();
        await using (var scope = Factory.Services.CreateAsyncScope())
        {
            await scope.ServiceProvider.GetRequiredService<AppDbContext>().Decks.CountAsync();
        }
        _counter.RequestCount.ShouldBe(0);

        var response = await Client.GetAsync("/api/decks");

        response.EnsureSuccessStatusCode();
        _counter.RequestCount.ShouldBeGreaterThan(0);
        _counter.RequestCount.ShouldBeLessThan(_counter.Count);
    }

    [Test]
    public async Task RequestCountOf_WhenAnotherRequestRanToo_ShouldCountOnlyThatPath()
    {
        _counter.Reset();
        (await Client.GetAsync("/api/decks")).EnsureSuccessStatusCode();
        var decks = _counter.RequestCountOf("/api/decks");

        (await Client.GetAsync("/api/presentations")).EnsureSuccessStatusCode();

        decks.ShouldBeGreaterThan(0);
        _counter.RequestCountOf("/api/decks").ShouldBe(decks);
        _counter.RequestCountOf("/api/presentations").ShouldBeGreaterThan(0);
    }
}

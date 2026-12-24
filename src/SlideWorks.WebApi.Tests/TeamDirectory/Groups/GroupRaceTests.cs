using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.TeamDirectory.Groups;

// Two writes of one group at once. The second waits for the team directory's lock, so the group ends as it sent it.
[TestFixture]
public class GroupRaceTests : GroupsFixture
{
    private const string LOCK = "team-directory";

    private readonly WriteHold _memberInsert = new(WriteHold.Writes("INSERT", "DirectoryGroupMembers"));
    private readonly SecondTransactionWatch _second = new();
    private readonly AdvisoryLockWatch _locks = new();

    protected override Action<IServiceCollection> ConfigureTestServices
        => services => services.ConfigureAppDbContext(options => options.AddInterceptors(_memberInsert, _second, _locks));

    [TearDown]
    public void LetGo() => _memberInsert.Disarm();

    [Test]
    public async Task Put_WhenTwoArriveAtOnce_ShouldLeaveExactlyTheSecond()
    {
        var group = await CreateAsync("Raced", "seed@team.example");
        _locks.Watch(LOCK);
        _second.Reset();
        _memberInsert.Arm(TestDb.IsPostgres ? _locks.SecondAsked : _second.SecondStarted);

        var first = Scim.PutAsync($"Groups/{Id(group)}", Body(ExternalId(group), "First", "first@team.example"));
        await Bounded.AwaitAsync(_memberInsert.Engaged, "the first PUT's insert", Gate.DefaultLimit);
        var second = Task.Run(() => Scim.PutAsync($"Groups/{Id(group)}", Body(ExternalId(group), "Second", "second@team.example")));
        using var firstAnswer = await first;
        using var secondAnswer = await second;

        firstAnswer.StatusCode.ShouldBe(HttpStatusCode.OK);
        secondAnswer.StatusCode.ShouldBe(HttpStatusCode.OK);
        var stored = await ReadGroupAsync(Id(group));
        Name(stored).ShouldBe("Second");
        Members(stored).ShouldBe(["second@team.example"]);
    }
}

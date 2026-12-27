using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.Sharing.Email;
using SlideWorks.WebApi.Features.Sharing.Lists;
using SlideWorks.WebApi.Features.Sharing.Views;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Sharing.Lists;

// IShareList with a team directory set up, from the fixture's services. No route calls it yet. Teams and grants are seeded
// by row (TeamSeed).
[TestFixture]
public class ShareListTests : ApiTestFixture
{
    private const string OWNER = "sam@team.example";

    private const string CAP = "people: up to 50 people and teams can be on the list";

    private const string GONE = "teams: that team is no longer in Team directory";

    protected override Dictionary<string, string?> ExtraConfig => new(DirectoryOn.Config());

    [Test]
    public async Task CheckAsync_WhenPeopleAndTeamsPassFifty_ShouldRefuse()
    {
        var people = People(49);
        var first = await TeamSeed.GroupAsync(Factory, "Payments");
        var second = await TeamSeed.GroupAsync(Factory, "Platform");

        var refused = await Should.ThrowAsync<BadRequestException>(() => CheckAsync(people, [Team(first), Team(second)]));

        refused.Message.ShouldBe(CAP);
    }

    [Test]
    public async Task CheckAsync_WhenExactlyFiftyBesideDuplicatesAndTheOwner_ShouldPass()
    {
        var people = People(49);
        var team = await TeamSeed.GroupAsync(Factory, "Payments");

        var check = await CheckAsync([.. people, people[0], new(" SAM@team.example ", DeckViewerAccess.Write)], [Team(team), Team(team)]);

        check.People.Count.ShouldBe(49);
        check.People.ShouldNotContain(p => p.Email == OWNER);
        check.Teams.Count.ShouldBe(1);
    }

    [Test]
    public async Task CheckAsync_WhenKeptTeamsAndNewPeoplePassFifty_ShouldRefuse()
    {
        var kept = new ShareTeam(await TeamSeed.GroupAsync(Factory, "Payments"), DeckViewerAccess.Read, 0);

        var refused = await Should.ThrowAsync<BadRequestException>(() => CheckAsync(People(50), teams: null, currentTeams: [kept]));

        refused.Message.ShouldBe(CAP);
    }

    [Test]
    public async Task CheckAsync_WhenMoreTeamsThanAreReadAreSent_ShouldRefuse()
    {
        var team = await TeamSeed.GroupAsync(Factory, "Payments");

        var refused = await Should.ThrowAsync<BadRequestException>(() => CheckAsync([], Enumerable.Repeat(Team(team), 201).ToList()));

        refused.Message.ShouldBe(CAP);
    }

    [Test]
    public async Task CheckAsync_WhenPeopleAreNewAndKept_ShouldNormaliseThemAndAnswerTheNewOnes()
    {
        var check = await CheckAsync(
            [new("  Kept@Team.example", DeckViewerAccess.Write), new("new@team.example", DeckViewerAccess.Read), new("NEW@team.example", DeckViewerAccess.Write)],
            teams: null,
            currentPeople: [new("kept@team.example", DeckViewerAccess.Read), new("dropped@team.example", DeckViewerAccess.Read)]);

        check.People.ShouldBe([new SharePerson("kept@team.example", DeckViewerAccess.Write), new SharePerson("new@team.example", DeckViewerAccess.Read)]);
        check.AddedEmails.ShouldBe(["new@team.example"]);
    }

    [Test]
    public async Task CheckAsync_WhenATeamIsNew_ShouldCountItsMembersNowAndKeepTheCountOfAListedOne()
    {
        var listed = await TeamSeed.GroupAsync(Factory, "Payments", "a@team.example", "b@team.example");
        var added = await TeamSeed.GroupAsync(Factory, "Platform", "a@team.example", "b@team.example", "c@team.example");
        await TeamSeed.RemoveMemberAsync(Factory, added, "c@team.example");

        var check = await CheckAsync([], [Team(listed, DeckViewerAccess.Write), Team(added)], currentTeams: [new(listed, DeckViewerAccess.Read, 7)]);

        check.Teams.ShouldBe([new ShareTeam(listed, DeckViewerAccess.Write, 7), new ShareTeam(added, DeckViewerAccess.Read, 2)]);
    }

    [Test]
    public async Task CheckAsync_WhenTeamsIsNull_ShouldKeepThem()
    {
        var listed = new ShareTeam(await TeamSeed.GroupAsync(Factory, "Payments"), DeckViewerAccess.Write, 4);

        var check = await CheckAsync([], teams: null, currentTeams: [listed]);

        check.Teams.ShouldBe([listed]);
    }

    [Test]
    public async Task CheckAsync_WhenTheSameTeamComesTwice_ShouldTakeTheFirst()
    {
        var team = await TeamSeed.GroupAsync(Factory, "Payments");

        var check = await CheckAsync([], [Team(team, DeckViewerAccess.Write), Team(team, DeckViewerAccess.Read)]);

        check.Teams.ShouldHaveSingleItem().Access.ShouldBe(DeckViewerAccess.Write);
    }

    [Test]
    public async Task CheckAsync_WhenAGoneTeamIsAlreadyListed_ShouldKeepIt()
    {
        var team = await TeamSeed.GroupAsync(Factory, "Payments");
        await TeamSeed.DeleteGroupAsync(Factory, team);

        var check = await CheckAsync([], [Team(team, DeckViewerAccess.Write)], currentTeams: [new(team, DeckViewerAccess.Read, 3)]);

        check.Teams.ShouldBe([new ShareTeam(team, DeckViewerAccess.Write, 3)]);
    }

    [Test]
    public async Task CheckAsync_WhenAGoneTeamIsNew_ShouldRefuseIt()
    {
        var team = await TeamSeed.GroupAsync(Factory, "Payments");
        await TeamSeed.DeleteGroupAsync(Factory, team);

        var refused = await Should.ThrowAsync<BadRequestException>(() => CheckAsync([], [Team(team)]));

        refused.Message.ShouldBe(GONE);
    }

    [TestCase("payments")]
    [TestCase("")]
    [TestCase(null)]
    public async Task CheckAsync_WhenTheIdNamesNoTeam_ShouldRefuseIt(string? id)
    {
        var refused = await Should.ThrowAsync<BadRequestException>(() => CheckAsync([], [Team(id!)]));

        refused.Message.ShouldBe(GONE);
    }

    [Test]
    public async Task CheckAsync_WhenPeopleAreWrong_ShouldRefuseInTodaysWords()
    {
        var tooMany = await Should.ThrowAsync<BadRequestException>(() => CheckAsync(People(51), teams: null));
        var notAnEmail = await Should.ThrowAsync<BadRequestException>(() => CheckAsync([new("sam", DeckViewerAccess.Read)], teams: null));
        var noEntry = await Should.ThrowAsync<BadRequestException>(() => CheckAsync([null!], teams: null));

        tooMany.Message.ShouldBe("people: at most 50 emails");
        notAnEmail.Message.ShouldBe("people: \"sam\" is not an email address");
        noEntry.Message.ShouldBe("people: must be a list of { email, access } with access \"read\" or \"write\"");
    }

    [Test]
    public async Task RowsAsync_WhenTeamsAreLiveAndGone_ShouldCountWhoIsOnThemNow()
    {
        var platform = await TeamSeed.GroupAsync(Factory, "platform", "a@team.example", "b@team.example");
        var gone = await TeamSeed.GroupAsync(Factory, "Payments", "a@team.example");
        await TeamSeed.DeleteGroupAsync(Factory, gone);

        var rows = await WithListAsync(list => list.RowsAsync([], [new(platform, DeckViewerAccess.Write, 5), new(gone, DeckViewerAccess.Read, 1)]));

        rows.Teams.ShouldBe(
        [
            new SharingTeamView(gone, "Payments", "read", 0, 1, true),
            new SharingTeamView(platform, "platform", "write", 2, 5, false),
        ]);
    }

    [Test]
    public async Task RowsAsync_WhenAPersonHasAnAccount_ShouldNameThemInEmailOrder()
    {
        var alex = TestUser.Alex.Email;
        await using (var scope = Factory.Services.CreateAsyncScope())
        {
            await TestPeople.SignInAsync(scope.ServiceProvider, TestUser.Alex);
        }

        var rows = await WithListAsync(list => list.RowsAsync([new("zed@team.example", DeckViewerAccess.Read), new(alex, DeckViewerAccess.Write)], []));

        rows.People.Select(p => (p.Email, p.Name, p.Access)).ShouldBe([(alex, "Alex Chen", "write"), ("zed@team.example", null, "read")]);
        rows.People[0].Avatar.ShouldNotBeNull();
    }

    [TestCase(DeckViewerAccess.Write, DeckViewerAccess.Write)]
    [TestCase(DeckViewerAccess.Write, DeckViewerAccess.Read)]
    [TestCase(DeckViewerAccess.Read, DeckViewerAccess.Read)]
    public async Task ThroughAsync_WhenAnEmailGrantIsAsHigh_ShouldAnswerNull(DeckViewerAccess own, DeckViewerAccess team)
    {
        var email = NewEmail();
        var group = await TeamSeed.GroupAsync(Factory, "Payments", email);
        var playbook = await PlaybookAsync();
        await TeamSeed.PlaybookGrantAsync(Factory, playbook, group, team);
        var before = await ThroughAsync(ShareKind.Playbook, [playbook], email);
        await TeamSeed.PlaybookPersonAsync(Factory, playbook, email, own);

        var after = await ThroughAsync(ShareKind.Playbook, [playbook], email);

        before[playbook].ShouldBe("Payments");
        after.ShouldNotContainKey(playbook);
    }

    [Test]
    public async Task ThroughAsync_WhenManyPagesAreAsked_ShouldNameTheHighestTeamThenTheFirstByName()
    {
        var email = NewEmail();
        var apps = await TeamSeed.GroupAsync(Factory, "apps", email);
        var billing = await TeamSeed.GroupAsync(Factory, "Billing", email);
        var zones = await TeamSeed.GroupAsync(Factory, "Zones", email);
        var higher = await PageAsync();
        var equal = await PageAsync();
        var raised = await PageAsync();
        var removed = await PageAsync();
        await TeamSeed.PageGrantAsync(Factory, higher, apps);
        await TeamSeed.PageGrantAsync(Factory, higher, zones, DeckViewerAccess.Write);
        await TeamSeed.PageGrantAsync(Factory, equal, billing);
        await TeamSeed.PageGrantAsync(Factory, equal, apps);
        await TeamSeed.PageGrantAsync(Factory, raised, apps, DeckViewerAccess.Write);
        await TeamSeed.PagePersonAsync(Factory, raised, email);
        await TeamSeed.PageGrantAsync(Factory, removed, apps);
        await TeamSeed.RemoveMemberAsync(Factory, apps, email);
        var withoutApps = await ThroughAsync(ShareKind.Page, [removed], email);
        await TeamSeed.AddMemberAsync(Factory, apps, email);

        var through = await ThroughAsync(ShareKind.Page, [higher, equal, raised], " " + email.ToUpperInvariant());

        through.OrderBy(t => t.Key).ShouldBe(new Dictionary<string, string> { [higher] = "Zones", [equal] = "apps", [raised] = "apps" }.OrderBy(t => t.Key));
        withoutApps.ShouldBeEmpty();
    }

    [Test]
    public async Task ThroughAsync_WhenADeckIsAsked_ShouldReadTheDecksOwnViewers()
    {
        var email = NewEmail();
        var group = await TeamSeed.GroupAsync(Factory, "Payments", email);
        var teamOnly = await SharingApi.CreateDeckAsync(Client);
        var named = await SharingApi.CreateDeckAsync(Client);
        var kept = await SharingApi.CreateDeckAsync(Client);
        await TeamSeed.DeckGrantAsync(Factory, teamOnly, group);
        await TeamSeed.DeckGrantAsync(Factory, named, group);
        await TeamSeed.DeckGrantAsync(Factory, kept, group);
        await SharingApi.PutOkAsync(Client, teamOnly, "named", NewEmail());
        await SharingApi.PutOkAsync(Client, named, "named", email);

        // A private deck's list gives nobody anything, so no team gets them in to the third.
        var through = await ThroughAsync(ShareKind.Deck, [teamOnly, named, kept], email);

        through.ShouldBe(new Dictionary<string, string> { [teamOnly] = "Payments" });
    }

    private static SharingTeamUpdate Team(string id, DeckViewerAccess access = DeckViewerAccess.Read) => new(id, access);

    private static List<SharingPersonUpdate> People(int count)
        => Enumerable.Range(0, count).Select(i => new SharingPersonUpdate($"p{i}@team.example", DeckViewerAccess.Read)).ToList();

    private static string NewEmail() => $"r-{Guid.NewGuid():N}@recipient.example";

    private Task<string> PlaybookAsync() => PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, $"pb-{Guid.NewGuid():N}"[..12]);

    private Task<string> PageAsync() => PageRowSeed.PageAsync(Factory, TestUser.Sam, $"pg-{Guid.NewGuid():N}"[..12]);

    private Task<ShareListCheck> CheckAsync(
        IReadOnlyList<SharingPersonUpdate> people,
        IReadOnlyList<SharingTeamUpdate>? teams,
        IReadOnlyList<SharePerson>? currentPeople = null,
        IReadOnlyList<ShareTeam>? currentTeams = null)
        => WithListAsync(list => list.CheckAsync(people, teams, OWNER, currentPeople ?? [], currentTeams ?? []));

    private Task<IReadOnlyDictionary<string, string>> ThroughAsync(ShareKind kind, IReadOnlyList<string> ids, string email)
        => WithListAsync(list => list.ThroughAsync(kind, ids, email));

    private async Task<T> WithListAsync<T>(Func<IShareList, Task<T>> call)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await call(scope.ServiceProvider.GetRequiredService<IShareList>());
    }
}

using System.Net;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.Sharing.Limits;
using SlideWorks.WebApi.Features.Sharing.Sources;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Sharing;

// What IDeckSources answers about a deck and its parent (SW-1922 C2). The routes that show a reach come with later tasks,
// so these ask the service, over decks made and shared through the public routes and put inside by row (FamilySeed).
[TestFixture]
[CancelAfter(60000)]
public class DeckReachTests : ApiTestFixture
{
    // Every test names new people, and Sam owns most of the decks, so the sharing limits are raised out of the way.
    protected override Dictionary<string, string?> ExtraConfig => new(DirectoryOn.Config())
    {
        [SharingLimits.NEW_PER_HOUR_KEY] = "1000",
        [SharingLimits.NEW_PER_DAY_KEY] = "1000",
    };

    [Test]
    public async Task Reach_WhenThereIsNoParent_ShouldBeTheDecksOwnListsEvenAtPrivate()
    {
        var ana = TestUser.NewApproved();
        var team = await TeamSeed.GroupAsync(Factory, "Payments", ana.Email);
        var deleted = await TeamSeed.GroupAsync(Factory, "Old", ana.Email);
        var removed = await TeamSeed.GroupAsync(Factory, "Platform", ana.Email);
        var deck = await DeckAsync(TestUser.Sam, "private", (ana.Email, "write"));
        await TeamSeed.DeckGrantAsync(Factory, deck, team);
        await TeamSeed.DeckGrantAsync(Factory, deck, deleted);
        await TeamSeed.DeckGrantAsync(Factory, deck, removed);
        await TeamSeed.DeleteGroupAsync(Factory, deleted);
        await TeamSeed.RemoveDeckGrantAsync(Factory, deck, removed);

        var reach = await ReachAsync(deck);

        reach.Level.ShouldBe(DeckSharing.Private);
        reach.People.ShouldBe(People((ana.Email, DeckViewerAccess.Write)), ignoreOrder: true);
        reach.Teams.Keys.ShouldBe([team]);
        reach.ToSummary().ViewerCount.ShouldBe(1);
        reach.ToSummary().TeamCount.ShouldBe(1);
    }

    [Test]
    public async Task Reach_WhenBothSourcesAreOpen_ShouldJoinThemOnceWithTheHigherAccess()
    {
        var ana = TestUser.NewApproved();
        var ben = TestUser.NewApproved();
        var cy = TestUser.NewApproved();
        var team = await TeamSeed.GroupAsync(Factory, "Payments", ana.Email);
        var parent = await DeckAsync(TestUser.Sam, "named", (ana.Email, "write"), (ben.Email, "read"));
        var inside = await DeckAsync(TestUser.Sam, "named", (ana.Email, "read"), (cy.Email, "read"));
        await TeamSeed.DeckGrantAsync(Factory, parent, team);
        await TeamSeed.DeckGrantAsync(Factory, inside, team, DeckViewerAccess.Write);
        await FamilySeed.PutInsideAsync(Factory, inside, parent);

        var reach = await ReachAsync(inside);

        reach.Level.ShouldBe(DeckSharing.Named);
        reach.People.ShouldBe(People((ana.Email, DeckViewerAccess.Write), (ben.Email, DeckViewerAccess.Read), (cy.Email, DeckViewerAccess.Read)), ignoreOrder: true);
        reach.Teams.ShouldHaveSingleItem().ShouldBe(new(team, DeckViewerAccess.Write));
    }

    [TestCase("private", "link", DeckSharing.Link)]
    [TestCase("link", "private", DeckSharing.Link)]
    [TestCase("private", "named", DeckSharing.Named)]
    [TestCase("named", "private", DeckSharing.Named)]
    public async Task Reach_WhenOneSourceIsPrivate_ShouldTakeTheOthersListsOnly(string deckLevel, string parentLevel, DeckSharing level)
    {
        var onDeck = TestUser.NewApproved();
        var onParent = TestUser.NewApproved();
        var parent = await DeckAsync(TestUser.Sam, parentLevel, (onParent.Email, "read"));
        var inside = await DeckAsync(TestUser.Sam, deckLevel, (onDeck.Email, "read"));
        await FamilySeed.PutInsideAsync(Factory, inside, parent);

        var reach = await ReachAsync(inside);

        reach.Level.ShouldBe(level);
        reach.People.Keys.ShouldBe([deckLevel == "private" ? onParent.Email : onDeck.Email]);
    }

    [Test]
    public async Task Reach_WhenTheParentIsForeign_ShouldCountItsOwnerAndLeaveOutTheDecksOwn()
    {
        var owner = TestUser.NewApproved();
        var ana = TestUser.NewApproved();
        var parent = await DeckAsync(TestUser.Sam, "named", (owner.Email, "write"), (ana.Email, "read"));
        var inside = await DeckAsync(owner, "private");
        await FamilySeed.PutInsideAsync(Factory, inside, parent);

        var reach = await ReachAsync(inside);
        var through = await ThroughAsync(inside);

        var expected = People((TestUser.Sam.Email, DeckViewerAccess.Write), (ana.Email, DeckViewerAccess.Read));
        reach.Level.ShouldBe(DeckSharing.Named);
        reach.People.ShouldBe(expected, ignoreOrder: true);
        through.ShouldNotBeNull().People.ShouldBe(expected, ignoreOrder: true);
    }

    [Test]
    public async Task Reach_WhenAForeignParentAndTheDeckArePrivate_ShouldOpenToTheParentsOwnerAlone()
    {
        var owner = TestUser.NewApproved();
        var parent = await DeckAsync(TestUser.Sam, "private", (TestUser.NewApproved().Email, "write"));
        var inside = await DeckAsync(owner, "private", (TestUser.NewApproved().Email, "write"));
        await FamilySeed.PutInsideAsync(Factory, inside, parent);

        var reach = await ReachAsync(inside);
        var through = await ThroughAsync(inside);

        reach.Level.ShouldBe(DeckSharing.Named);
        reach.People.ShouldBe(People((TestUser.Sam.Email, DeckViewerAccess.Write)));
        through.ShouldNotBeNull().Level.ShouldBe(DeckSharing.Named);
        through.People.ShouldBe(People((TestUser.Sam.Email, DeckViewerAccess.Write)));
    }

    [TestCase("private", false)]
    [TestCase("named", false)]
    [TestCase("link", true)]
    public async Task ThroughParent_WhenTheParentNamesNobody_ShouldAnswerOnlyForALink(string parentLevel, bool gives)
    {
        var parent = await DeckAsync(TestUser.Sam, parentLevel);
        var inside = await DeckAsync(TestUser.Sam, "private");
        await FamilySeed.PutInsideAsync(Factory, inside, parent);

        var through = await ThroughAsync(inside);

        (through is not null).ShouldBe(gives);
    }

    [Test]
    public async Task ThroughParent_WhenThereIsNoLiveParent_ShouldAnswerNull()
    {
        var parent = await DeckAsync(TestUser.Sam, "link");
        var inside = await DeckAsync(TestUser.Sam, "link");

        (await ThroughAsync(inside)).ShouldBeNull();
        (await ThroughAsync("nosuchdeck00")).ShouldBeNull();
        (await ThroughAsync(parent)).ShouldBeNull();
    }

    [Test]
    public async Task Reach_WhenADeckIsUnknown_ShouldLeaveItOut()
    {
        var deck = await DeckAsync(TestUser.Sam, "private");
        await using var scope = Factory.Services.CreateAsyncScope();

        var reaches = await scope.ServiceProvider.GetRequiredService<IDeckSources>().ReachAsync([deck, "nosuchdeck00"]);

        reaches.Keys.ShouldBe([deck]);
    }

    // The email's access, the team's, the higher of the two, and whether the team's name is given.
    [TestCase("read", "read", DeckViewerAccess.Read, false)]
    [TestCase("write", "write", DeckViewerAccess.Write, false)]
    [TestCase("write", "read", DeckViewerAccess.Write, false)]
    [TestCase("read", "write", DeckViewerAccess.Write, true)]
    [TestCase(null, "read", DeckViewerAccess.Read, true)]
    public async Task NamedTo_WhenEmailAndTeamGiveTheSame_ShouldNotNameTheTeam(string? email, string team, DeckViewerAccess access, bool through)
    {
        var ana = TestUser.NewApproved();
        var deck = await DeckAsync(TestUser.Sam, "named", email is null ? [] : [(ana.Email, email)]);
        var group = await TeamSeed.GroupAsync(Factory, "Payments", ana.Email);
        await TeamSeed.DeckGrantAsync(Factory, deck, group, Enum.Parse<DeckViewerAccess>(team, ignoreCase: true));

        var named = await NamedToAsync(ana.Email);

        named.ShouldHaveSingleItem().ShouldBe(new(deck, new NamedGrant(access, through ? "Payments" : null)));
    }

    [Test]
    public async Task NamedTo_WhenTheParentNamesMe_ShouldGiveTheDecksInsideWithTheBestAccess()
    {
        var ana = TestUser.NewApproved();
        var parent = await DeckAsync(TestUser.Sam, "named", (ana.Email, "read"));
        var inside = await DeckAsync(TestUser.Sam, "private");
        var better = await DeckAsync(TestUser.Sam, "named");
        await TeamSeed.DeckGrantAsync(Factory, better, await TeamSeed.GroupAsync(Factory, "Platform", ana.Email), DeckViewerAccess.Write);
        await FamilySeed.PutInsideAsync(Factory, inside, parent);
        await FamilySeed.PutInsideAsync(Factory, better, parent);

        var named = await NamedToAsync(ana.Email);

        named.Count.ShouldBe(3);
        named[parent].ShouldBe(new NamedGrant(DeckViewerAccess.Read, null));
        named[inside].ShouldBe(new NamedGrant(DeckViewerAccess.Read, null));
        named[better].ShouldBe(new NamedGrant(DeckViewerAccess.Write, "Platform"));
    }

    [Test]
    public async Task NamedTo_WhenOnlyAPrivateSourceOrALinkWouldGiveIt_ShouldGiveNothing()
    {
        var ana = TestUser.NewApproved();
        var team = await TeamSeed.GroupAsync(Factory, "Payments", ana.Email);
        var parent = await DeckAsync(TestUser.Sam, "private", (ana.Email, "write"));
        var inside = await DeckAsync(TestUser.Sam, "private", (ana.Email, "write"));
        await TeamSeed.DeckGrantAsync(Factory, parent, team, DeckViewerAccess.Write);
        await FamilySeed.PutInsideAsync(Factory, inside, parent);
        var linkParent = await DeckAsync(TestUser.Sam, "link");
        var linkInside = await DeckAsync(TestUser.Sam, "private");
        await FamilySeed.PutInsideAsync(Factory, linkInside, linkParent);
        // Named on one deck inside: that one is mine to see, and nothing else of its family.
        var familyParent = await DeckAsync(TestUser.Sam, "private");
        var alone = await DeckAsync(TestUser.Sam, "named", (ana.Email, "read"));
        var sibling = await DeckAsync(TestUser.Sam, "private");
        await FamilySeed.PutInsideAsync(Factory, alone, familyParent);
        await FamilySeed.PutInsideAsync(Factory, sibling, familyParent);

        var named = await NamedToAsync(ana.Email);

        named.Keys.ShouldBe([alone]);
    }

    [Test]
    public async Task NamedTo_WhenIOwnTheParent_ShouldGiveMeTheForeignDecksInside()
    {
        var parentOwner = TestUser.NewApproved();
        var deckOwner = TestUser.NewApproved();
        var parent = await DeckAsync(parentOwner, "private");
        var foreign = await DeckAsync(deckOwner, "private");
        var own = await DeckAsync(parentOwner, "private");
        await FamilySeed.PutInsideAsync(Factory, foreign, parent);
        await FamilySeed.PutInsideAsync(Factory, own, parent);

        var mine = await NamedToAsync(parentOwner.Email);
        var theirs = await NamedToAsync(deckOwner.Email);

        mine.ShouldHaveSingleItem().ShouldBe(new(foreign, new NamedGrant(DeckViewerAccess.Write, null)));
        theirs.ShouldBeEmpty();
    }

    [Test]
    public async Task NamedTo_WhenTheDeckIsInTrashOrItsParentIs_ShouldGiveNothingThroughIt()
    {
        var ana = TestUser.NewApproved();
        var parent = await DeckAsync(TestUser.Sam, "named", (ana.Email, "read"));
        var inside = await DeckAsync(TestUser.Sam, "private");
        using var deleted = await Client.SendAsync(new HttpRequestMessage(HttpMethod.Delete, $"/api/decks/{parent}")
        {
            Content = System.Net.Http.Json.JsonContent.Create(new { confirmed = true }),
        });
        await FamilySeed.PutInsideAsync(Factory, inside, parent);

        var named = await NamedToAsync(ana.Email);

        deleted.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        named.ShouldBeEmpty();
        (await ThroughAsync(inside)).ShouldBeNull();
    }

    // The player asks about one deck and the lists ask about all of them; both answer every family the same.
    [Test]
    public async Task IsNamedTo_WhenAskedOfEachDeckOfTheFamilies_ShouldAgreeWithNamedTo()
    {
        var ana = TestUser.NewApproved();
        var other = TestUser.NewApproved();
        var team = await TeamSeed.GroupAsync(Factory, "Payments", ana.Email);
        var decks = new Dictionary<string, string>(StringComparer.Ordinal);
        async Task<string> Add(string name, TestUser owner, string level, string? parent = null, bool namesAna = false, bool namesTeam = false)
        {
            var deck = await DeckAsync(owner, level, namesAna ? [(ana.Email, "read")] : []);
            if (namesTeam)
            {
                await TeamSeed.DeckGrantAsync(Factory, deck, team);
            }
            if (parent is not null)
            {
                await FamilySeed.PutInsideAsync(Factory, deck, decks[parent]);
            }
            decks.Add(name, deck);
            return deck;
        }
        await Add("named", other, "named", namesAna: true);
        await Add("inside named", other, "private", "named");
        await Add("by team", other, "named", namesTeam: true);
        await Add("inside by team", other, "private", "by team");
        await Add("private", other, "private", namesAna: true, namesTeam: true);
        await Add("inside private", other, "private", "private", namesAna: true);
        await Add("link", other, "link");
        await Add("inside link", other, "private", "link");
        await Add("unshared", other, "private");
        await Add("named inside", other, "named", "unshared", namesAna: true);
        await Add("sibling", other, "private", "unshared");
        await Add("mine", ana, "private");
        await Add("foreign inside mine", other, "private", "mine");
        await Add("my own inside mine", ana, "private", "mine");
        await Add("my deck inside theirs", ana, "private", "named");

        var all = await NamedToAsync(ana.Email);
        var one = new List<string>();
        await using (var scope = Factory.Services.CreateAsyncScope())
        {
            var sources = scope.ServiceProvider.GetRequiredService<IDeckSources>();
            foreach (var (name, deck) in decks)
            {
                if (await sources.IsNamedToAsync(deck, ana.Email))
                {
                    one.Add(name);
                }
            }
        }

        string[] expected = ["named", "inside named", "by team", "inside by team", "named inside", "foreign inside mine"];
        decks.Where(d => all.ContainsKey(d.Value)).Select(d => d.Key).ShouldBe(expected, ignoreOrder: true);
        one.ShouldBe(expected, ignoreOrder: true);
    }

    // Each row is one clause of C2. A reach is written "level name:access ...", a team's name starting with "@".
    [TestCase("link", "named a:read", true, TestName = "GivesMoreThan_WhenTheLinkIsNew")]
    [TestCase("link", "link", false, TestName = "GivesMoreThan_WhenTheLinkWasThere")]
    [TestCase("named a:write", "named a:read", true, TestName = "GivesMoreThan_WhenAPersonGetsWrite")]
    [TestCase("named @t:write", "named @t:read", true, TestName = "GivesMoreThan_WhenATeamGetsWrite")]
    [TestCase("link a:write", "link", true, TestName = "GivesMoreThan_WhenANewPersonGetsWriteOnALinkDeck")]
    [TestCase("named a:read", "private", true, TestName = "GivesMoreThan_WhenAPersonGetsRead")]
    [TestCase("named @t:read", "private", true, TestName = "GivesMoreThan_WhenATeamGetsRead")]
    [TestCase("named a:read b:read", "named a:read", true, TestName = "GivesMoreThan_WhenOneMorePersonGetsRead")]
    [TestCase("link a:read", "link", false, TestName = "GivesMoreThan_WhenReadIsGivenAndTheLinkAlreadyRead")]
    [TestCase("named a:read", "link", false, TestName = "GivesMoreThan_WhenTheLinkGoesAndNobodyGainsWrite")]
    [TestCase("named a:read", "private a:write", true, TestName = "GivesMoreThan_WhenAKeptListAtPrivateStartsToCount")]
    [TestCase("private a:write", "private", false, TestName = "GivesMoreThan_WhenItStaysPrivate")]
    [TestCase("named a:read", "named a:write", false, TestName = "GivesMoreThan_WhenAccessGoesDown")]
    [TestCase("named a:write @t:read", "named a:write @t:read", false, TestName = "GivesMoreThan_WhenNothingChanges")]
    public void GivesMoreThan_ShouldFollowEachClause(string after, string before, bool expected)
    {
        Parse(after).GivesMoreThan(Parse(before)).ShouldBe(expected);
    }

    private static DeckReach Parse(string text)
    {
        var parts = text.Split(' ');
        var entries = parts.Skip(1).Select(p => p.Split(':'))
            .Select(p => new KeyValuePair<string, DeckViewerAccess>(p[0], Enum.Parse<DeckViewerAccess>(p[1], ignoreCase: true)))
            .ToList();
        return new DeckReach(
            Enum.Parse<DeckSharing>(parts[0], ignoreCase: true),
            entries.Where(e => !e.Key.StartsWith('@')).ToDictionary(),
            entries.Where(e => e.Key.StartsWith('@')).ToDictionary());
    }

    private static Dictionary<string, DeckViewerAccess> People(params (string Email, DeckViewerAccess Access)[] people)
        => people.ToDictionary(p => p.Email, p => p.Access, StringComparer.Ordinal);

    private async Task<DeckReach> ReachAsync(string deck)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return (await scope.ServiceProvider.GetRequiredService<IDeckSources>().ReachAsync([deck]))[deck];
    }

    private async Task<DeckReach?> ThroughAsync(string deck)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<IDeckSources>().ThroughParentAsync(deck);
    }

    private async Task<IReadOnlyDictionary<string, NamedGrant>> NamedToAsync(string email)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<IDeckSources>().NamedToAsync(email);
    }

    private async Task<string> DeckAsync(TestUser owner, string level, params (string Email, string Access)[] people)
    {
        using var client = ClientFor(owner);
        var deck = await SharingApi.CreateDeckAsync(client);
        using var response = await SharingApi.PutAsync(client, deck, new { level, people = people.Select(p => new { email = p.Email, access = p.Access }).ToArray() });
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return deck;
    }
}

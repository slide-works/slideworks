using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Sharing.Limits;
using SlideWorks.WebApi.Features.Sharing.Sources;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.ApiOnly;

namespace SlideWorks.WebApi.Tests.Decks;

// SW-1922 C3 and C8: what the library, the deck page, list_decks and get_deck say of a deck inside another, to each kind of
// person. Each test makes its own people and decks, shares them through the sharing PUT and puts them inside by row
// (FamilySeed).
[TestFixture]
[CancelAfter(120000)]
public class FamilyLibraryTests : ApiTestFixture
{
    private readonly SqlCommandCounter _counter = new();

    // Run once, between a read of the rows and the read of who they are open to.
    private Func<Task>? _beforeReach;

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        _counter.AddTo(services);
        services.Remove(services.Single(d => d.ServiceType == typeof(IDeckSources)));
        services.AddScoped<IDeckSources>(provider => new HookedDeckSources(
            ActivatorUtilities.CreateInstance<DeckSources>(provider), () => Interlocked.Exchange(ref _beforeReach, null)));
    };

    // Every test names new people, so the sharing limits are raised out of the way.
    protected override Dictionary<string, string?> ExtraConfig => new(DirectoryOn.Config())
    {
        [SharingLimits.NEW_PER_HOUR_KEY] = "1000",
        [SharingLimits.NEW_PER_DAY_KEY] = "1000",
    };

    [Test]
    public async Task Library_WhenAParentIsShared_ShouldListItsDecksUnderSharedWithMe()
    {
        var (owner, ana) = (TestUser.NewApproved(), TestUser.NewApproved());
        var parent = await DeckAsync(owner, "Series");
        var inside = await DeckAsync(owner, "Part two");
        await ShareAsync(owner, parent, "named", (ana, "read"));
        await FamilySeed.PutInsideAsync(Factory, inside, parent);
        await LibraryAsync(ana);
        await FamilySeed.PlaceAsync(Factory, ana, inside, await FamilySeed.FolderAsync(Factory, ana, "Reading"), pinned: true);

        var library = await LibraryAsync(ana);

        var row = Shared(library, inside);
        Sits(row).ShouldBe((parent, null, true));
        row.GetProperty("access").GetString().ShouldBe("read");
        row.GetProperty("through").GetString().ShouldBeNull();
        row.GetProperty("canTakeOut").GetBoolean().ShouldBeFalse();
        Sits(Shared(library, parent)).ShouldBe((null, null, false));
    }

    [Test]
    public async Task Library_WhenOnlyADeckInsideIsShared_ShouldNotSayItHasAParent()
    {
        var (owner, ana) = (TestUser.NewApproved(), TestUser.NewApproved());
        var parent = await DeckAsync(owner, "Unannounced series");
        var inside = await DeckAsync(owner, "Public part");
        await ShareAsync(owner, inside, "named", (ana, "read"));
        await FamilySeed.PutInsideAsync(Factory, inside, parent);

        var body = (await LibraryAsync(ana)).GetRawText();

        body.ShouldContain(inside);
        body.ShouldNotContain(parent);
        body.ShouldNotContain("Unannounced series");
    }

    [TestCase(false)]
    [TestCase(true)]
    public async Task Answers_WhenTheDeckGoesIntoASharedParent_ShouldNotChangeForSomeoneWithOnlyThatDeck(bool foreignParent)
    {
        var owner = TestUser.NewApproved();
        var parentOwner = foreignParent ? TestUser.NewApproved() : owner;
        var (editor, viewer) = (TestUser.NewApproved(), TestUser.NewApproved());
        var (ben, cleo) = (TestUser.NewApproved(), TestUser.NewApproved());
        var parent = await DeckAsync(parentOwner, "Unannounced series");
        var inside = await DeckAsync(owner, "Public part");
        await ShareAsync(owner, inside, "named", (editor, "write"), (viewer, "read"));
        await ShareAsync(parentOwner, parent, "named", (ben, "write"), (cleo, "read"));
        await TeamSeed.DeckGrantAsync(Factory, parent, await TeamSeed.GroupAsync(Factory, "Payments", ben.Email));
        await using var editorAgent = await McpTestClient.ConnectAsAsync(Factory, editor);
        await using var viewerAgent = await McpTestClient.ConnectAsAsync(Factory, viewer);
        await FamilySeed.PlaceAsync(Factory, editor, inside, await FamilySeed.FolderAsync(Factory, editor, "Reading"), pinned: true);
        var ownerBefore = Sharing(Own(await LibraryAsync(owner), inside));

        var editorBefore = await EverythingAsync(editor, editorAgent, inside);
        var viewerBefore = await ListsAsync(viewer, viewerAgent);
        await FamilySeed.PutInsideAsync(Factory, inside, parent);
        var editorAfter = await EverythingAsync(editor, editorAgent, inside);
        var viewerAfter = await ListsAsync(viewer, viewerAgent);

        // The move did change what the owner is told, so the answers below had something to give away.
        Sharing(Own(await LibraryAsync(owner), inside)).ShouldNotBe(ownerBefore);
        editorBefore.ShouldAllBe(answer => answer.Contains(inside));
        editorAfter.ShouldBe(editorBefore);
        // Someone who can edit the deck and doesn't own it is never told of a hidden parent.
        editorAfter.Skip(1).ShouldAllBe(answer => !answer.Contains("\"hidden_parent\":true"));
        editorAfter[1].ShouldContain("\"hidden_parent\":false");
        viewerBefore.ShouldAllBe(answer => answer.Contains(inside));
        viewerAfter.ShouldBe(viewerBefore);
    }

    [Test]
    public async Task Library_WhenTheParentIsShared_ShouldShowItsSharingOnTheDecksInside()
    {
        var (owner, ana, ben) = (TestUser.NewApproved(), TestUser.NewApproved(), TestUser.NewApproved());
        var parent = await DeckAsync(owner, "Series");
        var inside = await DeckAsync(owner, "Part two");
        await ShareAsync(owner, parent, "named", (ana, "write"), (ben, "read"));
        await TeamSeed.DeckGrantAsync(Factory, parent, await TeamSeed.GroupAsync(Factory, "Payments"));
        await FamilySeed.PutInsideAsync(Factory, inside, parent);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, ana);

        Sharing(Own(await LibraryAsync(owner), inside)).ShouldBe(("named", 2, 1));
        Sharing(Shared(await LibraryAsync(ana), inside)).ShouldBe(("named", 2, 1));
        foreach (var person in new[] { owner, ana })
        {
            var sharing = (await PageAsync(person, inside)).GetProperty("sharing");
            (sharing.GetProperty("level").GetString(), sharing.GetProperty("viewerCount").GetInt32(), sharing.GetProperty("teamCount").GetInt32())
                .ShouldBe(("named", 2, 1));
        }
        Listed(await ListDecksAsync(agent), inside).GetProperty("sharing").GetString().ShouldBe("named");
        (await GetDeckAsync(agent, inside)).GetProperty("sharing").GetString().ShouldBe("named");
        (await GetDeckAsync(agent, inside, "summary")).GetProperty("sharing").GetString().ShouldBe("named");
    }

    [Test]
    public async Task Library_WhenAPersonIsOnBothLists_ShouldCountThemOnce()
    {
        var (owner, ana, ben) = (TestUser.NewApproved(), TestUser.NewApproved(), TestUser.NewApproved());
        var parent = await DeckAsync(owner, "Series");
        var inside = await DeckAsync(owner, "Part two");
        var team = await TeamSeed.GroupAsync(Factory, "Payments");
        await ShareAsync(owner, parent, "named", (ana, "read"), (ben, "read"));
        await ShareAsync(owner, inside, "named", (ana, "write"));
        await TeamSeed.DeckGrantAsync(Factory, parent, team);
        await TeamSeed.DeckGrantAsync(Factory, inside, team);
        await FamilySeed.PutInsideAsync(Factory, inside, parent);

        Sharing(Own(await LibraryAsync(owner), inside)).ShouldBe(("named", 2, 1));
        var row = Shared(await LibraryAsync(ana), inside);
        Sharing(row).ShouldBe(("named", 2, 1));
        row.GetProperty("access").GetString().ShouldBe("write");
    }

    [Test]
    public async Task Library_WhenTheParentIsOnlyOpenByLink_ShouldNotSayTheDeckHasOne()
    {
        var (owner, ana, holder) = (TestUser.NewApproved(), TestUser.NewApproved(), TestUser.NewApproved());
        var parent = await DeckAsync(owner, "Open series");
        var inside = await DeckAsync(owner, "Part two");
        await ShareAsync(owner, parent, "link");
        await ShareAsync(owner, inside, "named", (ana, "read"));
        await FamilySeed.PutInsideAsync(Factory, inside, parent);

        var library = await LibraryAsync(ana);

        Sits(Shared(library, inside)).ShouldBe((null, null, false));
        // Anyone with the link can open it now, so it says so.
        Sharing(Shared(library, inside)).ShouldBe(("link", 1, 0));
        library.GetRawText().ShouldNotContain(parent);
        var held = (await LibraryAsync(holder)).GetRawText();
        held.ShouldNotContain(inside);
        held.ShouldNotContain(parent);
    }

    [Test]
    public async Task Library_WhenIAmNamedOnAParentSharedByLink_ShouldListItsDecks()
    {
        var (owner, ana) = (TestUser.NewApproved(), TestUser.NewApproved());
        var parent = await DeckAsync(owner, "Open series");
        var inside = await DeckAsync(owner, "Part two");
        await ShareAsync(owner, parent, "link", (ana, "read"));
        await FamilySeed.PutInsideAsync(Factory, inside, parent);

        var row = Shared(await LibraryAsync(ana), inside);

        row.GetProperty("parentId").GetString().ShouldBe(parent);
        Sharing(row).ShouldBe(("link", 1, 0));
    }

    [Test]
    public async Task Library_WhenATeamHasTheParentAndMyEmailTheDeck_ShouldGiveTheHigherThroughTheTeam()
    {
        var (owner, ana) = (TestUser.NewApproved(), TestUser.NewApproved());
        var parent = await DeckAsync(owner, "Series");
        var inside = await DeckAsync(owner, "Part two");
        await ShareAsync(owner, parent, "named");
        await ShareAsync(owner, inside, "named", (ana, "read"));
        var team = await TeamSeed.GroupAsync(Factory, "Payments", ana.Email);
        await TeamSeed.DeckGrantAsync(Factory, parent, team, SlideWorks.WebApi.Features.Sharing.DeckViewerAccess.Write);
        await FamilySeed.PutInsideAsync(Factory, inside, parent);

        var row = Shared(await LibraryAsync(ana), inside);

        row.GetProperty("parentId").GetString().ShouldBe(parent);
        row.GetProperty("access").GetString().ShouldBe("write");
        row.GetProperty("through").GetString().ShouldBe("Payments");
        Sharing(row).ShouldBe(("named", 1, 1));
    }

    [Test]
    public async Task Library_WhenSomeonePutsADeckInMyParent_ShouldOfferToTakeItOut()
    {
        var (owner, alex) = (TestUser.NewApproved(), TestUser.NewApproved());
        var parent = await DeckAsync(owner, "My series");
        var theirs = await DeckAsync(alex, "Alex's part");
        await FamilySeed.PutInsideAsync(Factory, theirs, parent);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, owner);

        var library = await LibraryAsync(owner);

        var row = Shared(library, theirs);
        row.GetProperty("parentId").GetString().ShouldBe(parent);
        row.GetProperty("canTakeOut").GetBoolean().ShouldBeTrue();
        row.GetProperty("access").GetString().ShouldBe("write");
        row.GetProperty("through").GetString().ShouldBeNull();
        // The parent's owner is one more person on Alex's deck, for both of them.
        Sharing(row).ShouldBe(("named", 1, 0));
        Sharing(Own(await LibraryAsync(alex), theirs)).ShouldBe(("named", 1, 0));
        var listed = Listed(await ListDecksAsync(agent), theirs);
        Places(listed).ShouldBe((parent, null, false, false));
        listed.GetProperty("access").GetString().ShouldBe("write");
    }

    [Test]
    public async Task Answers_WhenTheParentsOwnerStopsSharingIt_ShouldTellOnlyTheOwnerOfTheDeckThatItIsInsideOne()
    {
        var (owner, alex) = (TestUser.NewApproved(), TestUser.NewApproved());
        var (mira, third) = (TestUser.NewApproved(), TestUser.NewApproved());
        var parent = await DeckAsync(alex, "Unannounced series");
        var mine = await DeckAsync(owner, "My part");
        await ShareAsync(alex, parent, "named", (owner, "write"), (mira, "read"));
        await ShareAsync(owner, mine, "named", (third, "write"));
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, owner);
        await using var thirdAgent = await McpTestClient.ConnectAsAsync(Factory, third);
        var folder = await FamilySeed.FolderAsync(Factory, owner, "Talks");
        await FamilySeed.PlaceAsync(Factory, owner, mine, folder);
        var thirdBefore = await EverythingAsync(third, thirdAgent, mine);
        await FamilySeed.PutInsideAsync(Factory, mine, parent);
        Sits(Own(await LibraryAsync(owner), mine)).ShouldBe((parent, null, false));
        Places(Listed(await ListDecksAsync(agent), mine)).ShouldBe((parent, null, false, false));

        await ShareAsync(alex, parent, "named", (mira, "read"));
        var library = await LibraryAsync(owner);

        var row = Own(library, mine);
        row.GetProperty("hiddenParentId").GetString().ShouldBe(parent);
        Sits(row).ShouldBe((null, folder, false));
        // The third person, Mira and Alex.
        Sharing(row).ShouldBe(("named", 3, 0));
        library.GetRawText().ShouldNotContain("Unannounced series");
        var page = await PageAsync(owner, mine);
        page.GetProperty("sharing").GetProperty("viewerCount").GetInt32().ShouldBe(3);
        page.GetRawText().ShouldNotContain("Unannounced series");
        var list = await ListDecksAsync(agent);
        Places(Listed(list, mine)).ShouldBe((null, folder, false, true));
        list.GetRawText().ShouldNotContain(parent);
        var deck = await GetDeckAsync(agent, mine);
        Places(deck).ShouldBe((null, folder, false, true));
        deck.GetRawText().ShouldNotContain(parent);
        (await EverythingAsync(third, thirdAgent, mine)).ShouldBe(thirdBefore);

        // A parent in Trash is no parent, hidden or not.
        await TrashAsync(parent);
        Own(await LibraryAsync(owner), mine).GetProperty("hiddenParentId").GetString().ShouldBeNull();
        Places(await GetDeckAsync(agent, mine)).ShouldBe((null, folder, false, false));
    }

    [Test]
    public async Task ListDecks_WhenTheParentGivesWrite_ShouldListTheDecksInside()
    {
        var (owner, ana) = (TestUser.NewApproved(), TestUser.NewApproved());
        var parent = await DeckAsync(owner, "Series");
        var inside = await DeckAsync(owner, "Part two");
        await ShareAsync(owner, parent, "named", (ana, "write"));
        await FamilySeed.PutInsideAsync(Factory, inside, parent);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, ana);

        var listed = Listed(await ListDecksAsync(agent), inside);

        listed.GetProperty("access").GetString().ShouldBe("write");
        Places(listed).ShouldBe((parent, null, false, false));
        Places(await GetDeckAsync(agent, inside)).ShouldBe((parent, null, false, false));
        Places(await GetDeckAsync(agent, inside, "summary")).ShouldBe((parent, null, false, false));
    }

    [Test]
    public async Task AgentReads_WhenTwoPeopleFiledTheSameDeck_ShouldAnswerOnlyTheCallersFolderAndPin()
    {
        var (owner, ana) = (TestUser.NewApproved(), TestUser.NewApproved());
        var deck = await DeckAsync(owner, "Handbook");
        await ShareAsync(owner, deck, "named", (ana, "write"));
        await using var ownerAgent = await McpTestClient.ConnectAsAsync(Factory, owner);
        await using var anaAgent = await McpTestClient.ConnectAsAsync(Factory, ana);
        var owners = await FamilySeed.FolderAsync(Factory, owner, "Owner's handbooks");
        var anas = await FamilySeed.FolderAsync(Factory, ana, "Ana's reading");
        await FamilySeed.PlaceAsync(Factory, owner, deck, owners);
        await FamilySeed.PlaceAsync(Factory, ana, deck, anas, pinned: true);

        var ownerList = await ListDecksAsync(ownerAgent);
        var anaList = await ListDecksAsync(anaAgent);
        var ownerDeck = await GetDeckAsync(ownerAgent, deck);
        var anaDeck = await GetDeckAsync(anaAgent, deck);

        Places(Listed(ownerList, deck)).ShouldBe((null, owners, false, false));
        Places(Listed(anaList, deck)).ShouldBe((null, anas, true, false));
        Places(ownerDeck).ShouldBe((null, owners, false, false));
        Places(anaDeck).ShouldBe((null, anas, true, false));
        var folder = anaList.GetProperty("folders").EnumerateArray().ShouldHaveSingleItem();
        (folder.GetProperty("id").GetString(), folder.GetProperty("name").GetString()).ShouldBe((anas, "Ana's reading"));
        ownerList.GetRawText().ShouldNotContain(anas);
        anaList.GetRawText().ShouldNotContain(owners);
        ownerDeck.GetRawText().ShouldNotContain(anas);
        anaDeck.GetRawText().ShouldNotContain(owners);
    }

    [Test]
    public async Task DeckPage_WhenItHoldsDecks_ShouldNameThemForTheOwnerOnly()
    {
        var (owner, ana, alex) = (TestUser.NewApproved(), TestUser.NewApproved(), TestUser.NewApproved());
        var parent = await DeckAsync(owner, "Series");
        var older = await DeckAsync(owner, "Part one");
        Clock.Advance(TimeSpan.FromMinutes(1));
        var theirs = await DeckAsync(alex, "Alex's part");
        var gone = await DeckAsync(owner, "Dropped part");
        await ShareAsync(owner, parent, "named", (ana, "write"));
        foreach (var deck in new[] { older, theirs, gone })
        {
            await FamilySeed.PutInsideAsync(Factory, deck, parent);
        }
        await TrashAsync(gone);

        var forOwner = await PageAsync(owner, parent);
        var forEditor = await PageAsync(ana, parent);

        forOwner.GetProperty("decksInside").EnumerateArray()
            .Select(d => (d.GetProperty("id").GetString(), d.GetProperty("title").GetString(), d.GetProperty("mine").GetBoolean()))
            .ShouldBe([(theirs, "Alex's part", false), (older, "Part one", true)]);
        forEditor.GetProperty("decksInside").GetArrayLength().ShouldBe(0);
        forEditor.GetRawText().ShouldNotContain("Alex's part");
    }

    [Test]
    public async Task Library_WhenThereAreManyDecks_ShouldMakeNoMoreQueries()
    {
        var (ana, alex) = (TestUser.NewApproved(), TestUser.NewApproved());
        // Shared through a team, which sends no email: an email goes from a background worker, whose queries would be counted.
        var team = await TeamSeed.GroupAsync(Factory, "Payments", ana.Email);
        await FamiliesAsync(ana, alex, team, decks: 6);
        _counter.Reset();
        var few = await LibraryAsync(ana);
        var fewQueries = _counter.Count;

        await FamiliesAsync(ana, alex, team, decks: 54);
        _counter.Reset();
        var many = await LibraryAsync(ana);

        Rows(few).ShouldBe(6);
        Rows(many).ShouldBe(60);
        _counter.Count.ShouldBe(fewQueries);
    }

    [Test]
    public async Task Answers_WhenTheDeckMovesWhileTheyAreRead_ShouldNotCountTheNewParentForSomeoneWithoutIt()
    {
        var (owner, ana) = (TestUser.NewApproved(), TestUser.NewApproved());
        var first = await DeckAsync(owner, "First series");
        var second = await DeckAsync(owner, "Second series");
        // Private, so ana has it only through the first parent, and the second parent's level would show if it counted.
        var inside = await DeckAsync(owner, "Part two");
        await ShareAsync(owner, first, "named", (ana, "write"));
        await ShareAsync(owner, second, "named", (TestUser.NewApproved(), "read"), (TestUser.NewApproved(), "read"));
        await FamilySeed.PutInsideAsync(Factory, inside, first);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, ana);
        Sharing(Shared(await LibraryAsync(ana), inside)).ShouldBe(("named", 1, 0));

        await MoveDuringNextReadAsync(inside, from: first, to: second);
        var row = Shared(await LibraryAsync(ana), inside);
        await MoveDuringNextReadAsync(inside, from: first, to: second);
        var page = (await PageAsync(ana, inside)).GetProperty("sharing");
        await MoveDuringNextReadAsync(inside, from: first, to: second);
        var deck = await GetDeckAsync(agent, inside);

        _beforeReach.ShouldBeNull();
        // Read before the move, so each still says the first parent, and shows only the deck's own sharing.
        row.GetProperty("parentId").GetString().ShouldBe(first);
        deck.GetProperty("parent").GetString().ShouldBe(first);
        // All three together, so a failure says which of the answers counted the second parent.
        row.ShouldSatisfyAllConditions(
            () => Sharing(row).ShouldBe(("private", 0, 0)),
            () => (page.GetProperty("level").GetString(), page.GetProperty("viewerCount").GetInt32()).ShouldBe(("private", 0)),
            () => deck.GetProperty("sharing").GetString().ShouldBe("private"));
    }

    [Test]
    public async Task Lists_WhenDecksChangedAtTheSameTime_ShouldOrderThemById()
    {
        var (owner, ana) = (TestUser.NewApproved(), TestUser.NewApproved());
        var parent = await DeckAsync(owner, "Series");
        var decks = new List<string>();
        for (var i = 0; i < 6; i++)
        {
            var deck = await DeckAsync(owner, $"Part {i}");
            await ShareAsync(owner, deck, "named", (ana, "read"));
            await FamilySeed.PutInsideAsync(Factory, deck, parent);
            decks.Add(deck);
        }
        // The database's own order of the ids, which is not the same in SQLite and Postgres.
        var byId = await IdsInOrderAsync(decks);

        var own = Ids(await LibraryAsync(owner), "decks").Where(decks.Contains);
        var shared = Ids(await LibraryAsync(ana), "sharedWithMe");
        var inside = (await PageAsync(owner, parent)).GetProperty("decksInside").EnumerateArray().Select(d => d.GetProperty("id").GetString()!);

        own.ShouldBe(byId);
        shared.ShouldBe(byId);
        inside.ShouldBe(byId);
    }

    // Moves the deck when its reach is next read, which is after its row was. It starts inside the first parent each time.
    private async Task MoveDuringNextReadAsync(string deck, string from, string to)
    {
        await FamilySeed.PutInsideAsync(Factory, deck, from);
        _beforeReach = () => FamilySeed.PutInsideAsync(Factory, deck, to);
    }

    private async Task<IReadOnlyList<string>> IdsInOrderAsync(IReadOnlyList<string> ids)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().Decks
            .Where(d => ids.Contains(d.Id)).OrderBy(d => d.Id).Select(d => d.Id).ToListAsync();
    }

    private static IEnumerable<string> Ids(JsonElement library, string list)
        => library.GetProperty(list).EnumerateArray().Select(r => r.GetProperty("id").GetString()!);

    private static int Rows(JsonElement library) => library.GetProperty("decks").GetArrayLength() + library.GetProperty("sharedWithMe").GetArrayLength();

    // Adds that many decks to ana's library, in threes: her parent with her deck inside, and one of Alex's shared with her.
    private async Task FamiliesAsync(TestUser ana, TestUser alex, string team, int decks)
    {
        for (var made = 0; made < decks; made += 3)
        {
            var parent = await DeckAsync(ana, "Series");
            await FamilySeed.PutInsideAsync(Factory, await DeckAsync(ana, "Part"), parent);
            var theirs = await DeckAsync(alex, "Theirs");
            await ShareAsync(alex, theirs, "named");
            await TeamSeed.DeckGrantAsync(Factory, theirs, team);
        }
    }

    // Every answer an editor of one deck can get about it.
    private async Task<IReadOnlyList<string>> EverythingAsync(TestUser user, McpTestClient agent, string deck)
        =>
        [
            .. await ListsAsync(user, agent),
            (await PageAsync(user, deck)).GetRawText(),
            (await GetDeckAsync(agent, deck)).GetRawText(),
            (await GetDeckAsync(agent, deck, "summary")).GetRawText(),
        ];

    // The library and list_decks, as they came over the wire.
    private async Task<IReadOnlyList<string>> ListsAsync(TestUser user, McpTestClient agent)
        => [(await LibraryAsync(user)).GetRawText(), (await ListDecksAsync(agent)).GetRawText()];

    private async Task<string> DeckAsync(TestUser owner, string title)
    {
        using var client = ClientFor(owner);
        return await SharingApi.CreateDeckAsync(client, title);
    }

    private async Task ShareAsync(TestUser owner, string deck, string level, params (TestUser Person, string Access)[] people)
    {
        using var client = ClientFor(owner);
        var response = await SharingApi.PutAsync(client, deck, new { level, people = people.Select(p => new { email = p.Person.Email, access = p.Access }).ToArray() });
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
    }

    private async Task TrashAsync(string deck)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        (await scope.ServiceProvider.GetRequiredService<AppDbContext>().Decks.Where(d => d.Id == deck)
            .ExecuteUpdateAsync(set => set.SetProperty(d => d.DeletedAt, Clock.GetUtcNow()))).ShouldBe(1);
    }

    private Task<JsonElement> LibraryAsync(TestUser user) => GetAsync(user, "/api/decks");

    private Task<JsonElement> PageAsync(TestUser user, string deck) => GetAsync(user, $"/api/decks/{deck}");

    private async Task<JsonElement> GetAsync(TestUser user, string path)
    {
        using var client = ClientFor(user);
        var response = await client.GetAsync(path);
        var body = await response.Content.ReadAsStringAsync();
        response.StatusCode.ShouldBe(HttpStatusCode.OK, body);
        return JsonSerializer.Deserialize<JsonElement>(body);
    }

    private static async Task<JsonElement> ListDecksAsync(McpTestClient agent)
    {
        var (isError, json) = await agent.CallToolAsync("list_decks");
        isError.ShouldBeFalse(json.ToString());
        return json;
    }

    private static async Task<JsonElement> GetDeckAsync(McpTestClient agent, string deck, string? detail = null)
    {
        var (isError, json) = await agent.CallToolAsync("get_deck", new { deck, detail });
        isError.ShouldBeFalse(json.ToString());
        return json;
    }

    private static JsonElement Own(JsonElement library, string deck) => Row(library, "decks", deck);

    private static JsonElement Shared(JsonElement library, string deck) => Row(library, "sharedWithMe", deck);

    private static JsonElement Listed(JsonElement list, string deck) => Row(list, "decks", deck);

    private static JsonElement Row(JsonElement answer, string list, string deck)
        => answer.GetProperty(list).EnumerateArray().Single(r => r.GetProperty("id").GetString() == deck);

    private static (string? ParentId, string? FolderId, bool Pinned) Sits(JsonElement row)
        => (row.GetProperty("parentId").GetString(), row.GetProperty("folderId").GetString(), row.GetProperty("pinned").GetBoolean());

    private static (string? Level, int Viewers, int Teams) Sharing(JsonElement row)
        => (row.GetProperty("sharing").GetString(), row.GetProperty("viewerCount").GetInt32(), row.GetProperty("teamCount").GetInt32());

    // Where an agent is told a deck sits.
    private static (string? Parent, string? Folder, bool Pinned, bool HiddenParent) Places(JsonElement deck)
        => (deck.GetProperty("parent").GetString(), deck.GetProperty("folder").GetString(),
            deck.GetProperty("pinned").GetBoolean(), deck.GetProperty("hidden_parent").GetBoolean());

    // The app's own IDeckSources, with a moment before ReachAsync for a test to write in.
    private sealed class HookedDeckSources(IDeckSources inner, Func<Func<Task>?> takeHook) : IDeckSources
    {
        public IQueryable<Deck> Of(string deckId) => inner.Of(deckId);

        public Task<bool> IsOpenByLinkAsync(string deckId) => inner.IsOpenByLinkAsync(deckId);

        public Task<bool> AnyOpenToAsync(IQueryable<Deck> among, string? email) => inner.AnyOpenToAsync(among, email);

        public async Task<IReadOnlyDictionary<string, DeckReach>> ReachAsync(IReadOnlyCollection<string> deckIds)
        {
            if (takeHook() is { } hook)
            {
                await hook();
            }
            return await inner.ReachAsync(deckIds);
        }

        public Task<IReadOnlyDictionary<string, NamedGrant>> NamedToAsync(string email) => inner.NamedToAsync(email);

        public Task<bool> IsNamedToAsync(string deckId, string email) => inner.IsNamedToAsync(deckId, email);

        public Task<bool> IsInLibraryAsync(string deckId, Guid userId, string? email) => inner.IsInLibraryAsync(deckId, userId, email);

        public Task<DeckReach?> ThroughParentAsync(string deckId) => inner.ThroughParentAsync(deckId);
    }
}

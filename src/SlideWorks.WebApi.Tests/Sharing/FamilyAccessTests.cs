using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.Sharing.Limits;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Images;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Realtime;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Sharing;

// Who gets into a deck that is inside another (SW-1922 C2). Each test makes its own decks, owned by Sam unless it says
// otherwise, shares them through the sharing PUT and puts them inside by row (FamilySeed).
[TestFixture]
[CancelAfter(60000)]
public class FamilyAccessTests : ApiTestFixture
{
    // Every test names new people, and Sam owns most of the decks, so the sharing limits are raised out of the way.
    protected override Dictionary<string, string?> ExtraConfig => new(DirectoryOn.Config())
    {
        [SharingLimits.NEW_PER_HOUR_KEY] = "1000",
        [SharingLimits.NEW_PER_DAY_KEY] = "1000",
    };

    [TestCase("email")]
    [TestCase("team")]
    [TestCase("link")]
    public async Task Play_WhenTheParentIsSharedWithMe_ShouldOpenTheDeckInside(string by)
    {
        var ana = TestUser.NewApproved();
        var parent = await DeckAsync(TestUser.Sam, by == "link" ? "link" : "named", by == "email" ? [(ana, "read")] : []);
        if (by == "team")
        {
            await TeamSeed.DeckGrantAsync(Factory, parent, await TeamSeed.GroupAsync(Factory, "Payments", ana.Email));
        }
        var inside = await DeckAsync(TestUser.Sam, "private");
        var before = await PlayStatusAsync(ana, inside);

        await FamilySeed.PutInsideAsync(Factory, inside, parent);
        using var client = ClientFor(ana);
        var play = await client.GetFromJsonAsync<JsonElement>($"/api/play/{inside}");

        before.ShouldBe(HttpStatusCode.NotFound);
        play.GetProperty("isOwner").GetBoolean().ShouldBeFalse();
        play.GetProperty("sharedWithMe").GetBoolean().ShouldBe(by != "link");
    }

    [Test]
    public async Task Play_WhenOnlyTheDeckInsideIsShared_ShouldRefuseTheParentAndTheOthers()
    {
        var ana = TestUser.NewApproved();
        var parent = await DeckAsync(TestUser.Sam, "private");
        var shared = await DeckAsync(TestUser.Sam, "named", (ana, "write"));
        var other = await DeckAsync(TestUser.Sam, "private");
        await FamilySeed.PutInsideAsync(Factory, shared, parent);
        await FamilySeed.PutInsideAsync(Factory, other, parent);

        (await PlayStatusAsync(ana, shared)).ShouldBe(HttpStatusCode.OK);
        (await PlayStatusAsync(ana, parent)).ShouldBe(HttpStatusCode.NotFound);
        (await EditStatusAsync(ana, parent)).ShouldBe(HttpStatusCode.NotFound);
        (await PlayStatusAsync(ana, other)).ShouldBe(HttpStatusCode.NotFound);
        (await EditStatusAsync(ana, other)).ShouldBe(HttpStatusCode.NotFound);
    }

    [TestCase(false)]
    [TestCase(true)]
    public async Task Edit_WhenTheParentGivesWrite_ShouldAllowItInside(bool byTeam)
    {
        var ana = TestUser.NewApproved();
        var parent = await DeckAsync(TestUser.Sam, "named", byTeam ? [] : [(ana, "write")]);
        if (byTeam)
        {
            await TeamSeed.DeckGrantAsync(Factory, parent, await TeamSeed.GroupAsync(Factory, "Payments", ana.Email), DeckViewerAccess.Write);
        }
        var inside = await DeckAsync(TestUser.Sam, "private");
        await FamilySeed.PutInsideAsync(Factory, inside, parent);
        using var client = ClientFor(ana);

        var edit = await EditStatusAsync(ana, inside);
        var play = await client.GetFromJsonAsync<JsonElement>($"/api/play/{inside}");

        edit.ShouldBe(HttpStatusCode.OK);
        play.GetProperty("isOwner").GetBoolean().ShouldBeTrue();
    }

    [Test]
    public async Task Edit_WhenTheParentGivesRead_ShouldRefuseItInside()
    {
        var ana = TestUser.NewApproved();
        var parent = await DeckAsync(TestUser.Sam, "named", (ana, "read"));
        var inside = await DeckAsync(TestUser.Sam, "private");
        await FamilySeed.PutInsideAsync(Factory, inside, parent);

        (await PlayStatusAsync(ana, inside)).ShouldBe(HttpStatusCode.OK);
        (await EditStatusAsync(ana, inside)).ShouldBe(HttpStatusCode.NotFound);
    }

    [TestCase("read", "write")]
    [TestCase("write", "read")]
    public async Task Edit_WhenTheDeckAndTheParentGiveDifferentAccess_ShouldTakeTheHigher(string onDeck, string onParent)
    {
        var ana = TestUser.NewApproved();
        var parent = await DeckAsync(TestUser.Sam, "named", (ana, onParent));
        var inside = await DeckAsync(TestUser.Sam, "named", (ana, onDeck));
        await FamilySeed.PutInsideAsync(Factory, inside, parent);

        (await EditStatusAsync(ana, inside)).ShouldBe(HttpStatusCode.OK);
        (await EditStatusAsync(ana, parent)).ShouldBe(onParent == "write" ? HttpStatusCode.OK : HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Play_WhenTheParentAndTheDeckArePrivate_ShouldLetOnlyTheOwnerIn()
    {
        var ana = TestUser.NewApproved();
        var member = TestUser.NewApproved();
        var parent = await DeckAsync(TestUser.Sam, "private", (ana, "write"));
        await TeamSeed.DeckGrantAsync(Factory, parent, await TeamSeed.GroupAsync(Factory, "Payments", member.Email), DeckViewerAccess.Write);
        var inside = await DeckAsync(TestUser.Sam, "private");
        await FamilySeed.PutInsideAsync(Factory, inside, parent);

        (await PlayStatusAsync(TestUser.Sam, inside)).ShouldBe(HttpStatusCode.OK);
        foreach (var person in new[] { ana, member, TestUser.Anonymous })
        {
            (await PlayStatusAsync(person, inside)).ShouldBe(HttpStatusCode.NotFound);
        }
        (await EditStatusAsync(ana, inside)).ShouldBe(HttpStatusCode.NotFound);
        (await EditStatusAsync(member, inside)).ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Play_WhenTheParentIsSharedByLink_ShouldOpenAPrivateDeckInsideToAnyone()
    {
        var kept = TestUser.NewApproved();
        var writer = TestUser.NewApproved();
        var stranger = TestUser.NewApproved();
        var parent = await DeckAsync(TestUser.Sam, "link", (writer, "write"));
        var inside = await DeckAsync(TestUser.Sam, "private", (kept, "write"));
        await FamilySeed.PutInsideAsync(Factory, inside, parent);

        foreach (var person in new[] { TestUser.Anonymous, TestUser.NewPending(), stranger })
        {
            (await PlayStatusAsync(person, inside)).ShouldBe(HttpStatusCode.OK);
        }
        (await EditStatusAsync(stranger, inside)).ShouldBe(HttpStatusCode.NotFound);
        (await EditStatusAsync(kept, inside)).ShouldBe(HttpStatusCode.NotFound);
        (await EditStatusAsync(writer, inside)).ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Play_WhenAPendingPersonIsNamedOnTheParent_ShouldOpenTheDeckInside()
    {
        var pending = TestUser.NewPending();
        var parent = await DeckAsync(TestUser.Sam, "named", (pending, "read"));
        var inside = await DeckAsync(TestUser.Sam, "private");
        await FamilySeed.PutInsideAsync(Factory, inside, parent);

        (await PlayStatusAsync(pending, inside)).ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Play_WhenTheDirectoryDeletedTheParentsTeam_ShouldRefuseInside()
    {
        var member = TestUser.NewApproved();
        var team = await TeamSeed.GroupAsync(Factory, "Payments", member.Email);
        var parent = await DeckAsync(TestUser.Sam, "named");
        await TeamSeed.DeckGrantAsync(Factory, parent, team, DeckViewerAccess.Write);
        var inside = await DeckAsync(TestUser.Sam, "private");
        await FamilySeed.PutInsideAsync(Factory, inside, parent);
        var before = await EditStatusAsync(member, inside);

        await TeamSeed.DeleteGroupAsync(Factory, team);

        before.ShouldBe(HttpStatusCode.OK);
        (await PlayStatusAsync(member, inside)).ShouldBe(HttpStatusCode.NotFound);
        (await EditStatusAsync(member, inside)).ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Play_WhenTheParentIsInTrash_ShouldGiveNoAccess()
    {
        var parent = await DeckAsync(TestUser.Sam, "link");
        var inside = await DeckAsync(TestUser.Sam, "private");
        await FamilySeed.PutInsideAsync(Factory, inside, parent);
        var before = await PlayStatusAsync(TestUser.Anonymous, inside);
        // Taken out first, so the delete leaves the deck alone, then put back under the parent in Trash.
        await FamilySeed.TakeOutAsync(Factory, inside);
        using var deleted = await Client.SendAsync(new HttpRequestMessage(HttpMethod.Delete, $"/api/decks/{parent}") { Content = JsonContent.Create(new { confirmed = true }) });
        await FamilySeed.PutInsideAsync(Factory, inside, parent);

        before.ShouldBe(HttpStatusCode.OK);
        deleted.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await PlayStatusAsync(TestUser.Anonymous, inside)).ShouldBe(HttpStatusCode.NotFound);
        (await PlayStatusAsync(TestUser.Sam, inside)).ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Play_WhenTakenOutOfTheParent_ShouldRefuseWhoeverCameThroughIt()
    {
        var ana = TestUser.NewApproved();
        var parent = await DeckAsync(TestUser.Sam, "named", (ana, "read"));
        var inside = await DeckAsync(TestUser.Sam, "private");
        await using var sam = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var image = await ImageSeed.UploadAsync(sam, Factory, inside, ImageSeed.Bytes("image/png"));
        await FamilySeed.PutInsideAsync(Factory, inside, parent);
        using var client = ClientFor(ana);
        using var cached = await client.GetAsync($"/api/images/{image}");
        cached.StatusCode.ShouldBe(HttpStatusCode.OK);
        await using (var joined = await HubReceiver.StartAsync(Factory, ana))
        {
            await joined.Connection.InvokeAsync("JoinDeck", inside);
        }

        await FamilySeed.TakeOutAsync(Factory, inside);
        var play = await PlayStatusAsync(ana, inside);
        using var revalidate = new HttpRequestMessage(HttpMethod.Get, $"/api/images/{image}");
        revalidate.Headers.IfNoneMatch.Add(cached.Headers.ETag!);
        using var again = await client.SendAsync(revalidate);
        await using var hub = await HubReceiver.StartAsync(Factory, ana);
        var refusal = await Should.ThrowAsync<HubException>(() => hub.Connection.InvokeAsync("JoinDeck", inside));

        play.ShouldBe(HttpStatusCode.NotFound);
        again.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        refusal.Message.ShouldContain(DeckHub.DECK_NOT_FOUND, Case.Sensitive);
    }

    [Test]
    public async Task Sharing_WhenIHaveWriteThroughTheParent_ShouldStillRefuse()
    {
        var ana = TestUser.NewApproved();
        var parent = await DeckAsync(TestUser.Sam, "named", (ana, "write"));
        var inside = await DeckAsync(TestUser.Sam, "private");
        await FamilySeed.PutInsideAsync(Factory, inside, parent);

        await ShouldOnlyEditAsync(ana, inside);

        var sharing = await Client.GetFromJsonAsync<JsonElement>($"/api/decks/{inside}/sharing");
        sharing.GetProperty("level").GetString().ShouldBe("private");
    }

    [Test]
    public async Task Edit_WhenIOwnTheParent_ShouldOpenAForeignDeckInsideButNotShareOrDeleteIt()
    {
        var owner = TestUser.NewApproved();
        var parent = await DeckAsync(TestUser.Sam, "private");
        var inside = await DeckAsync(owner, "private");
        var before = await PlayStatusAsync(TestUser.Sam, inside);

        await FamilySeed.PutInsideAsync(Factory, inside, parent);

        before.ShouldBe(HttpStatusCode.NotFound);
        (await PlayStatusAsync(TestUser.Sam, inside)).ShouldBe(HttpStatusCode.OK);
        await ShouldOnlyEditAsync(TestUser.Sam, inside);
    }

    [Test]
    public async Task Play_WhenMyDeckIsInSomeoneElsesParent_ShouldNotOpenTheParentOrItsOtherDecks()
    {
        var owner = TestUser.NewApproved();
        var parent = await DeckAsync(TestUser.Sam, "private");
        var mine = await DeckAsync(owner, "private");
        var sibling = await DeckAsync(TestUser.Sam, "private");
        await FamilySeed.PutInsideAsync(Factory, mine, parent);
        await FamilySeed.PutInsideAsync(Factory, sibling, parent);

        (await PlayStatusAsync(owner, mine)).ShouldBe(HttpStatusCode.OK);
        foreach (var deck in new[] { parent, sibling })
        {
            (await PlayStatusAsync(owner, deck)).ShouldBe(HttpStatusCode.NotFound);
            (await EditStatusAsync(owner, deck)).ShouldBe(HttpStatusCode.NotFound);
        }
    }

    [TestCase("read")]
    [TestCase("write")]
    public async Task Edit_WhenIAmOnSomeoneElsesParent_ShouldGiveThatAccessToADeckInsideOfAThirdPerson(string access)
    {
        var owner = TestUser.NewApproved();
        var third = TestUser.NewApproved();
        var parent = await DeckAsync(TestUser.Sam, "named", (third, access));
        var inside = await DeckAsync(owner, "private");
        await FamilySeed.PutInsideAsync(Factory, inside, parent);

        (await PlayStatusAsync(third, inside)).ShouldBe(HttpStatusCode.OK);
        (await EditStatusAsync(third, inside)).ShouldBe(access == "write" ? HttpStatusCode.OK : HttpStatusCode.NotFound);
    }

    [TestCase("link", DeckSharing.Link)]
    [TestCase("private", DeckSharing.Private)]
    public async Task ReadForRender_WhenInsideAParent_ShouldCarryTheReachsLevel(string parentLevel, DeckSharing expected)
    {
        var parent = await DeckAsync(TestUser.Sam, parentLevel);
        var inside = await DeckAsync(TestUser.Sam, "private");
        await FamilySeed.PutInsideAsync(Factory, inside, parent);
        await using var scope = Factory.Services.CreateAsyncScope();

        var deck = await scope.ServiceProvider.GetRequiredService<DeckReader>().ReadForRenderAsync(inside);

        deck.Sharing.ShouldBe(expected);
    }

    // The title is an edit, so it passes; sharing and deleting are the owner's alone.
    private async Task ShouldOnlyEditAsync(TestUser person, string deck)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, person);
        using var client = ClientFor(person);

        var (titleFailed, title) = await agent.CallToolAsync("set_title", new { deck, title = "Renamed inside" });
        using var read = await client.GetAsync($"/api/decks/{deck}/sharing");
        using var put = await SharingApi.PutAsync(client, deck, new { level = "link", people = Array.Empty<string>() });
        using var delete = await client.SendAsync(new HttpRequestMessage(HttpMethod.Delete, $"/api/decks/{deck}") { Content = JsonContent.Create(new { confirmed = true }) });

        titleFailed.ShouldBeFalse(title.ToString());
        read.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        put.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        delete.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await EditStatusAsync(person, deck)).ShouldBe(HttpStatusCode.OK);
    }

    private async Task<string> DeckAsync(TestUser owner, string level, params (TestUser Person, string Access)[] people)
    {
        using var client = ClientFor(owner);
        var deck = await SharingApi.CreateDeckAsync(client);
        using var response = await SharingApi.PutAsync(client, deck, new { level, people = people.Select(p => new { email = p.Person.Email, access = p.Access }).ToArray() });
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return deck;
    }

    private async Task<HttpStatusCode> PlayStatusAsync(TestUser person, string deck)
    {
        using var client = ClientFor(person);
        using var response = await client.GetAsync($"/api/play/{deck}");
        return response.StatusCode;
    }

    // An edit only a person who may edit the deck gets through.
    private async Task<HttpStatusCode> EditStatusAsync(TestUser person, string deck)
    {
        using var client = ClientFor(person);
        using var response = await client.PutAsJsonAsync($"/api/decks/{deck}/look", new { draft = true });
        return response.StatusCode;
    }
}

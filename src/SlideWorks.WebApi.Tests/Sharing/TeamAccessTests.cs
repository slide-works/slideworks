using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Sharing;

// Decks opened through a team (C9). Sam owns each deck; the people on the teams are new for each test, so their lists hold
// only what the test shared. Teams and team grants are seeded by row (TeamSeed); no route writes them yet.
[TestFixture]
public class TeamAccessTests : ApiTestFixture
{
    protected override Dictionary<string, string?> ExtraConfig => new(DirectoryOn.Config());

    [Test]
    public async Task Open_WhenSharedWithATeam_ShouldLetEachMemberIn()
    {
        var first = TestUser.NewApproved();
        var second = TestUser.NewApproved();
        var outsider = TestUser.NewApproved();
        var deck = await DeckAsync("named");
        var team = await TeamSeed.GroupAsync(Factory, "Payments", first.Email, second.Email);
        await TeamSeed.DeckGrantAsync(Factory, deck, team);

        foreach (var member in new[] { first, second })
        {
            var play = await PlayAsync(member, deck);
            play.GetProperty("isOwner").GetBoolean().ShouldBeFalse();
            play.GetProperty("sharedWithMe").GetBoolean().ShouldBeTrue();
            (await EditStatusAsync(member, deck)).ShouldBe(HttpStatusCode.NotFound);
        }
        (await PlayStatusAsync(outsider, deck)).ShouldBe(HttpStatusCode.NotFound);
        (await PlayStatusAsync(TestUser.Anonymous, deck)).ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Open_WhenTheTeamCanEdit_ShouldLetAMemberEditAndPresent()
    {
        var member = TestUser.NewApproved();
        var deck = await DeckAsync("named");
        var team = await TeamSeed.GroupAsync(Factory, "Payments", member.Email);
        await TeamSeed.DeckGrantAsync(Factory, deck, team, DeckViewerAccess.Write);

        var edit = await EditStatusAsync(member, deck);
        var play = await PlayAsync(member, deck);

        edit.ShouldBe(HttpStatusCode.OK);
        play.GetProperty("isOwner").GetBoolean().ShouldBeTrue();
    }

    [Test]
    public async Task Open_WhenSomeoneJoinsOrLeavesTheTeam_ShouldFollowOnTheNextRequest()
    {
        var joiner = TestUser.NewApproved();
        var deck = await DeckAsync("named");
        var team = await TeamSeed.GroupAsync(Factory, "Payments");
        await TeamSeed.DeckGrantAsync(Factory, deck, team, DeckViewerAccess.Write);
        using var client = ClientFor(joiner);

        var before = await client.GetAsync($"/api/play/{deck}");
        await TeamSeed.AddMemberAsync(Factory, team, joiner.Email);
        var joined = await client.GetAsync($"/api/play/{deck}");
        var joinedEdit = await client.PutAsJsonAsync($"/api/decks/{deck}/look", new { draft = true });
        await TeamSeed.RemoveMemberAsync(Factory, team, joiner.Email);
        var left = await client.GetAsync($"/api/play/{deck}");
        var leftEdit = await client.PutAsJsonAsync($"/api/decks/{deck}/look", new { draft = false });

        before.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        joined.StatusCode.ShouldBe(HttpStatusCode.OK);
        joinedEdit.StatusCode.ShouldBe(HttpStatusCode.OK);
        left.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        leftEdit.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await LibraryAsync(joiner)).GetProperty("sharedWithMe").GetArrayLength().ShouldBe(0);
    }

    [Test]
    public async Task Open_WhenTheTeamIsDeletedOrTakenOffTheList_ShouldRefuse()
    {
        var member = TestUser.NewApproved();
        var deck = await DeckAsync("named");
        var team = await TeamSeed.GroupAsync(Factory, "Payments", member.Email);
        await TeamSeed.DeckGrantAsync(Factory, deck, team, DeckViewerAccess.Write);

        var before = await PlayStatusAsync(member, deck);
        await TeamSeed.DeleteGroupAsync(Factory, team);
        var deleted = await PlayStatusAsync(member, deck);
        var deletedEdit = await EditStatusAsync(member, deck);
        await TeamSeed.ReviveGroupAsync(Factory, team);
        var revived = await PlayStatusAsync(member, deck);
        await TeamSeed.RemoveDeckGrantAsync(Factory, deck, team);
        var removed = await PlayStatusAsync(member, deck);
        var removedEdit = await EditStatusAsync(member, deck);

        before.ShouldBe(HttpStatusCode.OK);
        deleted.ShouldBe(HttpStatusCode.NotFound);
        deletedEdit.ShouldBe(HttpStatusCode.NotFound);
        revived.ShouldBe(HttpStatusCode.OK);
        removed.ShouldBe(HttpStatusCode.NotFound);
        removedEdit.ShouldBe(HttpStatusCode.NotFound);
        (await LibraryAsync(member)).GetProperty("sharedWithMe").GetArrayLength().ShouldBe(0);
    }

    [Test]
    public async Task Open_WhenTheDeckIsPrivate_ShouldRefuseATeamThatCanEdit()
    {
        var member = TestUser.NewApproved();
        var deck = await DeckAsync("private");
        var team = await TeamSeed.GroupAsync(Factory, "Payments", member.Email);
        await TeamSeed.DeckGrantAsync(Factory, deck, team, DeckViewerAccess.Write);

        var play = await PlayStatusAsync(member, deck);
        var edit = await EditStatusAsync(member, deck);
        var library = await LibraryAsync(member);
        var owner = await Client.GetFromJsonAsync<JsonElement>($"/api/decks/{deck}");

        play.ShouldBe(HttpStatusCode.NotFound);
        edit.ShouldBe(HttpStatusCode.NotFound);
        library.GetProperty("sharedWithMe").GetArrayLength().ShouldBe(0);
        owner.GetProperty("sharing").GetProperty("teamCount").GetInt32().ShouldBe(1);
    }

    // The email's access, the team's, the higher of the two, and whether the team is what gives it.
    [TestCase("read", "write", "write", true)]
    [TestCase("write", "read", "write", false)]
    [TestCase("write", "write", "write", false)]
    [TestCase("read", "read", "read", false)]
    [TestCase(null, "read", "read", true)]
    public async Task Library_WhenAccessComesFromTwoPlaces_ShouldShowTheDeckOnceWithTheHigher(string? own, string team, string access, bool through)
    {
        var member = TestUser.NewApproved();
        var deck = await DeckAsync("named", own is null ? [] : [(member.Email, own)]);
        var group = await TeamSeed.GroupAsync(Factory, "Payments", member.Email);
        await TeamSeed.DeckGrantAsync(Factory, deck, group, Enum.Parse<DeckViewerAccess>(team, ignoreCase: true));

        var row = (await LibraryAsync(member)).GetProperty("sharedWithMe").EnumerateArray().ShouldHaveSingleItem();
        var edit = await EditStatusAsync(member, deck);

        row.GetProperty("id").GetString().ShouldBe(deck);
        row.GetProperty("access").GetString().ShouldBe(access);
        row.GetProperty("through").GetString().ShouldBe(through ? "Payments" : null);
        row.GetProperty("teamCount").GetInt32().ShouldBe(1);
        edit.ShouldBe(access == "write" ? HttpStatusCode.OK : HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Library_WhenTeamsComeAndGo_ShouldCountOnlyListedLiveTeams()
    {
        var deck = await DeckAsync("named");
        await TeamSeed.DeckGrantAsync(Factory, deck, await TeamSeed.GroupAsync(Factory, "Payments"));
        var deleted = await TeamSeed.GroupAsync(Factory, "Old");
        await TeamSeed.DeckGrantAsync(Factory, deck, deleted);
        await TeamSeed.DeleteGroupAsync(Factory, deleted);
        var removed = await TeamSeed.GroupAsync(Factory, "Platform");
        await TeamSeed.DeckGrantAsync(Factory, deck, removed);
        await TeamSeed.RemoveDeckGrantAsync(Factory, deck, removed);

        var library = await Client.GetFromJsonAsync<JsonElement>("/api/decks");
        var page = await Client.GetFromJsonAsync<JsonElement>($"/api/decks/{deck}");

        library.GetProperty("decks").EnumerateArray().Single(d => d.GetProperty("id").GetString() == deck).GetProperty("teamCount").GetInt32().ShouldBe(1);
        page.GetProperty("sharing").GetProperty("teamCount").GetInt32().ShouldBe(1);
    }

    [Test]
    public async Task ListDecks_WhenATeamCanReadOrEdit_ShouldSayWhichForAMembersAgent()
    {
        var member = TestUser.NewApproved();
        var editable = await DeckAsync("named");
        var readable = await DeckAsync("named");
        var team = await TeamSeed.GroupAsync(Factory, "Payments", member.Email);
        await TeamSeed.DeckGrantAsync(Factory, editable, team, DeckViewerAccess.Write);
        await TeamSeed.DeckGrantAsync(Factory, readable, team);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, member);

        var (isError, result) = await agent.CallToolAsync("list_decks");

        isError.ShouldBeFalse();
        result.GetProperty("decks").EnumerateArray()
            .Select(d => (d.GetProperty("id").GetString(), d.GetProperty("access").GetString()))
            .ShouldBe([(editable, "write"), (readable, "read")], ignoreOrder: true);
    }

    [Test]
    public async Task TemplateAsset_WhenADeckIsSharedWithATeam_ShouldOpenForAMember()
    {
        var member = TestUser.NewApproved();
        var outsider = TestUser.NewApproved();
        var template = await TemplateRowSeed.DraftAsync(Factory, TestUser.Sam, """{"name":"Northwind"}""");
        var font = await UploadFontAsync(template);
        var deck = await DeckAsync("named");
        await using (var scope = Factory.Services.CreateAsyncScope())
        {
            await scope.ServiceProvider.GetRequiredService<AppDbContext>().Decks
                .Where(d => d.Id == deck)
                .ExecuteUpdateAsync(set => set.SetProperty(d => d.Template, template));
        }
        var team = await TeamSeed.GroupAsync(Factory, "Payments", member.Email);
        await TeamSeed.DeckGrantAsync(Factory, deck, team);
        using var asMember = ClientFor(member);
        using var asOutsider = ClientFor(outsider);
        var path = $"/api/templates/{template}/assets/{font}";

        using var opened = await asMember.GetAsync(path);
        using var refused = await asOutsider.GetAsync(path);
        await TeamSeed.RemoveMemberAsync(Factory, team, member.Email);
        using var left = await asMember.GetAsync(path);

        opened.StatusCode.ShouldBe(HttpStatusCode.OK);
        refused.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        left.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    // A new deck of Sam's at this level, with these people on its list.
    private async Task<string> DeckAsync(string level, params (string Email, string Access)[] people)
    {
        var deck = await SharingApi.CreateDeckAsync(Client);
        var response = await SharingApi.PutAsync(Client, deck, new { level, people = people.Select(p => new { email = p.Email, access = p.Access }).ToArray() });
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return deck;
    }

    private async Task<HttpStatusCode> PlayStatusAsync(TestUser person, string deck)
    {
        using var client = ClientFor(person);
        using var response = await client.GetAsync($"/api/play/{deck}");
        return response.StatusCode;
    }

    private async Task<JsonElement> PlayAsync(TestUser person, string deck)
    {
        using var client = ClientFor(person);
        return await client.GetFromJsonAsync<JsonElement>($"/api/play/{deck}");
    }

    // An edit only a person who may edit the deck gets through.
    private async Task<HttpStatusCode> EditStatusAsync(TestUser person, string deck)
    {
        using var client = ClientFor(person);
        using var response = await client.PutAsJsonAsync($"/api/decks/{deck}/look", new { draft = true });
        return response.StatusCode;
    }

    private async Task<JsonElement> LibraryAsync(TestUser person)
    {
        using var client = ClientFor(person);
        return await client.GetFromJsonAsync<JsonElement>("/api/decks");
    }

    // Uploads a font to Sam's template as the app does: start, then PUT the bytes to the one-time URL.
    private async Task<string> UploadFontAsync(string template)
    {
        var started = await Client.PostAsJsonAsync($"/api/templates/{template}/assets", new { kind = "font", fileName = "inter.woff2", rightsConfirmed = false });
        started.StatusCode.ShouldBe(HttpStatusCode.Created, await started.Content.ReadAsStringAsync());
        var url = (await started.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("uploadUrl").GetString()!;
        using var http = Factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
        using var content = new ByteArrayContent(FontFixtures.Normal());
        using var put = await http.PutAsync(url, content);
        put.StatusCode.ShouldBe(HttpStatusCode.OK, await put.Content.ReadAsStringAsync());
        return (await put.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("assetId").GetString()!;
    }
}

using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Sharing;

// Decks with no team directory set up (D17): the teams and grants of earlier syncs are still stored.
[TestFixture]
public class TeamAccessDirectoryOffTests : ApiTestFixture
{
    [Test]
    public async Task Open_WhenTheDirectoryIsOff_ShouldRefuseTheTeamAndKeepThePeople()
    {
        var member = TestUser.NewApproved();
        var named = TestUser.NewApproved();
        var deck = await SharingApi.CreateDeckAsync(Client);
        var shared = await SharingApi.PutAsync(Client, deck, new { level = "named", people = new[] { new { email = named.Email, access = "read" } } });
        var team = await TeamSeed.GroupAsync(Factory, "Payments", member.Email, named.Email);
        await TeamSeed.DeckGrantAsync(Factory, deck, team, DeckViewerAccess.Write);
        using var asMember = ClientFor(member);
        using var asNamed = ClientFor(named);

        var memberPlay = await asMember.GetAsync($"/api/play/{deck}");
        var memberLibrary = await asMember.GetFromJsonAsync<JsonElement>("/api/decks");
        var namedPlay = await asNamed.GetAsync($"/api/play/{deck}");
        var namedEdit = await asNamed.PutAsJsonAsync($"/api/decks/{deck}/look", new { draft = true });
        var row = (await asNamed.GetFromJsonAsync<JsonElement>("/api/decks")).GetProperty("sharedWithMe").EnumerateArray().ShouldHaveSingleItem();

        shared.StatusCode.ShouldBe(HttpStatusCode.OK);
        memberPlay.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        memberLibrary.GetProperty("sharedWithMe").GetArrayLength().ShouldBe(0);
        namedPlay.StatusCode.ShouldBe(HttpStatusCode.OK);
        namedEdit.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        row.GetProperty("access").GetString().ShouldBe("read");
        row.GetProperty("through").ValueKind.ShouldBe(JsonValueKind.Null);
        row.GetProperty("teamCount").GetInt32().ShouldBe(1);
    }
}

using System.Net;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.TeamDirectory.Groups;

// POST, PUT and DELETE on /Groups (C3), and who can open a deck shared with the group afterwards.
[TestFixture]
public class GroupWriteTests : GroupsFixture
{
    [Test]
    public async Task Post_WhenTheGroupIsNew_ShouldCreateItWithItsMembers()
    {
        var externalId = NewExternalId();

        using var response = await Scim.PostAsync("Groups", Body(externalId, "  Payments  ", "  ZOE@Team.Example ", "ana@team.example", "zoe@team.example"));

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        var created = await ScimClient.ReadAsync(response);
        Id(created).ShouldStartWith("grp_");
        Id(created).ShouldMatch("^[A-Za-z0-9_-]+$");
        (ExternalId(created), Name(created)).ShouldBe((externalId, "Payments"));
        Members(created).ShouldBe(["ana@team.example", "zoe@team.example"]);
        created.GetProperty("schemas")[0].GetString().ShouldBe("urn:ietf:params:scim:schemas:core:2.0:Group");
        var meta = created.GetProperty("meta");
        meta.GetProperty("resourceType").GetString().ShouldBe("Group");
        meta.GetProperty("created").GetDateTimeOffset().ShouldBe(Clock.GetUtcNow());
        meta.GetProperty("lastModified").GetDateTimeOffset().ShouldBe(Clock.GetUtcNow());
        meta.GetProperty("location").GetString().ShouldBe(response.Headers.Location!.ToString());
        (await Scim.Http.GetStringAsync(response.Headers.Location)).ShouldContain(externalId);
    }

    [Test]
    public async Task Post_WhenThereIsNoExternalId_ShouldBeRefused()
    {
        using var response = await Scim.PostAsync("Groups", Body(externalId: null, "No external id"));

        await ShouldRefuseAsync(response, HttpStatusCode.BadRequest, "invalidValue");
        (await NamedAsync("No external id")).ShouldBe(0);
    }

    [Test]
    public async Task Post_WhenTheExternalIdIsInUse_ShouldConflictAndChangeNothing()
    {
        var first = await CreateAsync("In use", "kept@team.example");

        using var response = await Scim.PostAsync("Groups", Body(ExternalId(first), "Taken over", "other@team.example"));

        await ShouldRefuseAsync(response, HttpStatusCode.Conflict, "uniqueness");
        var stored = await ReadGroupAsync(Id(first));
        Name(stored).ShouldBe("In use");
        Members(stored).ShouldBe(["kept@team.example"]);
    }

    [Test]
    public async Task Post_WhenTheGroupWasDeleted_ShouldReviveItWithOnlyWhatWasSent()
    {
        var (old, kept, added) = (TestUser.NewApproved(), TestUser.NewApproved(), TestUser.NewApproved());
        var first = await CreateAsync("Before", old.Email, kept.Email);
        var deck = await SharedDeckAsync(Id(first));
        (await Scim.DeleteAsync($"Groups/{Id(first)}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await PlayAsync(kept, deck)).ShouldBe(HttpStatusCode.NotFound);

        using var response = await Scim.PostAsync("Groups", Body(ExternalId(first), "After", kept.Email, added.Email));

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        var revived = await ScimClient.ReadAsync(response);
        (Id(revived), Name(revived)).ShouldBe((Id(first), "After"));
        Members(revived).ShouldBe([added.Email, kept.Email], ignoreOrder: true);
        (await PlayAsync(kept, deck)).ShouldBe(HttpStatusCode.OK);
        (await PlayAsync(added, deck)).ShouldBe(HttpStatusCode.OK);
        (await PlayAsync(old, deck)).ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Put_WhenTheNameChanges_ShouldKeepTheIdAndTheShares()
    {
        var member = TestUser.NewApproved();
        var first = await CreateAsync("Old name", member.Email);
        var deck = await SharedDeckAsync(Id(first));

        // As the sync tool sends it, and once without the external id, which keeps it.
        using var response = await Scim.PutAsync($"Groups/{Id(first)}", Body(ExternalId(first), "New name", member.Email));
        using var again = await Scim.PutAsync($"Groups/{Id(first)}", Body(externalId: null, "Newest name", member.Email));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        again.StatusCode.ShouldBe(HttpStatusCode.OK);
        var stored = await ReadGroupAsync(Id(first));
        (Id(stored), ExternalId(stored), Name(stored)).ShouldBe((Id(first), ExternalId(first), "Newest name"));
        (await PlayAsync(member, deck)).ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Put_WhenTheExternalIdDiffers_ShouldRefuseAndChangeNothing()
    {
        var first = await CreateAsync("Fixed id", "kept@team.example");

        using var response = await Scim.PutAsync($"Groups/{Id(first)}", Body(NewExternalId(), "Renamed", "other@team.example"));

        await ShouldRefuseAsync(response, HttpStatusCode.BadRequest, "mutability");
        var stored = await ReadGroupAsync(Id(first));
        Name(stored).ShouldBe("Fixed id");
        Members(stored).ShouldBe(["kept@team.example"]);
    }

    [Test]
    public async Task Put_WhenNothingChanges_ShouldLeaveLastModified()
    {
        var first = await CreateAsync("Unchanged", "one@team.example", "two@team.example");
        Clock.Advance(TimeSpan.FromMinutes(5));

        using var response = await Scim.PutAsync($"Groups/{Id(first)}", Body(ExternalId(first), " Unchanged ", "TWO@team.example", "one@team.example"));
        var same = await ScimClient.ReadAsync(response);
        using var changing = await Scim.PutAsync($"Groups/{Id(first)}", Body(ExternalId(first), "Unchanged", "one@team.example"));
        var changed = await ScimClient.ReadAsync(changing);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        LastModified(same).ShouldBe(LastModified(first));
        changed.GetProperty("meta").GetProperty("lastModified").GetDateTimeOffset().ShouldBe(Clock.GetUtcNow());
    }

    [Test]
    public async Task Put_WhenAMemberIsLeftOut_ShouldRemoveThem()
    {
        var (stays, leaves) = (TestUser.NewApproved(), TestUser.NewApproved());
        var first = await CreateAsync("Leaving", stays.Email, leaves.Email);
        var deck = await SharedDeckAsync(Id(first));
        (await PlayAsync(leaves, deck)).ShouldBe(HttpStatusCode.OK);

        using var response = await Scim.PutAsync($"Groups/{Id(first)}", Body(ExternalId(first), "Leaving", stays.Email));

        Members(await ScimClient.ReadAsync(response)).ShouldBe([stays.Email]);
        (await PlayAsync(leaves, deck)).ShouldBe(HttpStatusCode.NotFound);
        (await PlayAsync(stays, deck)).ShouldBe(HttpStatusCode.OK);
        // Their account is as it was.
        using var client = ClientFor(leaves);
        (await client.GetAsync("/api/decks")).StatusCode.ShouldBe(HttpStatusCode.OK);

        using var back = await Scim.PutAsync($"Groups/{Id(first)}", Body(ExternalId(first), "Leaving", stays.Email, leaves.Email));

        Members(await ScimClient.ReadAsync(back)).ShouldBe([leaves.Email, stays.Email], ignoreOrder: true);
        (await PlayAsync(leaves, deck)).ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Delete_WhenCalledTwice_ShouldBeNotFoundTheSecondTime()
    {
        var first = await CreateAsync("Deleted", "one@team.example");

        using var deleted = await Scim.DeleteAsync($"Groups/{Id(first)}");
        using var again = await Scim.DeleteAsync($"Groups/{Id(first)}");
        using var read = await Scim.GetAsync($"Groups/{Id(first)}");
        using var put = await Scim.PutAsync($"Groups/{Id(first)}", Body(ExternalId(first), "Deleted"));
        using var patch = await Scim.PatchAsync($"Groups/{Id(first)}", Patch(new { op = "remove", path = "members" }));

        deleted.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        await ShouldRefuseAsync(again, HttpStatusCode.NotFound, scimType: null);
        await ShouldRefuseAsync(read, HttpStatusCode.NotFound, scimType: null);
        await ShouldRefuseAsync(put, HttpStatusCode.NotFound, scimType: null);
        await ShouldRefuseAsync(patch, HttpStatusCode.NotFound, scimType: null);
        (await NamedAsync("Deleted")).ShouldBe(0);
    }

    [Test]
    public async Task Member_WhenTheyHaveNoAccount_ShouldBeInTheGroupFromTheirFirstSignIn()
    {
        var newcomer = TestUser.NewApproved();
        var group = await CreateAsync("Newcomers", $"  {newcomer.Email.ToUpperInvariant()} ");
        var deck = await SharedDeckAsync(Id(group));

        var first = await PlayAsync(newcomer, deck);

        first.ShouldBe(HttpStatusCode.OK);
        Members(group).ShouldBe([newcomer.Email]);
    }

    [Test]
    public async Task Post_WhenThereAre5000Members_ShouldTakeThemAndRefuse5001()
    {
        var emails = Enumerable.Range(0, 5001).Select(i => $"person{i:D4}@team.example").ToArray();

        // A repeated email counts once.
        var full = await CreateAsync("Full", [.. emails.Take(5000), emails[0].ToUpperInvariant()]);
        using var over = await Scim.PostAsync("Groups", Body(NewExternalId(), "Over", emails));
        using var replaced = await Scim.PutAsync($"Groups/{Id(full)}", Body(ExternalId(full), "Full and renamed", emails));
        using var added = await Scim.PatchAsync($"Groups/{Id(full)}", Patch(new { op = "add", path = "members", value = new[] { new { value = emails[5000] } } }));

        Members(full).Count.ShouldBe(5000);
        await ShouldRefuseAsync(over, HttpStatusCode.BadRequest, "invalidValue");
        await ShouldRefuseAsync(replaced, HttpStatusCode.BadRequest, "invalidValue");
        await ShouldRefuseAsync(added, HttpStatusCode.BadRequest, "invalidValue");
        (await NamedAsync("Over")).ShouldBe(0);
        var stored = await ReadGroupAsync(Id(full));
        (Name(stored), Members(stored).Count).ShouldBe(("Full", 5000));
    }

    [TestCase("not-an-email")]
    [TestCase("Jo Doe <jo@team.example>")]
    [TestCase("jo\u0000@team.example")]
    [TestCase("")]
    [TestCase(null)]
    public async Task Put_WhenAMemberIsNotAnEmail_ShouldNameItsPositionAndChangeNothing(string? bad)
    {
        var first = await CreateAsync("Bad member", "kept@team.example");

        using var response = await Scim.PutAsync($"Groups/{Id(first)}",
            new { displayName = "Renamed", members = new[] { new { value = (string?)"new@team.example" }, new { value = bad } } });

        await ShouldRefuseAsync(response, HttpStatusCode.BadRequest, "invalidValue");
        (await ScimClient.ReadAsync(response)).GetProperty("detail").GetString().ShouldBe("Member 2 isn't a full email address.");
        var stored = await ReadGroupAsync(Id(first));
        Name(stored).ShouldBe("Bad member");
        Members(stored).ShouldBe(["kept@team.example"]);
    }

    [Test]
    public async Task Post_WhenTheNameIsOver200Characters_ShouldBeRefused()
    {
        // Characters as the database counts them: an emoji is one.
        var longest = new string('n', 199) + "\U0001F600";
        var tooLong = new string('m', 201);

        var taken = await CreateAsync(longest);
        using var refused = await Scim.PostAsync("Groups", Body(NewExternalId(), tooLong));
        using var blank = await Scim.PostAsync("Groups", Body(NewExternalId(), "   "));
        using var longId = await Scim.PostAsync("Groups", Body(new string('x', 257), "Long external id"));

        Name(taken).ShouldBe(longest);
        await ShouldRefuseAsync(refused, HttpStatusCode.BadRequest, "invalidValue");
        await ShouldRefuseAsync(blank, HttpStatusCode.BadRequest, "invalidValue");
        await ShouldRefuseAsync(longId, HttpStatusCode.BadRequest, "invalidValue");
        (await NamedAsync(tooLong)).ShouldBe(0);
        (await NamedAsync("Long external id")).ShouldBe(0);
    }

    // How many live groups have this name.
    private async Task<int> NamedAsync(string name)
    {
        using var response = await Scim.GetAsync($"Groups?filter={Uri.EscapeDataString($"displayName eq \"{name}\"")}");
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        return (await ScimClient.ReadAsync(response)).GetProperty("totalResults").GetInt32();
    }

    // A deck of Sam's, shared with the group and with nobody by name.
    private async Task<string> SharedDeckAsync(string groupId)
    {
        var deck = await SharingApi.CreateDeckAsync(Client);
        using var shared = await SharingApi.PutAsync(Client, deck, new { level = "named", people = Array.Empty<object>() });
        shared.StatusCode.ShouldBe(HttpStatusCode.OK);
        await TeamSeed.DeckGrantAsync(Factory, deck, groupId, DeckViewerAccess.Read);
        return deck;
    }
}

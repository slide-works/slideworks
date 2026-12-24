using System.Net;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.TeamDirectory.Groups;

// PATCH on /Groups/{id} (C3, RFC 7644 section 3.5.2).
[TestFixture]
public class GroupPatchTests : GroupsFixture
{
    [Test]
    public async Task Patch_WhenMembersAreAddedAndRemoved_ShouldKeepTheRest()
    {
        var group = await CreateAsync("Patched", "a@team.example", "b@team.example", "c@team.example", "d@team.example");

        using var response = await Scim.PatchAsync($"Groups/{Id(group)}", Patch(
            new { op = "Add", path = "members", value = new[] { new { value = " E@Team.Example " }, new { value = "a@team.example" } } },
            new { op = "remove", path = "members[value eq \"B@team.example\"]" },
            new { op = "remove", path = "members", value = new[] { new { value = "c@team.example" }, new { value = "absent@team.example" } } },
            new { op = "replace", path = "displayName", value = " Renamed " }));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var stored = await ReadGroupAsync(Id(group));
        Name(stored).ShouldBe("Renamed");
        Members(stored).ShouldBe(["a@team.example", "d@team.example", "e@team.example"]);
        Members(await ScimClient.ReadAsync(response)).ShouldBe(Members(stored));
    }

    [Test]
    public async Task Patch_WhenMembersAreRemovedWithoutAValue_ShouldRemoveThemAll()
    {
        var group = await CreateAsync("Emptied", "a@team.example", "b@team.example");

        using var response = await Scim.PatchAsync($"Groups/{Id(group)}", Patch(new { op = "remove", path = "members" }));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        // Empty, never left out.
        Members(await ReadGroupAsync(Id(group))).ShouldBeEmpty();
    }

    [Test]
    public async Task Patch_WhenNothingChanges_ShouldLeaveLastModified()
    {
        var group = await CreateAsync("Still", "a@team.example");
        Clock.Advance(TimeSpan.FromMinutes(5));

        using var response = await Scim.PatchAsync($"Groups/{Id(group)}", Patch(
            new { op = "add", path = "members", value = new[] { new { value = "a@team.example" } } },
            new { op = "remove", path = "members[value eq \"absent@team.example\"]" }));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        LastModified(await ScimClient.ReadAsync(response)).ShouldBe(LastModified(group));
    }

    [TestCase("""{"op":"replace","path":"externalId","value":"other"}""", "invalidPath")]
    [TestCase("""{"op":"replace","path":"members","value":[{"value":"x@team.example"}]}""", "invalidPath")]
    [TestCase("""{"op":"add","path":"displayName","value":"Other"}""", "invalidPath")]
    [TestCase("""{"op":"replace","value":{"displayName":"Other"}}""", "invalidPath")]
    [TestCase("""{"op":"remove","path":"members[display eq \"x\"]"}""", "invalidFilter")]
    [TestCase("""{"op":"remove","path":"members","value":null}""", "invalidValue")]
    [TestCase("""{"op":"add","path":"members"}""", "invalidValue")]
    [TestCase("""{"op":"add","path":"members","value":[{"value":"nobody"}]}""", "invalidValue")]
    [TestCase("""{"op":"replace","path":"displayName","value":""}""", "invalidValue")]
    public async Task Patch_WhenAnOperationCannotBeTaken_ShouldChangeNothing(string operation, string scimType)
    {
        var group = await CreateAsync("Untouched", "a@team.example");
        // A good operation comes first, so a refusal that wrote as it went would show.
        var body = $$"""{"Operations":[{"op":"add","path":"members","value":[{"value":"b@team.example"}]},{{operation}}]}""";

        using var response = await Scim.Http.PatchAsync($"Groups/{Id(group)}", new StringContent(body, System.Text.Encoding.UTF8, ScimClient.MEDIA_TYPE));

        await ShouldRefuseAsync(response, HttpStatusCode.BadRequest, scimType);
        var stored = await ReadGroupAsync(Id(group));
        Name(stored).ShouldBe("Untouched");
        Members(stored).ShouldBe(["a@team.example"]);
    }
}

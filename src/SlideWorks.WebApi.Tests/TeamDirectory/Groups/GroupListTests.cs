using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.TeamDirectory.Groups;

// GET /Groups (C3): pages, filters and excludedAttributes.
[TestFixture]
public class GroupListTests : GroupsFixture
{
    [Test]
    public async Task List_WhenPaged_ShouldAnswerEachGroupOnce()
    {
        var created = new List<string>();
        for (var i = 0; i < 5; i++)
        {
            created.Add(Id(await CreateAsync($"Paged {i}", $"paged{i}@team.example")));
        }
        var gone = Id(await CreateAsync("Paged and gone"));
        (await Scim.DeleteAsync($"Groups/{gone}")).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        var all = await ListAsync("count=500");
        var total = all.GetProperty("totalResults").GetInt32();

        var paged = new List<string>();
        for (var start = 1; start <= total; start += 2)
        {
            var page = await ListAsync($"startIndex={start}&count=2");
            page.GetProperty("totalResults").GetInt32().ShouldBe(total);
            page.GetProperty("startIndex").GetInt32().ShouldBe(start);
            page.GetProperty("itemsPerPage").GetInt32().ShouldBe(Resources(page).Count);
            paged.AddRange(Resources(page).Select(Id));
        }
        var past = await ListAsync($"startIndex={total + 1}");

        paged.ShouldBe(Resources(all).Select(Id));
        paged.ShouldBeUnique();
        paged.Count.ShouldBe(total);
        created.ShouldBeSubsetOf(paged);
        paged.ShouldNotContain(gone);
        (past.GetProperty("totalResults").GetInt32(), Resources(past).Count).ShouldBe((total, 0));
        Members(Resources(all).Single(g => Id(g) == created[3])).ShouldBe(["paged3@team.example"]);
    }

    [Test]
    public async Task List_WhenFilteredByNameOrExternalId_ShouldAnswerTheMatches()
    {
        const string quoted = "The \"A\" team \\ friends";
        var first = await CreateAsync("Twins");
        var second = await CreateAsync("Twins");
        var odd = await CreateAsync(quoted);

        var byName = await ListAsync(Filter($"displayName eq {JsonSerializer.Serialize("Twins")}"));
        var byQuoted = await ListAsync(Filter($"displayName eq {JsonSerializer.Serialize(quoted)}"));
        var byExternalId = await ListAsync(Filter($"externalId eq \"{ExternalId(second)}\""));
        var none = await ListAsync(Filter("externalId eq \"nothing\""));

        Resources(byName).Select(Id).ShouldBe([Id(first), Id(second)], ignoreOrder: true);
        byName.GetProperty("totalResults").GetInt32().ShouldBe(2);
        Resources(byQuoted).Select(Id).ShouldBe([Id(odd)]);
        Resources(byExternalId).Select(Id).ShouldBe([Id(second)]);
        none.GetProperty("totalResults").GetInt32().ShouldBe(0);
        none.GetProperty("Resources").GetArrayLength().ShouldBe(0);
    }

    [TestCase("members eq \"a@team.example\"")]
    [TestCase("displayName co \"a\"")]
    [TestCase("displayName eq \"a\" or externalId eq \"b\"")]
    public async Task List_WhenTheFilterIsAnother_ShouldBeRefused(string filter)
    {
        using var response = await Scim.GetAsync($"Groups?{Filter(filter)}");

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        await ShouldRefuseAsync(response, HttpStatusCode.BadRequest, "invalidFilter");
    }

    [Test]
    public async Task List_WhenMembersAreExcluded_ShouldLeaveThemOut()
    {
        var group = await CreateAsync("Without members", "a@team.example");

        var list = await ListAsync($"excludedAttributes=members&{Filter($"externalId eq \"{ExternalId(group)}\"")}");
        var one = await Scim.Http.GetFromJsonAsync<JsonElement>($"Groups/{Id(group)}?excludedAttributes=members");

        var row = Resources(list).ShouldHaveSingleItem();
        Name(row).ShouldBe("Without members");
        row.TryGetProperty("members", out _).ShouldBeFalse();
        Name(one).ShouldBe("Without members");
        one.TryGetProperty("members", out _).ShouldBeFalse();
    }

    private static string Filter(string filter) => $"filter={Uri.EscapeDataString(filter)}";

    private static List<JsonElement> Resources(JsonElement list) => [.. list.GetProperty("Resources").EnumerateArray()];

    private async Task<JsonElement> ListAsync(string query)
    {
        using var response = await Scim.GetAsync($"Groups?{query}");
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return await ScimClient.ReadAsync(response);
    }
}

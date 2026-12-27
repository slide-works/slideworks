using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Tests.Dtos;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Accounts.Admin;

// Paging and search of the admin users list. The tests share one database, so each makes people under a token of its
// own and searches for it.
[TestFixture]
public class AdminUsersPagingTests : ApiTestFixture
{
    private const string USERS = "/api/admin/users";

    protected override TestUser SignedInAs => TestUser.Ada;

    [Test]
    public async Task List_WhenMoreThanAPage_ShouldGiveEveryMatchOnceFiftyAtATime()
    {
        var token = Token();
        // One name and one sign-in time for all of them, so only the id tells them apart.
        var ids = new List<Guid>();
        for (var i = 0; i < 53; i++)
        {
            ids.Add(await PersonAsync($"Tie {token}", $"tie-{i}-{token}@example.com"));
        }

        var first = await ListAsync($"q={token}");
        var second = await ListAsync($"q={token}&page=2");

        (Number(first, "total"), Number(first, "page"), Number(first, "pageSize")).ShouldBe((53, 1, 50));
        (Number(second, "total"), Number(second, "page"), Number(second, "pageSize")).ShouldBe((53, 2, 50));
        Ids(first).Count.ShouldBe(50);
        Ids(second).Count.ShouldBe(3);
        Ids(first).Concat(Ids(second)).ShouldBe(ids, ignoreOrder: true);
        Ids(await ListAsync($"q={token}&page=2")).ShouldBe(Ids(second));
    }

    [Test]
    public async Task List_WhenPeopleWait_ShouldPutThemOnTheFirstPage()
    {
        var token = Token();
        for (var i = 0; i < 50; i++)
        {
            await ApproveAsync(await PersonAsync($"Aaron {i:00} {token}", $"a-{i}-{token}@example.com"));
        }
        var rejected = await PersonAsync($"Abel {token}", $"abel-{token}@example.com");
        await ActAsync(rejected, "reject");
        var older = await PersonAsync($"Zed {token}", $"zed-{token}@example.com");
        Clock.Advance(TimeSpan.FromMinutes(1));
        var newer = await PersonAsync($"Yan {token}", $"yan-{token}@example.com");

        var first = await ListAsync($"q={token}");
        var second = await ListAsync($"q={token}&page=2");

        Ids(first).Take(2).ShouldBe([older, newer]);
        Names(first)[2].ShouldBe($"Aaron 00 {token}");
        Ids(second).Count.ShouldBe(3);
        Ids(second)[^1].ShouldBe(rejected);
    }

    [Test]
    public async Task List_WhenSearching_ShouldMatchPartOfNameOrEmailIgnoringCaseAndOuterSpaces()
    {
        var token = Token();
        var byName = await PersonAsync($"Morgan {token} Vale", "mv-one@example.com");
        var byEmail = await PersonAsync("Robin Ash", $"robin.{token}@example.com");

        var all = await ListAsync($"q={Uri.EscapeDataString($"  {token.ToUpperInvariant()}  ")}");

        Ids(all).ShouldBe([byName, byEmail], ignoreOrder: true);
        Ids(await ListAsync($"q={Uri.EscapeDataString($"gan {token} va")}")).ShouldBe([byName]);
        Ids(await ListAsync($"q={Uri.EscapeDataString($"BIN.{token}@EXAMPLE")}")).ShouldBe([byEmail]);
    }

    [TestCase("\u00D8yvind", "\u00F8yv")]
    [TestCase("\u00E9lodie", "\u00C9LOD")]
    [TestCase("\u0416anna", "\u0436AN")]
    public async Task List_WhenTheNameHasNonAsciiLetters_ShouldStillIgnoreCase(string name, string search)
    {
        var token = Token();
        var id = await PersonAsync($"{name} {token}", $"n-{token}@example.com");

        var view = await ListAsync($"q={Uri.EscapeDataString($"{search}")}");

        Ids(view).ShouldContain(id);
    }

    [TestCase("%")]
    [TestCase("_")]
    [TestCase("\\")]
    public async Task List_WhenTheSearchHasAWildcard_ShouldTakeItLiterally(string character)
    {
        var token = Token();
        var id = await PersonAsync($"Odd {character} {token}", $"odd-{token}@example.com");
        await PersonAsync($"Odd x {token}", $"plain-{token}@example.com");

        var view = await ListAsync($"q={Uri.EscapeDataString($"{character} {token}")}");
        var alone = await ListAsync($"q={Uri.EscapeDataString(character)}");

        Ids(view).ShouldBe([id]);
        Ids(alone).ShouldContain(id);
        Names(alone).ShouldAllBe(name => name.Contains(character));
    }

    [TestCase("page=99", 1)]
    [TestCase("page=0", 1)]
    [TestCase("page=-3", 1)]
    [TestCase("page=", 1)]
    public async Task List_WhenThePageIsOutsideTheList_ShouldGiveTheNearestPage(string page, int shown)
    {
        var token = Token();
        var id = await PersonAsync($"Solo {token}", $"solo-{token}@example.com");

        var view = await ListAsync($"q={token}&{page}");

        Number(view, "page").ShouldBe(shown);
        Ids(view).ShouldBe([id]);
    }

    [Test]
    public async Task List_WhenThePageIsPastTheEnd_ShouldGiveTheLastPage()
    {
        var token = Token();
        for (var i = 0; i < 51; i++)
        {
            await PersonAsync($"Past {token}", $"past-{i}-{token}@example.com");
        }

        var view = await ListAsync($"q={token}&page=2147483647");

        (Number(view, "page"), Ids(view).Count).ShouldBe((2, 1));
    }

    [Test]
    public async Task List_WhenThePageIsNotANumber_ShouldReturn400()
    {
        var response = await Client.GetAsync($"{USERS}?page=two");

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [Test]
    public async Task List_WhenNothingMatches_ShouldBeEmptyAndStillCountEveryoneWaiting()
    {
        await PersonAsync("Quiet Person", $"quiet-{Token()}@example.com");
        var everyone = await ListAsync("");

        var view = await ListAsync($"q={Token()}");

        (Number(view, "total"), Number(view, "page")).ShouldBe((0, 1));
        Ids(view).ShouldBeEmpty();
        Number(view, "pendingCount").ShouldBe(Number(everyone, "pendingCount"));
        Number(view, "pendingCount").ShouldBeGreaterThan(0);
        Number(view, "adminCount").ShouldBe(1);
    }

    [Test]
    public async Task Approve_WhenOnASearchedPage_ShouldAnswerWithThatPageAndCountEveryoneWaiting()
    {
        var token = Token();
        for (var i = 0; i < 52; i++)
        {
            await PersonAsync($"Wait {token}", $"wait-{i}-{token}@example.com");
        }
        var before = await ListAsync($"q={token}&page=2");
        var id = Ids(before)[0];

        var view = await ActAsync(id, $"approve?q={token}&page=2");

        JsonShape.AssertMatches(view, "admin-users.json", ScreenShapes.AdminUsers);
        (Number(view, "total"), Number(view, "page"), Ids(view).Count).ShouldBe((52, 2, 2));
        Number(view, "pendingCount").ShouldBe(Number(before, "pendingCount") - 1);
        // Approved now, so they sort after the 51 still waiting.
        Ids(view)[^1].ShouldBe(id);
        var row = view.GetProperty("users").EnumerateArray().Last();
        row.GetProperty("changedBy").GetString().ShouldBe(TestUser.Ada.Name);
    }

    [Test]
    public async Task List_WhenNotAdmin_ShouldRefuseASearchedPage()
    {
        using var sam = ClientFor(TestUser.Sam);

        var response = await sam.GetAsync($"{USERS}?q=a&page=2");

        response.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await response.Content.ReadFromJsonAsync<ErrorDto>())!.Error.ShouldBe("Admins only");
    }

    private static string Token() => Guid.NewGuid().ToString("N")[..12];

    private async Task<Guid> PersonAsync(string name, string email)
    {
        using var scope = Factory.Services.CreateScope();
        var user = await scope.ServiceProvider.GetRequiredService<IUserDirectory>().UpsertAsync($"sub-{email}", email, name, pictureUrl: null);
        return user.Id;
    }

    private async Task ApproveAsync(Guid id) => await ActAsync(id, "approve");

    private async Task<JsonElement> ActAsync(Guid id, string action)
    {
        var response = await Client.PostAsync($"{USERS}/{id}/{action}", content: null);
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private Task<JsonElement> ListAsync(string query) => Client.GetFromJsonAsync<JsonElement>($"{USERS}?{query}");

    private static int Number(JsonElement view, string name) => view.GetProperty(name).GetInt32();

    private static List<Guid> Ids(JsonElement view)
        => [.. view.GetProperty("users").EnumerateArray().Select(u => u.GetProperty("id").GetGuid())];

    private static List<string> Names(JsonElement view)
        => [.. view.GetProperty("users").EnumerateArray().Select(u => u.GetProperty("name").GetString()!)];
}

using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Features.TeamDirectory;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Tests.Dtos;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.TeamDirectory.Teams;

// The team routes of the Share dialog (C7) with a directory set up. The fixture's teams share one database, so each test
// puts a tag of its own in its team names.
[TestFixture]
public class TeamRoutesTests : ApiTestFixture
{
    private const string DIRECTORY = "Staff list";

    protected override Dictionary<string, string?> ExtraConfig => new(DirectoryOn.Config()) { [DirectorySettings.NAME] = DIRECTORY };

    [Test]
    public async Task Search_WhenNamesMatch_ShouldPutPrefixesFirst()
    {
        var tag = Tag();
        var second = await TeamSeed.GroupAsync(Factory, $"{tag} support", Fresh(), Fresh());
        var inside = await TeamSeed.GroupAsync(Factory, $"Alpha {tag}");
        var first = await TeamSeed.GroupAsync(Factory, $"{tag} platform", Fresh());
        var later = await TeamSeed.GroupAsync(Factory, $"Beta {tag}");
        var gone = await TeamSeed.GroupAsync(Factory, $"{tag} old");
        await TeamSeed.DeleteGroupAsync(Factory, gone);

        var view = await Client.GetFromJsonAsync<JsonElement>($"/api/teams?query=%20{tag.ToUpperInvariant()}%20");

        JsonShape.AssertMatches(view, "team-search.json", ScreenShapes.TeamSearch);
        view.GetProperty("directory").GetProperty("name").GetString().ShouldBe(DIRECTORY);
        var teams = view.GetProperty("teams").EnumerateArray().ToList();
        teams.Select(t => t.GetProperty("id").GetString()).ShouldBe([first, second, inside, later]);
        teams.Select(t => t.GetProperty("people").GetInt32()).ShouldBe([1, 2, 0, 0]);
    }

    [TestCase("100%", "100% club", "100 club")]
    [TestCase("a_b", "a_b", "axb")]
    [TestCase(@"c\d", @"c\d", "cd")]
    [TestCase("équipe", "Équipe", "Equipe")]
    public async Task Search_WhenTheQueryHoldsSpecialCharacters_ShouldMatchThemAsWritten(string query, string matching, string other)
    {
        var tag = Tag();
        var team = await TeamSeed.GroupAsync(Factory, $"{tag} {matching}");
        await TeamSeed.GroupAsync(Factory, $"{tag} {other}");

        var ids = await SearchAsync($"{tag} {query}");

        ids.ShouldBe([team]);
    }

    [Test]
    public async Task Search_WhenMoreThanTwentyMatch_ShouldAnswerTheFirstTwenty()
    {
        var tag = Tag();
        var made = new List<string>();
        for (var number = 0; number < 21; number++)
        {
            made.Add(await TeamSeed.GroupAsync(Factory, $"{tag} {number:00}"));
        }

        var ids = await SearchAsync(tag);

        ids.ShouldBe(made.Take(20));
    }

    [TestCase("")]
    [TestCase("?query=")]
    [TestCase("?query=%20%20")]
    public async Task Search_WhenTheQueryIsBlank_ShouldAnswerNoTeams(string queryString)
    {
        await TeamSeed.GroupAsync(Factory, $"{Tag()} platform");

        var view = await Client.GetFromJsonAsync<JsonElement>($"/api/teams{queryString}");

        view.GetProperty("teams").GetArrayLength().ShouldBe(0);
        view.GetProperty("directory").GetProperty("name").GetString().ShouldBe(DIRECTORY);
    }

    [Test]
    public async Task Teams_WhenSignedOut_ShouldAnswer401()
    {
        using var anonymous = ClientFor(TestUser.Anonymous);

        var search = await anonymous.GetAsync("/api/teams?query=a");
        var people = await anonymous.GetAsync("/api/teams/grp_none/people");
        var overlap = await anonymous.PostAsJsonAsync("/api/teams/overlap", new { teams = Array.Empty<string>(), emails = Array.Empty<string>() });

        new[] { search.StatusCode, people.StatusCode, overlap.StatusCode }.ShouldAllBe(status => status == HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task Teams_WhenThePersonIsPending_ShouldRefuse()
    {
        var team = await TeamSeed.GroupAsync(Factory, $"{Tag()} platform");
        using var pending = ClientFor(TestUser.NewPending());

        var search = await pending.GetAsync("/api/teams?query=a");
        var people = await pending.GetAsync($"/api/teams/{team}/people");
        var overlap = await pending.PostAsJsonAsync("/api/teams/overlap", new { teams = new[] { team }, emails = Array.Empty<string>() });

        new[] { search.StatusCode, people.StatusCode, overlap.StatusCode }.ShouldAllBe(status => status == HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task People_WhenSomeHaveAccounts_ShouldListThemByNameThenTheRestByEmail()
    {
        await using (var scope = Factory.Services.CreateAsyncScope())
        {
            await TestPeople.SignInAsync(scope.ServiceProvider, TestUser.Sam);
            await TestPeople.SignInAsync(scope.ServiceProvider, TestUser.Alex);
            await scope.ServiceProvider.GetRequiredService<IUserDirectory>().UpsertAsync("sub-zed", "abe@team.example", "Zed Young", pictureUrl: null);
        }
        var team = await TeamSeed.GroupAsync(
            Factory, "Payments platform", "lena@team.example", "abe@team.example", TestUser.Sam.Email, TestUser.Alex.Email, "ben@team.example", "gone@team.example");
        await TeamSeed.RemoveMemberAsync(Factory, team, "gone@team.example");

        var view = await Client.GetFromJsonAsync<JsonElement>($"/api/teams/{team}/people");

        JsonShape.AssertMatches(view, "team-people.json", ScreenShapes.TeamPeople);
        view.GetProperty("name").GetString().ShouldBe("Payments platform");
        view.GetProperty("total").GetInt32().ShouldBe(5);
        view.GetProperty("people").EnumerateArray().Select(p => (p.GetProperty("email").GetString(), p.GetProperty("name").GetString())).ShouldBe(
        [
            (TestUser.Alex.Email, TestUser.Alex.Name),
            (TestUser.Sam.Email, TestUser.Sam.Name),
            ("abe@team.example", "Zed Young"),
            ("ben@team.example", null),
            ("lena@team.example", null),
        ]);
    }

    [Test]
    public async Task People_WhenTheTeamHasMoreThan500_ShouldAnswerTheFirst500AndTheTotal()
    {
        var emails = Enumerable.Range(0, 501).Select(i => $"p{i:000}@many.example").ToArray();
        var team = await TeamSeed.GroupAsync(Factory, "Everyone", emails);

        var view = await Client.GetFromJsonAsync<JsonElement>($"/api/teams/{team}/people");

        view.GetProperty("total").GetInt32().ShouldBe(501);
        view.GetProperty("people").EnumerateArray().Select(p => p.GetProperty("email").GetString()).ShouldBe(emails.Take(500));
    }

    [Test]
    public async Task People_WhenTheTeamIsGone_ShouldSayTheDirectorysName()
    {
        var team = await TeamSeed.GroupAsync(Factory, "Payments", Fresh());
        await TeamSeed.DeleteGroupAsync(Factory, team);

        var deleted = await Client.GetAsync($"/api/teams/{team}/people");
        var unknown = await Client.GetAsync("/api/teams/grp_nothing/people");

        foreach (var response in new[] { deleted, unknown })
        {
            response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
            (await response.Content.ReadFromJsonAsync<ErrorDto>())!.Error.ShouldBe($"That team is no longer in {DIRECTORY}.");
        }
    }

    [Test]
    public async Task Overlap_WhenSomeIdsAreUnknown_ShouldAnswerOnlyLiveMemberships()
    {
        var both = Fresh();
        var one = Fresh();
        var left = Fresh();
        var first = await TeamSeed.GroupAsync(Factory, "Payments", both, one, left);
        var second = await TeamSeed.GroupAsync(Factory, "Platform", both);
        var gone = await TeamSeed.GroupAsync(Factory, "Old", both);
        await TeamSeed.DeleteGroupAsync(Factory, gone);
        await TeamSeed.RemoveMemberAsync(Factory, first, left);

        var response = await Client.PostAsJsonAsync(
            "/api/teams/overlap",
            new { teams = new[] { second, "grp_nothing", gone, first }, emails = new[] { $" {one.ToUpperInvariant()} ", both, left, "nobody@team.example" } });

        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        var overlap = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("overlap").EnumerateArray()
            .Select(o => (o.GetProperty("team").GetString()!, o.GetProperty("email").GetString()!)).ToList();
        overlap.ShouldBe([(second, both), .. new[] { both, one }.Order(StringComparer.Ordinal).Select(email => (first, email))]);
    }

    [TestCase(51, 1, "teams: at most 50")]
    [TestCase(1, 51, "emails: at most 50")]
    public async Task Overlap_WhenAListPassesFifty_ShouldRefuse(int teams, int emails, string message)
    {
        var response = await Client.PostAsJsonAsync(
            "/api/teams/overlap",
            new { teams = Enumerable.Range(0, teams).Select(i => $"grp_{i}"), emails = Enumerable.Range(0, emails).Select(i => $"p{i}@team.example") });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadFromJsonAsync<ErrorDto>())!.Error.ShouldBe(message);
    }

    private static string Tag() => $"t{Guid.NewGuid().ToString("N")[..10]}";

    private static string Fresh() => $"r-{Guid.NewGuid():N}@recipient.example";

    private async Task<IReadOnlyList<string>> SearchAsync(string query)
    {
        var view = await Client.GetFromJsonAsync<JsonElement>($"/api/teams?query={Uri.EscapeDataString(query)}");
        return view.GetProperty("teams").EnumerateArray().Select(t => t.GetProperty("id").GetString()!).ToList();
    }
}

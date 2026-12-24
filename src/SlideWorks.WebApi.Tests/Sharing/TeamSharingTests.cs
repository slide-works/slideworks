using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Sharing.Lists;
using SlideWorks.WebApi.Features.Sharing.Mcp;
using SlideWorks.WebApi.Infrastructure.Mail;
using SlideWorks.WebApi.Tests.Sharing.Email;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Sharing;

// Teams on a deck's list, saved by the dialog's PUT and by set_sharing (C8). What a team lets its members open is pinned
// with the access rules. Every test uses teams, people and sharers of its own, since the directory is shared.
[TestFixture]
public class TeamSharingTests : ApiTestFixture
{
    private static readonly TimeSpan WAIT = TimeSpan.FromSeconds(20);

    private readonly FakeMailSender _mail = new();

    protected override Dictionary<string, string?> ExtraConfig => new(DirectoryOn.Config());

    protected override Action<IServiceCollection>? ConfigureTestServices => services => services
        .AddSingleton(_mail).AddSingleton<IMailSender>(new SignallingMailSender(_mail));

    [Test]
    public async Task Put_WhenATeamIsAdded_ShouldGiveItAccessAndEmailNobody()
    {
        using var sharer = ClientFor(TestUser.NewApproved());
        var deck = await SharingApi.CreateDeckAsync(sharer);
        var members = ShareLimitApi.NewEmails(60);
        var name = Named("Payments platform");
        var team = await TeamSeed.GroupAsync(Factory, name, [.. members]);

        var saved = await SaveAsync(sharer, deck, new { level = "named", people = Array.Empty<object>(), teams = new[] { Entry(team, "write") } });

        JsonShape.AssertMatches(saved, "sharing.json", ScreenShapes.Sharing);
        Teams(saved).ShouldBe([(team, name, "write", 60, 60, false)]);
        saved.GetProperty("directory").ValueKind.ShouldBe(JsonValueKind.Object);
        (await SummaryAsync(sharer, deck)).ShouldBe($"changed sharing: Private → Named people (+{name} write)");

        // Ten new people, the whole hour's limit, still fit after a team of 60.
        var ten = ShareLimitApi.NewEmails(10);
        await SaveAsync(sharer, deck, new { level = "named", viewers = ten });
        // Mail goes out in order, so once the last of the ten has theirs, the team's share has been handled.
        var sender = (SignallingMailSender)Factory.Services.GetRequiredService<IMailSender>();
        await sender.WaitUntilAsync(() => _mail.SentTo(ten[^1]).Count > 0, WAIT);
        _mail.SentTo(ten[^1]).Count.ShouldBe(1);
        members.SelectMany(_mail.SentTo).ShouldBeEmpty();
    }

    [Test]
    public async Task Put_WhenTeamsAreLeftOut_ShouldKeepThem()
    {
        using var sharer = ClientFor(TestUser.NewApproved());
        var deck = await SharingApi.CreateDeckAsync(sharer);
        var name = Named("Design");
        var team = await TeamSeed.GroupAsync(Factory, name, ShareLimitApi.NewEmails(2).ToArray());
        await SaveAsync(sharer, deck, new { level = "named", viewers = Array.Empty<string>(), teams = new[] { Entry(team, "write") } });

        var older = await SaveAsync(sharer, deck, new { level = "link", viewers = ShareLimitApi.NewEmails(1) });

        Teams(older).Select(t => (t.Id, t.Access)).ShouldBe([(team, "write")]);
        (await SummaryAsync(sharer, deck)).ShouldNotContain(name);

        var emptied = await SaveAsync(sharer, deck, new { level = "link", viewers = Array.Empty<string>(), teams = Array.Empty<object>() });

        Teams(emptied).ShouldBeEmpty();
        (await SummaryAsync(sharer, deck)).ShouldContain($"-{name}");

        var again = await SaveAsync(sharer, deck, new { level = "link", viewers = Array.Empty<string>(), teams = new[] { Entry(team, "read") } });

        Teams(again).Select(t => (t.Id, t.Access)).ShouldBe([(team, "read")]);
        (await SummaryAsync(sharer, deck)).ShouldBe($"changed sharing: Anyone with the link (+{name})");
    }

    [Test]
    public async Task Put_WhenAPersonIsAlsoInATeam_ShouldKeepBoth()
    {
        using var sharer = ClientFor(TestUser.NewApproved());
        var deck = await SharingApi.CreateDeckAsync(sharer);
        var person = ShareLimitApi.NewEmails(1)[0];
        var name = Named("Support");
        var team = await TeamSeed.GroupAsync(Factory, name, person);
        await SaveAsync(sharer, deck, new { level = "named", people = new[] { new { email = person, access = "read" } }, teams = new[] { Entry(team, "read") } });
        await TeamSeed.AddMemberAsync(Factory, team, ShareLimitApi.NewEmails(1)[0]);

        var saved = await SaveAsync(sharer, deck, new { level = "named", people = new[] { new { email = person, access = "read" } }, teams = new[] { Entry(team, "write") } });

        saved.GetProperty("people").EnumerateArray().Select(p => p.GetProperty("email").GetString()).ShouldBe([person]);
        Teams(saved).ShouldBe([(team, name, "write", 2, 1, false)]);
        (await SummaryAsync(sharer, deck)).ShouldBe($"changed sharing: Named people ({name} read → write)");
    }

    [Test]
    public async Task Put_WhenPeopleAndTeamsPassFifty_ShouldRefuseAndSaveNothing()
    {
        using var sharer = ClientFor(TestUser.NewApproved());
        var deck = await SharingApi.CreateDeckAsync(sharer);
        var team = await TeamSeed.GroupAsync(Factory, Named("Data"));
        var people = ShareLimitApi.NewEmails(50);

        var refused = await SharingApi.PutAsync(sharer, deck, new { level = "named", viewers = people, teams = new[] { Entry(team, "read") } });

        refused.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ShareLimitApi.ErrorAsync(refused)).ShouldBe(ShareList.TOO_MANY);
        var view = await ViewAsync(sharer, deck);
        view.GetProperty("level").GetString().ShouldBe("private");
        view.GetProperty("people").GetArrayLength().ShouldBe(0);
        Teams(view).ShouldBeEmpty();
    }

    [Test]
    public async Task Put_WhenATeamIsDeletedAfterTheDialogReadIt_ShouldRefuseANewOneAndKeepAListedOne()
    {
        using var sharer = ClientFor(TestUser.NewApproved());
        var deck = await SharingApi.CreateDeckAsync(sharer);
        var listed = await TeamSeed.GroupAsync(Factory, Named("Listed"), ShareLimitApi.NewEmails(1)[0]);
        var late = await TeamSeed.GroupAsync(Factory, Named("Late"));
        await SaveAsync(sharer, deck, new { level = "named", viewers = Array.Empty<string>(), teams = new[] { Entry(listed, "read") } });
        await TeamSeed.DeleteGroupAsync(Factory, listed);
        await TeamSeed.DeleteGroupAsync(Factory, late);

        var refused = await SharingApi.PutAsync(sharer, deck, new { level = "link", viewers = Array.Empty<string>(), teams = new[] { Entry(listed, "read"), Entry(late, "read") } });
        var kept = await SaveAsync(sharer, deck, new { level = "link", viewers = Array.Empty<string>(), teams = new[] { Entry(listed, "read") } });

        refused.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ShareLimitApi.ErrorAsync(refused)).ShouldStartWith("teams: that team is no longer in ");
        Teams(kept).Select(t => (t.Id, t.People, t.Gone)).ShouldBe([(listed, 0, true)]);
    }

    [Test]
    public async Task Put_WhenOneSaveAddsATeamAndAnotherRemovesOne_ShouldStoreOneOfThem()
    {
        using var sharer = ClientFor(TestUser.NewApproved());
        var deck = await SharingApi.CreateDeckAsync(sharer);
        var first = await TeamSeed.GroupAsync(Factory, Named("First"));
        var second = await TeamSeed.GroupAsync(Factory, Named("Second"));
        object Body(params object[] teams) => new { level = "named", viewers = Array.Empty<string>(), teams };
        await SaveAsync(sharer, deck, Body(Entry(first, "read")));

        var answers = await Task.WhenAll(
            SharingApi.PutAsync(sharer, deck, Body(Entry(first, "read"), Entry(second, "read"))),
            SharingApi.PutAsync(sharer, deck, Body()));

        answers.Select(a => a.StatusCode).ShouldBe([HttpStatusCode.OK, HttpStatusCode.OK]);
        var stored = Teams(await ViewAsync(sharer, deck)).Select(t => t.Id).Order().ToList();
        if (stored.Count > 0)
        {
            stored.ShouldBe(new[] { first, second }.Order());
        }
    }

    [Test]
    public async Task SetSharing_WhenATeamIsNamed_ShouldAddIt()
    {
        var user = TestUser.NewApproved();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, user, "Claude");
        var deck = await DeckSeed.CreateDeckAsync(agent);
        var name = Named("Platform 🚀");
        var team = await TeamSeed.GroupAsync(Factory, name, ShareLimitApi.NewEmails(1)[0]);
        var other = await TeamSeed.GroupAsync(Factory, Named("Other"));

        var wire = await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, "set_sharing", JsonSerializer.Serialize(new
        {
            deck,
            level = "named",
            teams = new[] { new { team = name.ToUpperInvariant(), access = "write" } },
        }));
        var (isError, second) = await agent.CallToolAsync("set_sharing", new { deck, teams = new[] { new { team = other, access = "read" } } });
        var (_, unchanged) = await agent.CallToolAsync("set_sharing", new { deck, level = "link" });

        McpWire.TextOf(wire).ShouldContain(team);
        isError.ShouldBeFalse(second.ToString());
        Teams(second).Select(t => (t.Id, t.Access)).ShouldBe([(other, "read"), (team, "write")], ignoreOrder: true);
        Teams(unchanged).Select(t => t.Id).ShouldBe([other, team], ignoreOrder: true);
    }

    [Test]
    public async Task SetSharing_WhenRemove_ShouldTakeTheTeamOffEvenWhenTheDirectoryDeletedIt()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.NewApproved(), "Claude");
        var deck = await DeckSeed.CreateDeckAsync(agent);
        var name = Named("Retired");
        var team = await TeamSeed.GroupAsync(Factory, name);
        await agent.CallToolAsync("set_sharing", new { deck, level = "named", teams = new[] { new { team, access = "read" } } });
        await TeamSeed.DeleteGroupAsync(Factory, team);

        var (isError, result) = await agent.CallToolAsync("set_sharing", new { deck, teams = new[] { new { team = name, access = "remove" } } });

        isError.ShouldBeFalse(result.ToString());
        Teams(result).ShouldBeEmpty();
    }

    [Test]
    public async Task SetSharing_WhenNoTeamMatches_ShouldRefuseWithAtMostFiveCandidates()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.NewApproved(), "Claude");
        var deck = await DeckSeed.CreateDeckAsync(agent);
        var stem = Named("Guild");
        var ids = new List<string>();
        for (var i = 1; i <= 6; i++)
        {
            ids.Add(await TeamSeed.GroupAsync(Factory, $"{stem} {i}"));
        }

        var (isError, result) = await agent.CallToolAsync("set_sharing", new { deck, level = "named", teams = new[] { new { team = stem, access = "read" } } });

        isError.ShouldBeTrue();
        result.GetString().ShouldBe($"teams: no team is called \"{stem}\"; try {string.Join(", ", ids.Take(5).Select((id, i) => $"{stem} {i + 1} ({id})"))}");
        (await AgentViewAsync(agent, deck)).GetProperty("level").GetString().ShouldBe("private");
    }

    [Test]
    public async Task SetSharing_WhenTwoTeamsMatch_ShouldRefuseWithBothIds()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.NewApproved(), "Claude");
        var deck = await DeckSeed.CreateDeckAsync(agent);
        var name = Named("Twins");
        string[] ids = [await TeamSeed.GroupAsync(Factory, name), await TeamSeed.GroupAsync(Factory, name)];

        var (isError, result) = await agent.CallToolAsync("set_sharing", new { deck, teams = new[] { new { team = name, access = "read" } } });

        isError.ShouldBeTrue();
        result.GetString().ShouldBe($"teams: more than one team is called \"{name}\"; give an id: {string.Join(", ", ids.Order(StringComparer.Ordinal).Select(id => $"{name} ({id})"))}");
    }

    [TestCase("""[{"team":"x","access":"owner"}]""", "teams: access must be \"read\", \"write\" or \"remove\"")]
    [TestCase("""[{"team":"x"}]""", "teams[0].access: required")]
    [TestCase("""[null]""", "teams: each entry needs team and access")]
    public async Task SetSharing_WhenATeamEntryIsBad_ShouldRefuse(string teams, string refusal)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.NewApproved(), "Claude");
        var deck = await DeckSeed.CreateDeckAsync(agent);

        var wire = await McpWire.CallToolAsync(Factory, agent.Tokens.AccessToken, "set_sharing", $$"""{"deck":"{{deck}}","teams":{{teams}}}""");

        wire.GetProperty("isError").GetBoolean().ShouldBeTrue();
        McpWire.TextOf(wire).ShouldBe(refusal);
    }

    [Test]
    public async Task SetSharing_WhenTeamsAreGivenWithATemplate_ShouldRefuse()
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.NewApproved(), "Claude");

        var (isError, result) = await agent.CallToolAsync("set_sharing", new { template = "tpl_missing", level = "link", teams = Array.Empty<object>() });

        isError.ShouldBeTrue();
        result.GetString().ShouldBe(SetSharingTool.TEAMS_ON_TEMPLATE);
    }

    // A team's name that no other test uses.
    private static string Named(string stem) => $"{stem} {Guid.NewGuid():N}"[..(stem.Length + 9)];

    private static object Entry(string id, string access) => new { id, access };

    private static async Task<JsonElement> SaveAsync(HttpClient owner, string deck, object body)
    {
        var response = await SharingApi.PutAsync(owner, deck, body);
        var text = await response.Content.ReadAsStringAsync();
        response.StatusCode.ShouldBe(HttpStatusCode.OK, text);
        return JsonDocument.Parse(text).RootElement.Clone();
    }

    // What the deck's owner has stored, read back through the agent, since the owner here is nobody's HTTP client.
    private static async Task<JsonElement> AgentViewAsync(McpTestClient agent, string deck)
        => (await agent.CallToolAsync("set_sharing", new { deck })).Json;

    private static Task<JsonElement> ViewAsync(HttpClient owner, string deck)
        => owner.GetFromJsonAsync<JsonElement>($"/api/decks/{deck}/sharing");

    private static List<(string Id, string Name, string Access, int People, int PeopleWhenShared, bool Gone)> Teams(JsonElement view)
        => view.GetProperty("teams").EnumerateArray().Select(t => (
            t.GetProperty("id").GetString()!,
            t.GetProperty("name").GetString()!,
            t.GetProperty("access").GetString()!,
            t.GetProperty("people").GetInt32(),
            t.GetProperty("peopleWhenShared").GetInt32(),
            t.GetProperty("gone").GetBoolean())).ToList();

    private static async Task<string> SummaryAsync(HttpClient owner, string deck)
        => (await DeckSeed.ActivityAsync(owner, deck))[0].GetProperty("summary").GetString()!;
}

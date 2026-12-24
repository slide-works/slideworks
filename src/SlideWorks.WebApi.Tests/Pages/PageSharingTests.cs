using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Infrastructure.Mail;
using SlideWorks.WebApi.Tests.Playbooks;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Sharing.Email;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Pages;

// A page's share list through GET and PUT /api/pages/{id}/sharing, and what the pages routes make of it (C8, C9). Every test
// uses people of its own, as the fixture's database is shared. Playbooks and parts are seeded with PlaybookRowSeed.
[TestFixture]
public class PageSharingTests : ApiTestFixture
{
    private static readonly TimeSpan WAIT = TimeSpan.FromSeconds(20);

    private readonly FakeMailSender _mail = new();

    protected override Dictionary<string, string?> ExtraConfig => new(DirectoryOn.Config());

    protected override Action<IServiceCollection>? ConfigureTestServices => services => services
        .AddSingleton(_mail).AddSingleton<IMailSender>(new SignallingMailSender(_mail));

    [Test]
    public async Task Get_WhenShared_ShouldOpenForPeopleAndTeams()
    {
        var (owner, editor, member, stranger) = (TestUser.NewApproved(), TestUser.NewApproved(), TestUser.NewApproved(), TestUser.NewApproved());
        var name = $"Design {Guid.NewGuid():N}";
        var team = await TeamSeed.GroupAsync(Factory, name, member.Email);
        var id = await PageAsync(owner);

        await ShareAsync(owner, id, "named", people: [(editor, "write")], teams: [(team, "read")]);

        var mine = await ViewAsync(editor, id);
        (mine.GetProperty("source").GetString(), mine.GetProperty("canEdit").GetBoolean(), mine.GetProperty("isOwner").GetBoolean()).ShouldBe(("shared", true, false));
        mine.GetProperty("through").ValueKind.ShouldBe(JsonValueKind.Null);
        mine.GetProperty("shared").ValueKind.ShouldBe(JsonValueKind.Null);
        var theirs = await ViewAsync(member, id);
        (theirs.GetProperty("source").GetString(), theirs.GetProperty("canEdit").GetBoolean()).ShouldBe(("shared", false));
        theirs.GetProperty("through").GetString().ShouldBe(name);

        var row = await RowAsync(editor, id);
        (row.GetProperty("source").GetString(), row.GetProperty("canEdit").GetBoolean()).ShouldBe(("shared", true));
        var teamRow = await RowAsync(member, id);
        (teamRow.GetProperty("canEdit").GetBoolean(), teamRow.GetProperty("through").GetString()).ShouldBe((false, name));
        var ownRow = await RowAsync(owner, id);
        ownRow.GetProperty("shared").GetProperty("people").GetInt32().ShouldBe(1);
        ownRow.GetProperty("shared").GetProperty("teams").GetInt32().ShouldBe(1);

        using var saved = await ClientFor(editor).PutAsJsonAsync($"/api/pages/{id}", Form(mine, "Edited by a guest."));
        saved.StatusCode.ShouldBe(HttpStatusCode.OK);
        using var refused = await ClientFor(member).PutAsJsonAsync($"/api/pages/{id}", Form(await ViewAsync(member, id), "Not mine to edit."));
        refused.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await refused.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString().ShouldBe(PageErrorCodes.NOT_OWNER);
        (await ViewAsync(owner, id)).GetProperty("text").GetString().ShouldBe("Edited by a guest.");
        (await StatusAsync(stranger, $"/api/pages/{id}")).ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Get_WhenRead_ShouldMatchItsSample()
    {
        var (owner, viewer, stranger) = (TestUser.NewApproved(), TestUser.NewApproved(), TestUser.NewApproved());
        var team = await TeamSeed.GroupAsync(Factory, $"Platform {Guid.NewGuid():N}", viewer.Email);
        var id = await PageAsync(owner);
        await ShareAsync(owner, id, "named", people: [(viewer, "write")], teams: [(team, "read")]);

        var view = await ClientFor(owner).GetFromJsonAsync<JsonElement>($"/api/pages/{id}/sharing");

        JsonShape.AssertMatches(view, "item-sharing.json", ScreenShapes.ItemSharing);
        view.GetProperty("level").GetString().ShouldBe("named");
        view.GetProperty("everyone").ValueKind.ShouldBe(JsonValueKind.Null);
        view.GetProperty("people").EnumerateArray().Single().GetProperty("email").GetString().ShouldBe(viewer.Email);
        view.GetProperty("teams").EnumerateArray().Single().GetProperty("id").GetString().ShouldBe(team);
        view.GetProperty("owner").GetProperty("email").GetString().ShouldBe(owner.Email);
        view.GetProperty("link").GetString()!.ShouldEndWith($"/playbooks/pages/{id}");
        view.GetProperty("privatePages").GetArrayLength().ShouldBe(0);
        using var theirs = await ClientFor(viewer).GetAsync($"/api/pages/{id}/sharing");
        theirs.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await theirs.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString().ShouldBe(PageErrorCodes.NOT_OWNER);
        using var put = await PutAsync(viewer, id, new { level = "public", people = Array.Empty<object>(), confirm = true });
        put.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await StatusAsync(stranger, $"/api/pages/{id}/sharing")).ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Put_WhenLeavingPublic_ShouldAskFirst()
    {
        var (owner, losing, kept) = (TestUser.NewApproved(), TestUser.NewApproved(), TestUser.NewApproved());
        var id = await PageAsync(owner, Visibility.Public);
        var ownPublic = await PlaybookAsync(owner, id, Visibility.Public);
        await PlaybookAsync(losing, id, Visibility.Private);
        await PlaybookAsync(kept, id, Visibility.Private);
        var body = new { level = "named", people = People((kept, "read")) };

        var asked = await ShareResultAsync(owner, id, body);

        asked.GetProperty("applied").GetBoolean().ShouldBeFalse();
        asked.GetProperty("othersLosing").GetInt32().ShouldBe(1);
        asked.GetProperty("playbooksMadePrivate").EnumerateArray().Select(p => p.GetProperty("id").GetString()).ShouldBe([ownPublic]);
        asked.GetProperty("sharing").GetProperty("level").GetString().ShouldBe("public");
        asked.GetProperty("sharing").GetProperty("people").GetArrayLength().ShouldBe(0);
        (await PlaybookLevelAsync(ownPublic)).ShouldBe(Visibility.Public);
        (await ViewAsync(losing, id)).GetProperty("source").GetString().ShouldBe("public");

        var done = await ShareResultAsync(owner, id, new { body.level, body.people, confirm = true });

        done.GetProperty("applied").GetBoolean().ShouldBeTrue();
        done.GetProperty("othersLosing").GetInt32().ShouldBe(1);
        (await PlaybookLevelAsync(ownPublic)).ShouldBe(Visibility.Private);
        (await StatusAsync(losing, $"/api/pages/{id}")).ShouldBe(HttpStatusCode.NotFound);
        // The one who stays on the list still has it in their playbook, and so still counts.
        var used = (await ViewAsync(owner, id)).GetProperty("usedIn");
        used.GetProperty("others").GetInt32().ShouldBe(1);
        var changed = await ChangedAtAsync(id);
        changed.ShouldNotBeNull();

        Clock.Advance(TimeSpan.FromMinutes(1));
        var closed = await ShareResultAsync(owner, id, new { level = "private", people = People((kept, "read")) });

        closed.GetProperty("applied").GetBoolean().ShouldBeTrue();
        closed.GetProperty("othersLosing").GetInt32().ShouldBe(1);
        (await ChangedAtAsync(id)).ShouldBe(changed);
        (await ViewAsync(owner, id)).GetProperty("usedIn").GetProperty("others").GetInt32().ShouldBe(0);
    }

    [Test]
    public async Task Put_WhenGoingPublic_ShouldAskFirst()
    {
        var owner = TestUser.NewApproved();
        var id = await PageAsync(owner);

        var asked = await ShareResultAsync(owner, id, new { level = "public", people = Array.Empty<object>() });

        asked.GetProperty("applied").GetBoolean().ShouldBeFalse();
        (await ViewAsync(owner, id)).GetProperty("visibility").GetString().ShouldBe("private");
    }

    [Test]
    public async Task UsedIn_WhenAPlaybookOwnerIsOnTheListThroughATeam_ShouldCountIt()
    {
        var (owner, other) = (TestUser.NewApproved(), TestUser.NewApproved());
        var team = await TeamSeed.GroupAsync(Factory, $"Ops {Guid.NewGuid():N}", other.Email);
        var id = await PageAsync(owner);
        await PlaybookAsync(other, id, Visibility.Private);
        (await ViewAsync(owner, id)).GetProperty("usedIn").GetProperty("others").GetInt32().ShouldBe(0);

        await ShareAsync(owner, id, "named", teams: [(team, "read")]);

        (await ViewAsync(owner, id)).GetProperty("usedIn").GetProperty("others").GetInt32().ShouldBe(1);
        (await RowAsync(owner, id)).GetProperty("usedIn").GetProperty("playbooks").GetInt32().ShouldBe(1);
        var removed = await ShareResultAsync(owner, id, new { level = "named", people = Array.Empty<object>(), teams = Array.Empty<object>() });
        removed.GetProperty("othersLosing").GetInt32().ShouldBe(1);
    }

    [Test]
    public async Task Put_WhenPeopleAreAdded_ShouldEmailThemAndCountTheLimit()
    {
        var owner = TestUser.NewApproved();
        var id = await PageAsync(owner);
        var members = ShareLimitApi.NewEmails(60);
        var team = await TeamSeed.GroupAsync(Factory, $"Payments {Guid.NewGuid():N}", [.. members]);
        await ShareAsync(owner, id, "named", teams: [(team, "read")]);
        var ten = ShareLimitApi.NewEmails(10);

        await ShareResultAsync(owner, id, new { level = "named", people = Read(ten) });

        var sender = (SignallingMailSender)Factory.Services.GetRequiredService<IMailSender>();
        await sender.WaitUntilAsync(() => _mail.SentTo(ten[^1]).Count > 0, WAIT);
        _mail.SentTo(ten[^1]).Single().Subject.ShouldBe($"{owner.Name} shared a page with you");
        members.SelectMany(_mail.SentTo).ShouldBeEmpty();
        using var eleventh = await PutAsync(owner, id, new { level = "named", people = Read([.. ten, ShareLimitApi.NewEmails(1)[0]]) });
        eleventh.StatusCode.ShouldBe(HttpStatusCode.TooManyRequests);
        (await ClientFor(owner).GetFromJsonAsync<JsonElement>($"/api/pages/{id}/sharing")).GetProperty("people").GetArrayLength().ShouldBe(10);
    }

    [Test]
    public async Task Put_WhenSomeoneIsRemovedAndAddedAgain_ShouldGiveAccessAgain()
    {
        var (owner, reader) = (TestUser.NewApproved(), TestUser.NewApproved());
        var id = await PageAsync(owner);
        await ShareAsync(owner, id, "named", people: [(reader, "read")]);

        await ShareAsync(owner, id, "named");
        (await StatusAsync(reader, $"/api/pages/{id}")).ShouldBe(HttpStatusCode.NotFound);
        await ShareAsync(owner, id, "named", people: [(reader, "write")]);

        (await ViewAsync(reader, id)).GetProperty("canEdit").GetBoolean().ShouldBeTrue();
    }

    [Test]
    public async Task Put_WhenTwoSavesRunAtOnce_ShouldBothSucceedAndKeepOneWholeList()
    {
        var (owner, both, first, second) = (TestUser.NewApproved(), TestUser.NewApproved(), TestUser.NewApproved(), TestUser.NewApproved());
        var id = await PageAsync(owner);
        var client = ClientFor(owner);

        var responses = await Task.WhenAll(
            client.PutAsJsonAsync($"/api/pages/{id}/sharing", new { level = "named", people = People((both, "read"), (first, "read")) }),
            client.PutAsJsonAsync($"/api/pages/{id}/sharing", new { level = "named", people = People((both, "read"), (second, "read")) }));

        responses.Select(r => r.StatusCode).ShouldBe([HttpStatusCode.OK, HttpStatusCode.OK]);
        var emails = (await client.GetFromJsonAsync<JsonElement>($"/api/pages/{id}/sharing")).GetProperty("people")
            .EnumerateArray().Select(p => p.GetProperty("email").GetString()).Order().ToList();
        emails.Count.ShouldBe(2);
        emails.ShouldContain(both.Email);
    }

    [TestCase("""{"level":"named","everyone":"write","people":[]}""", "everyone: a page can't let everyone edit it")]
    [TestCase("""{"level":"link","people":[]}""", "level: must be \"private\", \"public\" or \"named\"")]
    [TestCase("""{"level":"named","people":[{"email":"a@team.example"}]}""", "people: must be a list of { email, access } with access \"read\" or \"write\"")]
    [TestCase("""{"level":"named","people":[],"teams":[{"id":"grp_x","access":"own"}]}""", "teams: each entry needs id and access \"read\" or \"write\"")]
    [TestCase("""{"people":[]}""", "body: expected JSON { level, people }")]
    [TestCase("nonsense", "body: expected JSON { level, people }")]
    public async Task Put_WhenTheBodyIsWrong_ShouldSayWhichField(string body, string error)
    {
        var owner = TestUser.NewApproved();
        var id = await PageAsync(owner);

        using var response = await ClientFor(owner).PutAsync($"/api/pages/{id}/sharing", new StringContent(body, System.Text.Encoding.UTF8, "application/json"));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString().ShouldBe(error);
    }

    [Test]
    public async Task List_WhenPagesAreInAllThreeGroups_ShouldPageThroughEachOnce()
    {
        var (reader, owner) = (TestUser.NewApproved(), TestUser.NewApproved());
        var (marker, groups) = await ThreeGroupsAsync(reader, owner);
        var client = ClientFor(reader);

        var first = await client.GetFromJsonAsync<JsonElement>($"/api/pages?q={marker}");
        var cursor = first.GetProperty("nextCursor").GetString()!;
        var second = await client.GetFromJsonAsync<JsonElement>($"/api/pages?q={marker}&cursor={Uri.EscapeDataString(cursor)}");

        var rows = Rows(first).Concat(Rows(second)).ToList();
        rows.Count.ShouldBe(60);
        rows.Select(r => r.Id).Distinct().Count().ShouldBe(60);
        rows.Select(r => r.Source).ShouldBe([.. Enumerable.Repeat("yours", 20), .. Enumerable.Repeat("shared", 20), .. Enumerable.Repeat("public", 20)]);
        second.GetProperty("nextCursor").ValueKind.ShouldBe(JsonValueKind.Null);
        foreach (var scope in new[] { "yours", "shared", "public" })
        {
            var only = Rows(await client.GetFromJsonAsync<JsonElement>($"/api/pages?q={marker}&scope={scope}")).ToList();
            only.Select(r => r.Id).Order().ShouldBe(groups[scope].Order());
        }

        // A cursor given out before a page moved group is still one this list takes.
        await TeamSeed.PagePersonAsync(Factory, groups["public"][0], reader.Email);
        var later = await client.GetFromJsonAsync<JsonElement>($"/api/pages?q={marker}&cursor={Uri.EscapeDataString(cursor)}");
        Rows(later).Count().ShouldBe(10);
    }

    // 20 of the reader's own, 20 shared with them (named and public, by email and by team) and 20 public ones.
    private async Task<(string Marker, Dictionary<string, List<string>> Groups)> ThreeGroupsAsync(TestUser reader, TestUser owner)
    {
        var marker = $"m{Guid.NewGuid():N}"[..16];
        var team = await TeamSeed.GroupAsync(Factory, $"Readers {marker}", reader.Email);
        var groups = new Dictionary<string, List<string>> { ["yours"] = [], ["shared"] = [], ["public"] = [] };
        for (var n = 0; n < 20; n++)
        {
            groups["yours"].Add(await PageAsync(reader, name: marker));
            groups["public"].Add(await PageAsync(owner, Visibility.Public, marker));
            var shared = await PageAsync(owner, n % 2 == 0 ? Visibility.Named : Visibility.Public, marker);
            if (n % 4 < 2)
            {
                await TeamSeed.PagePersonAsync(Factory, shared, reader.Email);
            }
            else
            {
                await TeamSeed.PageGrantAsync(Factory, shared, team);
            }
            groups["shared"].Add(shared);
        }
        return (marker, groups);
    }

    private static object Form(JsonElement view, string text) => new
    {
        name = view.GetProperty("name").GetString(),
        shortName = view.GetProperty("shortName").GetString(),
        purpose = view.GetProperty("purpose").GetString(),
        text,
        revision = view.GetProperty("revision").GetInt64(),
    };

    private static IEnumerable<(string Id, string Source)> Rows(JsonElement list)
        => list.GetProperty("pages").EnumerateArray().Select(r => (r.GetProperty("id").GetString()!, r.GetProperty("source").GetString()!));

    private Task<string> PageAsync(TestUser owner, Visibility visibility = Visibility.Private, string name = "Shared page")
        => PageRowSeed.PageAsync(Factory, owner, $"s{Guid.NewGuid():N}"[..20], name: name, visibility: visibility);

    private async Task<string> PlaybookAsync(TestUser owner, string pageId, Visibility visibility)
    {
        var playbook = await PlaybookRowSeed.PlaybookAsync(Factory, owner, $"pb{Guid.NewGuid():N}"[..20], visibility: visibility);
        await PlaybookRowSeed.PartsAsync(Factory, playbook, PlaybookSeedPart.Page(pageId));
        return playbook;
    }

    private static object[] People(params (TestUser Person, string Access)[] people)
        => [.. people.Select(p => new { email = p.Person.Email, access = p.Access })];

    private static object[] Read(IEnumerable<string> emails) => [.. emails.Select(email => new { email, access = "read" })];

    private Task<HttpResponseMessage> PutAsync(TestUser user, string id, object body) => ClientFor(user).PutAsJsonAsync($"/api/pages/{id}/sharing", body);

    private async Task<JsonElement> ShareResultAsync(TestUser owner, string id, object body)
    {
        using var response = await PutAsync(owner, id, body);
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private async Task ShareAsync(TestUser owner, string id, string level, (TestUser, string)[]? people = null, (string Id, string Access)[]? teams = null)
    {
        var result = await ShareResultAsync(owner, id, new
        {
            level,
            people = People(people ?? []),
            teams = (teams ?? []).Select(t => new { id = t.Id, access = t.Access }),
            confirm = true,
        });
        result.GetProperty("applied").GetBoolean().ShouldBeTrue();
    }

    private async Task<JsonElement> ViewAsync(TestUser user, string id) => await ClientFor(user).GetFromJsonAsync<JsonElement>($"/api/pages/{id}");

    private async Task<JsonElement> RowAsync(TestUser user, string id)
    {
        var shortName = (await ViewAsync(user, id)).GetProperty("shortName").GetString();
        var list = await ClientFor(user).GetFromJsonAsync<JsonElement>($"/api/pages?q={shortName}");
        return list.GetProperty("pages").EnumerateArray().Single(r => r.GetProperty("id").GetString() == id);
    }

    private async Task<HttpStatusCode> StatusAsync(TestUser user, string path)
    {
        using var response = await ClientFor(user).GetAsync(path);
        return response.StatusCode;
    }

    private async Task<Visibility> PlaybookLevelAsync(string id)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().Playbooks.Where(p => p.Id == id).Select(p => p.Visibility).SingleAsync();
    }

    private async Task<DateTimeOffset?> ChangedAtAsync(string id)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().Pages.Where(p => p.Id == id).Select(p => p.VisibilityChangedAt).SingleAsync();
    }
}

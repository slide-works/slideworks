using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.Sharing.Lists;
using SlideWorks.WebApi.Features.TeamDirectory.Data;
using SlideWorks.WebApi.Infrastructure.Mail;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Sharing.Email;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Playbooks.Sharing;

// GET and PUT /api/playbooks/{id}/sharing (C8, D10). Every test has owners, people, teams and pages of its own, since the
// app, the directory and the sharing limits are shared by the fixture.
[TestFixture]
[CancelAfter(60000)]
public class PlaybookSharingRouteTests : ApiTestFixture
{
    private static readonly TimeSpan WAIT = TimeSpan.FromSeconds(20);

    private readonly FakeMailSender _mail = new();

    protected override Dictionary<string, string?> ExtraConfig => new(DirectoryOn.Config());

    protected override Action<IServiceCollection>? ConfigureTestServices => services => services
        .AddSingleton(_mail).AddSingleton<IMailSender>(new SignallingMailSender(_mail));

    [Test]
    public async Task Put_WhenShared_ShouldAnswerTheSavedList()
    {
        var owner = TestUser.NewApproved();
        var id = await PlaybookAsync(owner);
        var team = await TeamSeed.GroupAsync(Factory, "Design", ShareLimitApi.NewEmails(2).ToArray());
        var before = await EditorAsync(owner, id);

        var result = await SaveAsync(owner, id, Body("named", people: [Person(TestUser.Alex.Email, "write")], teams: [Team(team)]));

        result.GetProperty("applied").GetBoolean().ShouldBeTrue();
        result.GetProperty("othersLosing").GetInt32().ShouldBe(0);
        result.GetProperty("playbooksMadePrivate").GetArrayLength().ShouldBe(0);
        var sharing = result.GetProperty("sharing");
        Text(sharing, "level").ShouldBe("named");
        People(sharing).ShouldBe([(TestUser.Alex.Email, "write")]);
        Teams(sharing).ShouldBe([(team, "read")]);
        (await GetAsync(owner, id)).GetRawText().ShouldBe(sharing.GetRawText());
        (await EditorAsync(TestUser.Alex, id)).GetProperty("canEdit").GetBoolean().ShouldBeTrue();
        var after = await EditorAsync(owner, id);
        after.GetProperty("revision").GetInt64().ShouldBe(before.GetProperty("revision").GetInt64());
        Text(after, "lastEdit").ShouldBe(Text(before, "lastEdit"));
    }

    [Test]
    public async Task Get_WhenRead_ShouldMatchItsSample()
    {
        var owner = TestUser.NewApproved();
        var id = await PlaybookAsync(owner);
        var page = await PageAsync(owner, Visibility.Private, "Stakeholder voice");
        await PartsAsync(id, page);
        var person = ShareLimitApi.NewEmails(1)[0];
        var team = await TeamSeed.GroupAsync(Factory, "Payments platform", ShareLimitApi.NewEmails(3).ToArray());
        await TeamSeed.SyncRunAsync(Factory, DirectorySyncResult.Synced, Clock.GetUtcNow());
        await SaveAsync(owner, id, Body("named", people: [Person(TestUser.Alex.Email, "write"), Person(person)], teams: [Team(team)]));

        var view = await GetAsync(owner, id);

        JsonShape.AssertMatches(view, "item-sharing.json", ScreenShapes.ItemSharing);
        Text(view, "level").ShouldBe("named");
        Text(view, "everyone").ShouldBe("read");
        view.GetProperty("privatePages").EnumerateArray().Select(p => p.GetString()).ShouldBe(["Stakeholder voice"]);
        Text(view.GetProperty("owner"), "email").ShouldBe(owner.Email);
        var link = new Uri(Text(view, "link")!);
        link.AbsolutePath.ShouldBe($"/playbooks/{id}");
        Text(view, "server").ShouldBe(link.Host);
        var teamRow = view.GetProperty("teams")[0];
        teamRow.GetProperty("people").GetInt32().ShouldBe(3);
        teamRow.GetProperty("peopleWhenShared").GetInt32().ShouldBe(3);
        teamRow.GetProperty("gone").GetBoolean().ShouldBeFalse();
    }

    [TestCase(Visibility.Private)]
    [TestCase(Visibility.Public)]
    public async Task Get_WhenNewOrPublicToday_ShouldReadEveryoneAsRead(Visibility level)
    {
        var owner = TestUser.NewApproved();
        var id = await PlaybookAsync(owner, level);

        var view = await GetAsync(owner, id);

        Text(view, "everyone").ShouldBe("read");
        view.GetProperty("people").GetArrayLength().ShouldBe(0);
    }

    [Test]
    public async Task Put_WhenEveryoneCanEdit_ShouldSaveIt()
    {
        var owner = TestUser.NewApproved();
        var id = await PlaybookAsync(owner);

        var open = await SaveAsync(owner, id, Body("public", everyone: "write"));
        var canEditWhenOpen = (await EditorAsync(TestUser.Mira, id)).GetProperty("canEdit").GetBoolean();
        var closed = await SaveAsync(owner, id, Body("private"));
        var back = await SaveAsync(owner, id, Body("public"));

        Text(open.GetProperty("sharing"), "everyone").ShouldBe("write");
        canEditWhenOpen.ShouldBeTrue();
        Text(closed.GetProperty("sharing"), "everyone").ShouldBe("write");
        Text(back.GetProperty("sharing"), "everyone").ShouldBe("write");
        (await EditorAsync(TestUser.Mira, id)).GetProperty("canEdit").GetBoolean().ShouldBeTrue();

        await SaveAsync(owner, id, Body("public", everyone: "read"));

        (await EditorAsync(TestUser.Mira, id)).GetProperty("canEdit").GetBoolean().ShouldBeFalse();
    }

    [Test]
    public async Task Put_WhenPublicWithAPrivatePage_ShouldRefuseAndSaveNothing()
    {
        var owner = TestUser.NewApproved();
        var id = await PlaybookAsync(owner);
        var mine = await PageAsync(owner, Visibility.Private, "Mine");
        var named = await PageAsync(owner, Visibility.Named, "Named one");
        var others = await PageAsync(TestUser.Mira, Visibility.Private, "Hers");
        var unused = await PageAsync(owner, Visibility.Private, "Not in it");
        await PartsAsync(id, mine, named, others);
        var person = ShareLimitApi.NewEmails(1)[0];
        var team = await TeamSeed.GroupAsync(Factory, "Refused", ShareLimitApi.NewEmails(1)[0]);
        object Wanted(bool make) => Body("public", "write", [Person(person)], [Team(team)], make);

        using var refused = await PutAsync(owner, id, Wanted(false));

        refused.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await refused.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString().ShouldBe("private_pages");
        var unsaved = await GetAsync(owner, id);
        Text(unsaved, "level").ShouldBe("private");
        Text(unsaved, "everyone").ShouldBe("read");
        unsaved.GetProperty("people").GetArrayLength().ShouldBe(0);
        unsaved.GetProperty("teams").GetArrayLength().ShouldBe(0);
        (await LevelsAsync(mine, named, others, unused)).ShouldBe([Visibility.Private, Visibility.Named, Visibility.Private, Visibility.Private]);
        _mail.SentTo(person).ShouldBeEmpty();

        var saved = await SaveAsync(owner, id, Wanted(true));

        Text(saved.GetProperty("sharing"), "level").ShouldBe("public");
        saved.GetProperty("sharing").GetProperty("privatePages").GetArrayLength().ShouldBe(0);
        (await LevelsAsync(mine, named, others, unused)).ShouldBe([Visibility.Public, Visibility.Public, Visibility.Private, Visibility.Private]);
    }

    [TestCase("private")]
    [TestCase("named")]
    public async Task Put_WhenNotGoingPublic_ShouldPublishNothing(string level)
    {
        var owner = TestUser.NewApproved();
        var id = await PlaybookAsync(owner);
        var page = await PageAsync(owner, Visibility.Private, "Stays");
        await PartsAsync(id, page);

        await SaveAsync(owner, id, Body(level, makePagesPublic: true));

        (await LevelsAsync(page)).ShouldBe([Visibility.Private]);
    }

    [Test]
    public async Task Put_WhenOverTheHourlyLimit_ShouldSaveMailAndPublishNothing()
    {
        var owner = TestUser.NewApproved();
        var id = await PlaybookAsync(owner);
        var page = await PageAsync(owner, Visibility.Private, "Stays private");
        await PartsAsync(id, page);
        var eleven = ShareLimitApi.NewEmails(11);

        using var refused = await PutAsync(owner, id, Body("public", "write", [.. eleven.Select(e => Person(e))], makePagesPublic: true));

        refused.StatusCode.ShouldBe(HttpStatusCode.TooManyRequests);
        var view = await GetAsync(owner, id);
        Text(view, "level").ShouldBe("private");
        Text(view, "everyone").ShouldBe("read");
        view.GetProperty("people").GetArrayLength().ShouldBe(0);
        (await LevelsAsync(page)).ShouldBe([Visibility.Private]);
        // Mail goes out in order, so once a later share's has arrived, a refused one's would have too.
        var later = ShareLimitApi.NewEmails(1)[0];
        await SaveAsync(owner, id, Body("named", people: [Person(later)]));
        await MailedAsync(later);
        eleven.SelectMany(_mail.SentTo).ShouldBeEmpty();
    }

    [Test]
    public async Task Put_WhenPeopleAreAdded_ShouldEmailThemAndCountTheLimit()
    {
        var owner = TestUser.NewApproved();
        var id = await PlaybookAsync(owner);
        var members = ShareLimitApi.NewEmails(60);
        var team = await TeamSeed.GroupAsync(Factory, "Big team", [.. members]);
        var ten = ShareLimitApi.NewEmails(10);

        // A team of 60 neither counts nor is mailed, so the whole hour's ten still fit, and resaving them counts nothing.
        await SaveAsync(owner, id, Body("named", teams: [Team(team)]));
        await SaveAsync(owner, id, Body("named", people: [.. ten.Select(e => Person(e))]));
        await SaveAsync(owner, id, Body("named", people: [.. ten.Select(e => Person(e, "write"))]));
        using var eleventh = await PutAsync(owner, id, Body("named", people: [.. ten.Append(ShareLimitApi.NewEmails(1)[0]).Select(e => Person(e))]));

        eleventh.StatusCode.ShouldBe(HttpStatusCode.TooManyRequests);
        await MailedAsync(ten[^1]);
        _mail.SentTo(ten[0]).ShouldHaveSingleItem().Subject.ShouldBe($"{owner.Name} shared a playbook with you");
        members.SelectMany(_mail.SentTo).ShouldBeEmpty();
    }

    [Test]
    public async Task Put_WhenRemovedAndAddedAgain_ShouldKeepTheRows()
    {
        var owner = TestUser.NewApproved();
        var id = await PlaybookAsync(owner);
        var person = TestUser.NewApproved();
        var team = await TeamSeed.GroupAsync(Factory, "Comes back", ShareLimitApi.NewEmails(1)[0]);
        var both = Body("named", people: [Person(person.Email)], teams: [Team(team)]);
        await SaveAsync(owner, id, both);

        await SaveAsync(owner, id, Body("named", teams: []));
        var removed = await RowsAsync(id);
        using var shut = await ClientFor(person).GetAsync($"/api/playbooks/{id}");
        await SaveAsync(owner, id, both);
        var restored = await RowsAsync(id);

        removed.ShouldBe((1, 0, 1, 0));
        shut.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        restored.ShouldBe((1, 1, 1, 1));
    }

    [Test]
    public async Task Put_WhenTwoSavesRace_ShouldStoreOneOfThem()
    {
        var owner = TestUser.NewApproved();
        var id = await PlaybookAsync(owner);
        var first = ShareLimitApi.NewEmails(2).Order(StringComparer.Ordinal).ToArray();
        var second = ShareLimitApi.NewEmails(2).Order(StringComparer.Ordinal).ToArray();

        var responses = await Task.WhenAll(
            PutAsync(owner, id, Body("named", people: [.. first.Select(e => Person(e))])),
            PutAsync(owner, id, Body("named", people: [.. second.Select(e => Person(e))])));

        responses.Select(r => r.StatusCode).ShouldBe([HttpStatusCode.OK, HttpStatusCode.OK]);
        var saved = People(await GetAsync(owner, id)).Select(p => p.Email).ToArray();
        new[] { string.Join(",", first), string.Join(",", second) }.ShouldContain(string.Join(",", saved));
    }

    [Test]
    public async Task Put_WhenFiftyOneEntries_ShouldRefuseAndSaveNothing()
    {
        var owner = TestUser.NewApproved();
        var id = await PlaybookAsync(owner);
        var page = await PageAsync(owner, Visibility.Private, "Not published");
        await PartsAsync(id, page);
        var team = await TeamSeed.GroupAsync(Factory, "One more", ShareLimitApi.NewEmails(1)[0]);

        using var response = await PutAsync(owner, id, Body("public", people: [.. ShareLimitApi.NewEmails(50).Select(e => Person(e))], teams: [Team(team)], makePagesPublic: true));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ShareLimitApi.ErrorAsync(response)).ShouldBe(ShareList.TOO_MANY);
        Text(await GetAsync(owner, id), "level").ShouldBe("private");
        (await LevelsAsync(page)).ShouldBe([Visibility.Private]);
    }

    [Test]
    public async Task Get_WhenPagesArePrivate_ShouldNameThem()
    {
        var owner = TestUser.NewApproved();
        var id = await PlaybookAsync(owner);
        var mine = await PageAsync(owner, Visibility.Private, "Used twice");
        var named = await PageAsync(owner, Visibility.Named, "Named one");
        var open = await PageAsync(owner, Visibility.Public, "Open one");
        var others = await PageAsync(TestUser.Mira, Visibility.Private, "Hers");
        await PartsAsync(id, mine, named, open, others, mine);

        var view = await GetAsync(owner, id);

        view.GetProperty("privatePages").EnumerateArray().Select(p => p.GetString()).ShouldBe(["Used twice", "Named one"]);
    }

    [Test]
    public async Task Put_WhenAnEditorAsks_ShouldRefuse()
    {
        var owner = TestUser.NewApproved();
        var id = await PlaybookAsync(owner, Visibility.Named);
        await TeamSeed.PlaybookPersonAsync(Factory, id, TestUser.Alex.Email, DeckViewerAccess.Write);

        using var read = await ClientFor(TestUser.Alex).GetAsync($"/api/playbooks/{id}/sharing");
        using var write = await PutAsync(TestUser.Alex, id, Body("public", "write"));

        foreach (var response in new[] { read, write })
        {
            response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
            (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString().ShouldBe("not_owner");
        }
        Text(await GetAsync(owner, id), "level").ShouldBe("named");
    }

    [Test]
    public async Task Put_WhenAStrangerAsks_ShouldBe404()
    {
        var owner = TestUser.NewApproved();
        var id = await PlaybookAsync(owner);

        using var read = await ClientFor(TestUser.Mira).GetAsync($"/api/playbooks/{id}/sharing");
        using var write = await PutAsync(TestUser.Mira, id, Body("public"));

        read.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        write.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        Text(await GetAsync(owner, id), "level").ShouldBe("private");
    }

    [Test]
    public async Task Put_WhenThePlaybookWasDeletedWhileOpen_ShouldBe404()
    {
        var owner = TestUser.NewApproved();
        var id = await PlaybookAsync(owner);
        await GetAsync(owner, id);
        await PlaybookRowSeed.DeletedAsync(Factory, id);
        var person = ShareLimitApi.NewEmails(1)[0];

        using var response = await PutAsync(owner, id, Body("named", people: [Person(person)]));

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await RowsAsync(id)).ShouldBe((0, 0, 0, 0));
    }

    [TestCase("""{"level":"link","people":[]}""", "level: must be \"private\", \"public\" or \"named\"")]
    [TestCase("""{"level":"public","everyone":"all","people":[]}""", "everyone: must be \"read\" or \"write\"")]
    [TestCase("""{"level":"named","people":[{"email":"a@b.example"}]}""", "people: must be a list of { email, access } with access \"read\" or \"write\"")]
    [TestCase("""{"level":"named","people":[],"teams":[{"id":"grp_x","access":"own"}]}""", "teams: must be a list of { id, access } with access \"read\" or \"write\"")]
    [TestCase("nonsense", "body: expected JSON { level, people }")]
    public async Task Put_WhenTheBodyIsBad_ShouldSayWhichField(string body, string error)
    {
        var owner = TestUser.NewApproved();
        var id = await PlaybookAsync(owner);
        using var content = new StringContent(body, System.Text.Encoding.UTF8, "application/json");

        using var response = await ClientFor(owner).PutAsync($"/api/playbooks/{id}/sharing", content);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await ShareLimitApi.ErrorAsync(response)).ShouldBe(error);
    }

    private static object Person(string email, string access = "read") => new { email, access };

    private static object Team(string id, string access = "read") => new { id, access };

    private static object Body(string level, string? everyone = null, object[]? people = null, object[]? teams = null, bool makePagesPublic = false)
        => new { level, everyone, people = people ?? [], teams, makePagesPublic };

    private static string? Text(JsonElement element, string property) => element.GetProperty(property).GetString();

    private static (string Email, string Access)[] People(JsonElement view)
        => [.. view.GetProperty("people").EnumerateArray().Select(p => (Text(p, "email")!, Text(p, "access")!))];

    private static (string Id, string Access)[] Teams(JsonElement view)
        => [.. view.GetProperty("teams").EnumerateArray().Select(t => (Text(t, "id")!, Text(t, "access")!))];

    private static string ShortName() => "s" + Guid.NewGuid().ToString("N")[..13];

    private Task<string> PlaybookAsync(TestUser owner, Visibility level = Visibility.Private)
        => PlaybookRowSeed.PlaybookAsync(Factory, owner, ShortName(), visibility: level);

    private Task<string> PageAsync(TestUser owner, Visibility level, string name)
        => PageRowSeed.PageAsync(Factory, owner, ShortName(), name: name, visibility: level);

    private Task PartsAsync(string playbookId, params string[] pages)
        => PlaybookRowSeed.PartsAsync(Factory, playbookId, [.. pages.Select(page => PlaybookSeedPart.Page(page, "Stored")), PlaybookSeedPart.Prompt()]);

    private Task<HttpResponseMessage> PutAsync(TestUser person, string id, object body)
        => ClientFor(person).PutAsJsonAsync($"/api/playbooks/{id}/sharing", body);

    private async Task<JsonElement> SaveAsync(TestUser person, string id, object body)
    {
        using var response = await PutAsync(person, id, body);
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private Task<JsonElement> GetAsync(TestUser person, string id)
        => ClientFor(person).GetFromJsonAsync<JsonElement>($"/api/playbooks/{id}/sharing");

    private Task<JsonElement> EditorAsync(TestUser person, string id)
        => ClientFor(person).GetFromJsonAsync<JsonElement>($"/api/playbooks/{id}");

    private async Task MailedAsync(string email)
    {
        var sender = (SignallingMailSender)Factory.Services.GetRequiredService<IMailSender>();
        await sender.WaitUntilAsync(() => _mail.SentTo(email).Count > 0, WAIT);
    }

    private async Task<Visibility[]> LevelsAsync(params string[] pages)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var levels = await db.Pages.AsNoTracking().Where(p => pages.Contains(p.Id)).ToDictionaryAsync(p => p.Id, p => p.Visibility);
        return [.. pages.Select(p => levels[p])];
    }

    private async Task<(int People, int LivePeople, int Teams, int LiveTeams)> RowsAsync(string playbookId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var people = await db.PlaybookPersonGrants.AsNoTracking().Where(g => g.PlaybookId == playbookId).ToListAsync();
        var teams = await db.PlaybookGroupGrants.AsNoTracking().Where(g => g.PlaybookId == playbookId).ToListAsync();
        return (people.Count, people.Count(g => g.RemovedAt == null), teams.Count, teams.Count(g => g.RemovedAt == null));
    }
}

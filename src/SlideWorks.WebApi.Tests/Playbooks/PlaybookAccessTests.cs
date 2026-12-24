using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Playbooks;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Playbooks;

// Sam owns every playbook. Alex is the person put on a list, by email or through a team; Mira is on none. The host has a team
// directory. Grants and levels are seeded by row and read through the public routes.
[TestFixture]
public class PlaybookAccessTests : ApiTestFixture
{
    protected override Dictionary<string, string?> ExtraConfig => new(DirectoryOn.Config());

    // C9's table for playbooks, cell by cell: level, who is asking, whether everyone can edit, what they get.
    private static readonly TestCaseData[] TABLE =
    [
        new TestCaseData(Visibility.Private, "owner", false, "edit").SetArgDisplayNames("Private, owner: edit"),
        new TestCaseData(Visibility.Private, "editPerson", false, "nothing").SetArgDisplayNames("Private, editPerson: nothing"),
        new TestCaseData(Visibility.Private, "editTeam", false, "nothing").SetArgDisplayNames("Private, editTeam: nothing"),
        new TestCaseData(Visibility.Private, "viewPerson", false, "nothing").SetArgDisplayNames("Private, viewPerson: nothing"),
        new TestCaseData(Visibility.Private, "viewTeam", false, "nothing").SetArgDisplayNames("Private, viewTeam: nothing"),
        new TestCaseData(Visibility.Private, "anyone", false, "nothing").SetArgDisplayNames("Private, anyone: nothing"),
        new TestCaseData(Visibility.Public, "owner", false, "edit").SetArgDisplayNames("Public, owner: edit"),
        new TestCaseData(Visibility.Public, "editPerson", false, "edit").SetArgDisplayNames("Public, editPerson: edit"),
        new TestCaseData(Visibility.Public, "editTeam", false, "edit").SetArgDisplayNames("Public, editTeam: edit"),
        new TestCaseData(Visibility.Public, "viewPerson", false, "view").SetArgDisplayNames("Public, viewPerson: view"),
        new TestCaseData(Visibility.Public, "viewTeam", false, "view").SetArgDisplayNames("Public, viewTeam: view"),
        new TestCaseData(Visibility.Public, "anyone", false, "view").SetArgDisplayNames("Public, anyone: view"),
        new TestCaseData(Visibility.Named, "owner", false, "edit").SetArgDisplayNames("Named, owner: edit"),
        new TestCaseData(Visibility.Named, "editPerson", false, "edit").SetArgDisplayNames("Named, editPerson: edit"),
        new TestCaseData(Visibility.Named, "editTeam", false, "edit").SetArgDisplayNames("Named, editTeam: edit"),
        new TestCaseData(Visibility.Named, "viewPerson", false, "view").SetArgDisplayNames("Named, viewPerson: view"),
        new TestCaseData(Visibility.Named, "viewTeam", false, "view").SetArgDisplayNames("Named, viewTeam: view"),
        new TestCaseData(Visibility.Named, "anyone", false, "nothing").SetArgDisplayNames("Named, anyone: nothing"),
        new TestCaseData(Visibility.Private, "anyone", true, "nothing").SetArgDisplayNames("Private, anyone, everyone can edit: nothing"),
        new TestCaseData(Visibility.Private, "viewPerson", true, "nothing").SetArgDisplayNames("Private, viewPerson, everyone can edit: nothing"),
        new TestCaseData(Visibility.Public, "anyone", true, "edit").SetArgDisplayNames("Public, anyone, everyone can edit: edit"),
        new TestCaseData(Visibility.Public, "viewPerson", true, "edit").SetArgDisplayNames("Public, viewPerson, everyone can edit: edit"),
        new TestCaseData(Visibility.Public, "viewTeam", true, "edit").SetArgDisplayNames("Public, viewTeam, everyone can edit: edit"),
        new TestCaseData(Visibility.Named, "anyone", true, "nothing").SetArgDisplayNames("Named, anyone, everyone can edit: nothing"),
        new TestCaseData(Visibility.Named, "viewPerson", true, "view").SetArgDisplayNames("Named, viewPerson, everyone can edit: view"),
    ];

    [TestCaseSource(nameof(TABLE))]
    public async Task Open_WhenSharedAtALevel_ShouldFollowTheTable(Visibility level, string who, bool everyoneCanEdit, string expected)
    {
        var (id, reader) = await SharedAsync(level, who, everyoneCanEdit);

        using var response = await ClientFor(reader).GetAsync($"/api/playbooks/{id}");

        if (expected == "nothing")
        {
            response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
            return;
        }
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var view = await response.Content.ReadFromJsonAsync<JsonElement>();
        view.GetProperty("canEdit").GetBoolean().ShouldBe(expected == "edit");
    }

    [TestCaseSource(nameof(TABLE))]
    public async Task Save_WhenSharedAtALevel_ShouldFollowTheTable(Visibility level, string who, bool everyoneCanEdit, string expected)
    {
        var (id, reader) = await SharedAsync(level, who, everyoneCanEdit);
        // The form is the owner's, so someone who can't open the playbook still sends a well-formed save.
        var view = await ClientFor(TestUser.Sam).GetFromJsonAsync<JsonElement>($"/api/playbooks/{id}");

        using var response = await ClientFor(reader).PutAsJsonAsync($"/api/playbooks/{id}", Update(view));

        response.StatusCode.ShouldBe(expected switch
        {
            "edit" => HttpStatusCode.OK,
            "view" => HttpStatusCode.BadRequest,
            _ => HttpStatusCode.NotFound,
        });
        if (expected == "view")
        {
            (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString().ShouldBe("not_owner");
        }
        var after = await ClientFor(TestUser.Sam).GetFromJsonAsync<JsonElement>($"/api/playbooks/{id}");
        after.GetProperty("name").GetString().ShouldBe(expected == "edit" ? "Changed" : view.GetProperty("name").GetString());
    }

    [TestCase(DeckViewerAccess.Read, DeckViewerAccess.Write)]
    [TestCase(DeckViewerAccess.Write, DeckViewerAccess.Read)]
    public async Task Open_WhenInTwoTeams_ShouldUseTheHigherAccess(DeckViewerAccess first, DeckViewerAccess second)
    {
        var id = await NamedAsync();
        await TeamSeed.PlaybookGrantAsync(Factory, id, await TeamAsync(), first);
        await TeamSeed.PlaybookGrantAsync(Factory, id, await TeamAsync(), second);

        (await CanEditOverHttpAsync(id)).ShouldBeTrue();
    }

    [TestCase(DeckViewerAccess.Read, DeckViewerAccess.Write)]
    [TestCase(DeckViewerAccess.Write, DeckViewerAccess.Read)]
    public async Task Open_WhenOnTheListByEmailAndByTeam_ShouldUseTheHigherAccess(DeckViewerAccess byEmail, DeckViewerAccess byTeam)
    {
        var id = await NamedAsync();
        await TeamSeed.PlaybookPersonAsync(Factory, id, TestUser.Alex.Email, byEmail);
        await TeamSeed.PlaybookGrantAsync(Factory, id, await TeamAsync(), byTeam);

        (await CanEditOverHttpAsync(id)).ShouldBeTrue();
    }

    // The routes look the playbook up first, so only a direct call shows that CanEditAsync refuses on its own.
    [Test]
    public async Task CanEdit_WhenPrivateWithEditGrants_ShouldBeFalse()
    {
        var id = await NamedAsync();
        await TeamSeed.PlaybookPersonAsync(Factory, id, TestUser.Alex.Email, DeckViewerAccess.Write);
        await TeamSeed.PlaybookGrantAsync(Factory, id, await TeamAsync(), DeckViewerAccess.Write);
        var sam = await ActorAsync(TestUser.Sam);
        var alex = await ActorAsync(TestUser.Alex);
        await using var scope = Factory.Services.CreateAsyncScope();
        var access = scope.ServiceProvider.GetRequiredService<IPlaybookAccess>();
        var record = (await access.FindVisibleAsync(sam, id))!;
        (await access.CanEditAsync(alex, record)).ShouldBeTrue();

        await TeamSeed.PlaybookLevelAsync(Factory, id, Visibility.Private);

        (await access.CanEditAsync(alex, record)).ShouldBeFalse();
    }

    [Test]
    public async Task Open_WhenTheEditGrantsAreRemovedAndAViewOneStays_ShouldBeViewOnly()
    {
        var id = await NamedAsync();
        var editors = await TeamAsync();
        await TeamSeed.PlaybookPersonAsync(Factory, id, TestUser.Alex.Email, DeckViewerAccess.Write);
        await TeamSeed.PlaybookGrantAsync(Factory, id, editors, DeckViewerAccess.Write);
        await TeamSeed.PlaybookGrantAsync(Factory, id, await TeamAsync());
        (await CanEditOverHttpAsync(id)).ShouldBeTrue();

        await TeamSeed.RemovePlaybookPersonAsync(Factory, id, TestUser.Alex.Email);
        await TeamSeed.RemovePlaybookGrantAsync(Factory, id, editors);

        (await CanEditOverHttpAsync(id)).ShouldBeFalse();
    }

    [Test]
    public async Task Open_WhenThePersonGrantIsRemoved_ShouldBeNotFound()
    {
        var id = await NamedAsync();
        await TeamSeed.PlaybookPersonAsync(Factory, id, TestUser.Alex.Email, DeckViewerAccess.Write);
        (await OpenAsync(id)).ShouldBe(HttpStatusCode.OK);

        await TeamSeed.RemovePlaybookPersonAsync(Factory, id, TestUser.Alex.Email);

        (await OpenAsync(id)).ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Open_WhenTheTeamGrantIsRemoved_ShouldBeNotFound()
    {
        var id = await NamedAsync();
        var team = await TeamAsync();
        await TeamSeed.PlaybookGrantAsync(Factory, id, team, DeckViewerAccess.Write);
        (await OpenAsync(id)).ShouldBe(HttpStatusCode.OK);

        await TeamSeed.RemovePlaybookGrantAsync(Factory, id, team);

        (await OpenAsync(id)).ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Open_WhenRemovedFromTheTeam_ShouldBeNotFound()
    {
        var id = await NamedAsync();
        var team = await TeamAsync();
        await TeamSeed.PlaybookGrantAsync(Factory, id, team, DeckViewerAccess.Write);
        (await OpenAsync(id)).ShouldBe(HttpStatusCode.OK);

        await TeamSeed.RemoveMemberAsync(Factory, team, TestUser.Alex.Email);

        (await OpenAsync(id)).ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Open_WhenTheTeamIsDeleted_ShouldBeNotFound()
    {
        var id = await NamedAsync();
        var team = await TeamAsync();
        await TeamSeed.PlaybookGrantAsync(Factory, id, team, DeckViewerAccess.Write);
        (await OpenAsync(id)).ShouldBe(HttpStatusCode.OK);

        await TeamSeed.DeleteGroupAsync(Factory, team);

        (await OpenAsync(id)).ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Open_WhenTheSharedOneIsDeleted_ShouldBeNotFound()
    {
        var id = await NamedAsync();
        await TeamSeed.PlaybookPersonAsync(Factory, id, TestUser.Alex.Email, DeckViewerAccess.Write);
        await TeamSeed.PlaybookGrantAsync(Factory, id, await TeamAsync(), DeckViewerAccess.Write);
        (await OpenAsync(id)).ShouldBe(HttpStatusCode.OK);

        await PlaybookRowSeed.DeletedAsync(Factory, id);

        (await OpenAsync(id)).ShouldBe(HttpStatusCode.NotFound);
        using var owner = await ClientFor(TestUser.Sam).GetAsync($"/api/playbooks/{id}");
        owner.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [TestCase(Visibility.Private)]
    [TestCase(Visibility.Named)]
    public async Task Open_WhenOnlyAnOldViewerRowExists_ShouldBeNotFound(Visibility level)
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, ShortName());
        await PlaybookRowSeed.AccessAsync(Factory, id, DeckSharing.Named);
        await PlaybookRowSeed.ViewerAsync(Factory, id, TestUser.Alex.Email);
        await TeamSeed.PlaybookLevelAsync(Factory, id, level);

        (await OpenAsync(id)).ShouldBe(HttpStatusCode.NotFound);
        (await VisibleIdsAsync(TestUser.Sam)).ShouldContain(id);
        (await VisibleIdsAsync(TestUser.Alex)).ShouldNotContain(id);
    }

    [Test]
    public async Task VisibleTo_WhenNobodyIsSignedIn_ShouldBeEmpty()
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, ShortName(), visibility: Visibility.Public);
        (await VisibleIdsAsync(TestUser.Mira)).ShouldContain(id);

        await using var scope = Factory.Services.CreateAsyncScope();
        var access = scope.ServiceProvider.GetRequiredService<IPlaybookAccess>();
        (await access.VisibleTo(new PlaybookTestActor(null, null)).Select(p => p.Id).ToListAsync()).ShouldBeEmpty();
    }
    [Test]
    public async Task VisibleTo_WhenOwner_ShouldListOwnLiveOnly()
    {
        var mine = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "own-one");
        var gone = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "own-gone");
        await PlaybookRowSeed.DeletedAsync(Factory, gone);

        var visible = await VisibleIdsAsync(TestUser.Sam);

        visible.ShouldContain(mine);
        visible.ShouldNotContain(gone);
    }

    [Test]
    public async Task VisibleTo_WhenPublicPlaybookOfSomeoneElse_ShouldInclude()
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "public-one", visibility: Visibility.Public);

        (await VisibleIdsAsync(TestUser.Alex)).ShouldContain(id);
        (await VisibleIdsAsync(TestUser.Mira)).ShouldContain(id);
        (await FindAsync(TestUser.Mira, id)).ShouldNotBeNull();
    }

    [Test]
    public async Task VisibleTo_WhenPrivatePlaybookOfSomeoneElse_ShouldExclude()
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "private-one");

        (await VisibleIdsAsync(TestUser.Mira)).ShouldNotContain(id);
        (await FindAsync(TestUser.Mira, id)).ShouldBeNull();
        (await FindAsync(TestUser.Sam, id)).ShouldNotBeNull();
    }

    [Test]
    public async Task VisibleTo_WhenDeleted_ShouldBeVisibleToNobody()
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "deleted-one", visibility: Visibility.Public);
        await PlaybookRowSeed.DeletedAsync(Factory, id);

        (await FindAsync(TestUser.Sam, id)).ShouldBeNull();
        (await FindAsync(TestUser.Alex, id)).ShouldBeNull();
    }

    [Test]
    public async Task CanEdit_WhenAgentOfOwner_ShouldBeTrue()
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "edit-one", visibility: Visibility.Public);
        var sam = await ActorAsync(TestUser.Sam);
        var agent = sam with { Agent = true };
        var alex = await ActorAsync(TestUser.Alex);

        await using var scope = Factory.Services.CreateAsyncScope();
        var access = scope.ServiceProvider.GetRequiredService<IPlaybookAccess>();
        var record = (await access.FindVisibleAsync(sam, id))!;

        (await access.CanEditAsync(agent, record)).ShouldBeTrue();
        access.IsOwner(agent, record).ShouldBeTrue();
        (await access.CanEditAsync(sam, record)).ShouldBeTrue();
        access.IsOwner(sam, record).ShouldBeTrue();
        (await access.CanEditAsync(alex, record)).ShouldBeFalse();
        access.IsOwner(alex, record).ShouldBeFalse();
        (await access.CanEditAsync(new PlaybookTestActor(null, null), record)).ShouldBeFalse();
        access.IsOwner(new PlaybookTestActor(null, null), record).ShouldBeFalse();
    }

    // A playbook of Sam's at this level, with the reader `who` names on its list. "anyone" is Mira, who is on no list; Alex is
    // on it then, so the list is never empty.
    private async Task<(string Id, TestUser Reader)> SharedAsync(Visibility level, string who, bool everyoneCanEdit = false)
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, ShortName());
        await TeamSeed.PlaybookLevelAsync(Factory, id, level, everyoneCanEdit);
        var access = who.StartsWith("view", StringComparison.Ordinal) ? DeckViewerAccess.Read : DeckViewerAccess.Write;
        if (who.EndsWith("Team", StringComparison.Ordinal))
        {
            await TeamSeed.PlaybookGrantAsync(Factory, id, await TeamAsync(), access);
        }
        else
        {
            await TeamSeed.PlaybookPersonAsync(Factory, id, TestUser.Alex.Email, access);
        }
        var reader = who switch
        {
            "owner" => TestUser.Sam,
            "anyone" => TestUser.Mira,
            _ => TestUser.Alex,
        };
        return (id, reader);
    }

    // A Named playbook of Sam's with nobody on its list yet.
    private async Task<string> NamedAsync()
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, ShortName());
        await TeamSeed.PlaybookLevelAsync(Factory, id, Visibility.Named);
        return id;
    }

    // A team with Alex on it.
    private Task<string> TeamAsync() => TeamSeed.GroupAsync(Factory, "Payments", TestUser.Alex.Email);

    private async Task<HttpStatusCode> OpenAsync(string id)
    {
        using var response = await ClientFor(TestUser.Alex).GetAsync($"/api/playbooks/{id}");
        return response.StatusCode;
    }

    private async Task<bool> CanEditOverHttpAsync(string id)
        => (await ClientFor(TestUser.Alex).GetFromJsonAsync<JsonElement>($"/api/playbooks/{id}")).GetProperty("canEdit").GetBoolean();

    private static object Update(JsonElement view)
        => new
        {
            name = "Changed",
            shortName = view.GetProperty("shortName").GetString(),
            purpose = view.GetProperty("purpose").GetString(),
            prompt = view.GetProperty("prompt").GetString(),
            inputs = view.GetProperty("inputs"),
            revision = view.GetProperty("revision").GetInt64(),
        };

    private static string ShortName() => $"acc-{Guid.NewGuid():n}"[..24];

    private async Task<PlaybookTestActor> ActorAsync(TestUser person)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var user = await TestPeople.SignInAsync(scope.ServiceProvider, person);
        return new PlaybookTestActor(user.Id, user.Email);
    }

    private async Task<List<string>> VisibleIdsAsync(TestUser person)
    {
        var actor = await ActorAsync(person);
        await using var scope = Factory.Services.CreateAsyncScope();
        var access = scope.ServiceProvider.GetRequiredService<IPlaybookAccess>();
        return await access.VisibleTo(actor).Select(p => p.Id).ToListAsync();
    }

    private async Task<object?> FindAsync(TestUser person, string id)
    {
        var actor = await ActorAsync(person);
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<IPlaybookAccess>().FindVisibleAsync(actor, id);
    }
}

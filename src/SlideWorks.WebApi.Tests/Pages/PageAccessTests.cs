using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Tests.Playbooks;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Pages;

// Sam owns every page. Alex is the person put on a list, by email or through a team; Mira is on none. The host has a team
// directory. Grants and levels are seeded by row and read through the public routes.
[TestFixture]
public class PageAccessTests : ApiTestFixture
{
    protected override Dictionary<string, string?> ExtraConfig => new(DirectoryOn.Config());

    // C9's table for pages, cell by cell: level, who is asking, what they get.
    private static readonly TestCaseData[] TABLE =
    [
        new TestCaseData(Visibility.Private, "owner", "edit").SetArgDisplayNames("Private, owner: edit"),
        new TestCaseData(Visibility.Private, "editPerson", "nothing").SetArgDisplayNames("Private, editPerson: nothing"),
        new TestCaseData(Visibility.Private, "editTeam", "nothing").SetArgDisplayNames("Private, editTeam: nothing"),
        new TestCaseData(Visibility.Private, "viewPerson", "nothing").SetArgDisplayNames("Private, viewPerson: nothing"),
        new TestCaseData(Visibility.Private, "viewTeam", "nothing").SetArgDisplayNames("Private, viewTeam: nothing"),
        new TestCaseData(Visibility.Private, "anyone", "nothing").SetArgDisplayNames("Private, anyone: nothing"),
        new TestCaseData(Visibility.Public, "owner", "edit").SetArgDisplayNames("Public, owner: edit"),
        new TestCaseData(Visibility.Public, "editPerson", "edit").SetArgDisplayNames("Public, editPerson: edit"),
        new TestCaseData(Visibility.Public, "editTeam", "edit").SetArgDisplayNames("Public, editTeam: edit"),
        new TestCaseData(Visibility.Public, "viewPerson", "view").SetArgDisplayNames("Public, viewPerson: view"),
        new TestCaseData(Visibility.Public, "viewTeam", "view").SetArgDisplayNames("Public, viewTeam: view"),
        new TestCaseData(Visibility.Public, "anyone", "view").SetArgDisplayNames("Public, anyone: view"),
        new TestCaseData(Visibility.Named, "owner", "edit").SetArgDisplayNames("Named, owner: edit"),
        new TestCaseData(Visibility.Named, "editPerson", "edit").SetArgDisplayNames("Named, editPerson: edit"),
        new TestCaseData(Visibility.Named, "editTeam", "edit").SetArgDisplayNames("Named, editTeam: edit"),
        new TestCaseData(Visibility.Named, "viewPerson", "view").SetArgDisplayNames("Named, viewPerson: view"),
        new TestCaseData(Visibility.Named, "viewTeam", "view").SetArgDisplayNames("Named, viewTeam: view"),
        new TestCaseData(Visibility.Named, "anyone", "nothing").SetArgDisplayNames("Named, anyone: nothing"),
    ];

    [TestCaseSource(nameof(TABLE))]
    public async Task Open_WhenSharedAtALevel_ShouldFollowTheTable(Visibility level, string who, string expected)
    {
        var (id, reader) = await SharedAsync(level, who);

        using var response = await ClientFor(reader).GetAsync($"/api/pages/{id}");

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
    public async Task Save_WhenSharedAtALevel_ShouldFollowTheTable(Visibility level, string who, string expected)
    {
        var (id, reader) = await SharedAsync(level, who);
        // The form is the owner's, so someone who can't open the page still sends a well-formed save.
        var view = await ClientFor(TestUser.Sam).GetFromJsonAsync<JsonElement>($"/api/pages/{id}");

        using var response = await ClientFor(reader).PutAsJsonAsync($"/api/pages/{id}", Update(view));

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
        var after = await ClientFor(TestUser.Sam).GetFromJsonAsync<JsonElement>($"/api/pages/{id}");
        after.GetProperty("name").GetString().ShouldBe(expected == "edit" ? "Changed" : view.GetProperty("name").GetString());
    }

    [TestCase(DeckViewerAccess.Read, DeckViewerAccess.Write)]
    [TestCase(DeckViewerAccess.Write, DeckViewerAccess.Read)]
    public async Task Open_WhenInTwoTeams_ShouldUseTheHigherAccess(DeckViewerAccess first, DeckViewerAccess second)
    {
        var id = await NamedAsync();
        await TeamSeed.PageGrantAsync(Factory, id, await TeamAsync(), first);
        await TeamSeed.PageGrantAsync(Factory, id, await TeamAsync(), second);

        (await CanEditOverHttpAsync(id)).ShouldBeTrue();
    }

    [TestCase(DeckViewerAccess.Read, DeckViewerAccess.Write)]
    [TestCase(DeckViewerAccess.Write, DeckViewerAccess.Read)]
    public async Task Open_WhenOnTheListByEmailAndByTeam_ShouldUseTheHigherAccess(DeckViewerAccess byEmail, DeckViewerAccess byTeam)
    {
        var id = await NamedAsync();
        await TeamSeed.PagePersonAsync(Factory, id, TestUser.Alex.Email, byEmail);
        await TeamSeed.PageGrantAsync(Factory, id, await TeamAsync(), byTeam);

        (await CanEditOverHttpAsync(id)).ShouldBeTrue();
    }

    // The routes look the page up first, so only a direct call shows that CanEditAsync refuses on its own.
    [Test]
    public async Task CanEdit_WhenPrivateWithEditGrants_ShouldBeFalse()
    {
        var id = await NamedAsync();
        await TeamSeed.PagePersonAsync(Factory, id, TestUser.Alex.Email, DeckViewerAccess.Write);
        await TeamSeed.PageGrantAsync(Factory, id, await TeamAsync(), DeckViewerAccess.Write);
        var sam = await ActorAsync(TestUser.Sam);
        var alex = await ActorAsync(TestUser.Alex);
        await using var scope = Factory.Services.CreateAsyncScope();
        var access = scope.ServiceProvider.GetRequiredService<IPageAccess>();
        var record = (await access.FindVisibleAsync(sam, id))!;
        (await access.CanEditAsync(alex, record)).ShouldBeTrue();

        await TeamSeed.PageLevelAsync(Factory, id, Visibility.Private);

        (await access.CanEditAsync(alex, record)).ShouldBeFalse();
    }

    [Test]
    public async Task Open_WhenTheEditGrantsAreRemovedAndAViewOneStays_ShouldBeViewOnly()
    {
        var id = await NamedAsync();
        var editors = await TeamAsync();
        await TeamSeed.PagePersonAsync(Factory, id, TestUser.Alex.Email, DeckViewerAccess.Write);
        await TeamSeed.PageGrantAsync(Factory, id, editors, DeckViewerAccess.Write);
        await TeamSeed.PageGrantAsync(Factory, id, await TeamAsync());
        (await CanEditOverHttpAsync(id)).ShouldBeTrue();

        await TeamSeed.RemovePagePersonAsync(Factory, id, TestUser.Alex.Email);
        await TeamSeed.RemovePageGrantAsync(Factory, id, editors);

        (await CanEditOverHttpAsync(id)).ShouldBeFalse();
    }

    [Test]
    public async Task Open_WhenThePersonGrantIsRemoved_ShouldBeNotFound()
    {
        var id = await NamedAsync();
        await TeamSeed.PagePersonAsync(Factory, id, TestUser.Alex.Email, DeckViewerAccess.Write);
        (await OpenAsync(id)).ShouldBe(HttpStatusCode.OK);

        await TeamSeed.RemovePagePersonAsync(Factory, id, TestUser.Alex.Email);

        (await OpenAsync(id)).ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Open_WhenTheTeamGrantIsRemoved_ShouldBeNotFound()
    {
        var id = await NamedAsync();
        var team = await TeamAsync();
        await TeamSeed.PageGrantAsync(Factory, id, team, DeckViewerAccess.Write);
        (await OpenAsync(id)).ShouldBe(HttpStatusCode.OK);

        await TeamSeed.RemovePageGrantAsync(Factory, id, team);

        (await OpenAsync(id)).ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Open_WhenRemovedFromTheTeam_ShouldBeNotFound()
    {
        var id = await NamedAsync();
        var team = await TeamAsync();
        await TeamSeed.PageGrantAsync(Factory, id, team, DeckViewerAccess.Write);
        (await OpenAsync(id)).ShouldBe(HttpStatusCode.OK);

        await TeamSeed.RemoveMemberAsync(Factory, team, TestUser.Alex.Email);

        (await OpenAsync(id)).ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Open_WhenTheTeamIsDeleted_ShouldBeNotFound()
    {
        var id = await NamedAsync();
        var team = await TeamAsync();
        await TeamSeed.PageGrantAsync(Factory, id, team, DeckViewerAccess.Write);
        (await OpenAsync(id)).ShouldBe(HttpStatusCode.OK);

        await TeamSeed.DeleteGroupAsync(Factory, team);

        (await OpenAsync(id)).ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Open_WhenTheSharedOneIsDeleted_ShouldBeNotFound()
    {
        var id = await NamedAsync();
        await TeamSeed.PagePersonAsync(Factory, id, TestUser.Alex.Email, DeckViewerAccess.Write);
        await TeamSeed.PageGrantAsync(Factory, id, await TeamAsync(), DeckViewerAccess.Write);
        (await OpenAsync(id)).ShouldBe(HttpStatusCode.OK);

        await PageRowSeed.DeletedAsync(Factory, id);

        (await OpenAsync(id)).ShouldBe(HttpStatusCode.NotFound);
        using var owner = await ClientFor(TestUser.Sam).GetAsync($"/api/pages/{id}");
        owner.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task VisibleTo_WhenNobodyIsSignedIn_ShouldBeEmpty()
    {
        var id = await PageRowSeed.PageAsync(Factory, TestUser.Sam, ShortName(), visibility: Visibility.Public);
        (await VisibleIdsAsync(TestUser.Mira)).ShouldContain(id);

        await using var scope = Factory.Services.CreateAsyncScope();
        var access = scope.ServiceProvider.GetRequiredService<IPageAccess>();
        (await access.VisibleTo(new PlaybookTestActor(null, null)).Select(p => p.Id).ToListAsync()).ShouldBeEmpty();
    }
    [Test]
    public async Task VisibleTo_WhenPublicPageOfSomeoneElse_ShouldInclude()
    {
        var id = await PageRowSeed.PageAsync(Factory, TestUser.Sam, "public-page", visibility: Visibility.Public);

        (await VisibleIdsAsync(TestUser.Alex)).ShouldContain(id);
        (await FindAsync(TestUser.Mira, id)).ShouldNotBeNull();
    }

    [Test]
    public async Task VisibleTo_WhenPrivatePageOfSomeoneElse_ShouldExcludeItAndKeepItForTheOwner()
    {
        var id = await PageRowSeed.PageAsync(Factory, TestUser.Sam, "private-page");

        (await VisibleIdsAsync(TestUser.Mira)).ShouldNotContain(id);
        (await FindAsync(TestUser.Mira, id)).ShouldBeNull();
        (await VisibleIdsAsync(TestUser.Sam)).ShouldContain(id);
        (await FindAsync(TestUser.Sam, id)).ShouldNotBeNull();
    }

    [Test]
    public async Task FindVisible_WhenPageDeleted_ShouldBeNull()
    {
        var id = await PageRowSeed.PageAsync(Factory, TestUser.Sam, "gone-page", visibility: Visibility.Public);
        await PageRowSeed.DeletedAsync(Factory, id);

        (await FindAsync(TestUser.Sam, id)).ShouldBeNull();
        (await FindAsync(TestUser.Alex, id)).ShouldBeNull();
        (await VisibleIdsAsync(TestUser.Sam)).ShouldNotContain(id);
    }

    [Test]
    public async Task CanEdit_WhenOwnerOrAgentOfOwner_ShouldBeTrueAndOthersFalse()
    {
        var id = await PageRowSeed.PageAsync(Factory, TestUser.Sam, "edit-page", visibility: Visibility.Public);
        var sam = await ActorAsync(TestUser.Sam);
        var alex = await ActorAsync(TestUser.Alex);

        await using var scope = Factory.Services.CreateAsyncScope();
        var access = scope.ServiceProvider.GetRequiredService<IPageAccess>();
        var record = (await access.FindVisibleAsync(sam, id))!;

        (await access.CanEditAsync(sam, record)).ShouldBeTrue();
        access.IsOwner(sam, record).ShouldBeTrue();
        (await access.CanEditAsync(sam with { Agent = true }, record)).ShouldBeTrue();
        access.IsOwner(sam with { Agent = true }, record).ShouldBeTrue();
        (await access.CanEditAsync(alex, record)).ShouldBeFalse();
        access.IsOwner(alex, record).ShouldBeFalse();
        (await access.CanEditAsync(new PlaybookTestActor(null, null), record)).ShouldBeFalse();
        access.IsOwner(new PlaybookTestActor(null, null), record).ShouldBeFalse();
    }

    // A page of Sam's at this level, with the reader `who` names on its list. "anyone" is Mira, who is on no list; Alex is
    // on it then, so the list is never empty.
    private async Task<(string Id, TestUser Reader)> SharedAsync(Visibility level, string who)
    {
        var id = await PageRowSeed.PageAsync(Factory, TestUser.Sam, ShortName());
        await TeamSeed.PageLevelAsync(Factory, id, level);
        var access = who.StartsWith("view", StringComparison.Ordinal) ? DeckViewerAccess.Read : DeckViewerAccess.Write;
        if (who.EndsWith("Team", StringComparison.Ordinal))
        {
            await TeamSeed.PageGrantAsync(Factory, id, await TeamAsync(), access);
        }
        else
        {
            await TeamSeed.PagePersonAsync(Factory, id, TestUser.Alex.Email, access);
        }
        var reader = who switch
        {
            "owner" => TestUser.Sam,
            "anyone" => TestUser.Mira,
            _ => TestUser.Alex,
        };
        return (id, reader);
    }

    // A Named page of Sam's with nobody on its list yet.
    private async Task<string> NamedAsync()
    {
        var id = await PageRowSeed.PageAsync(Factory, TestUser.Sam, ShortName());
        await TeamSeed.PageLevelAsync(Factory, id, Visibility.Named);
        return id;
    }

    // A team with Alex on it.
    private Task<string> TeamAsync() => TeamSeed.GroupAsync(Factory, "Payments", TestUser.Alex.Email);

    private async Task<HttpStatusCode> OpenAsync(string id)
    {
        using var response = await ClientFor(TestUser.Alex).GetAsync($"/api/pages/{id}");
        return response.StatusCode;
    }

    private async Task<bool> CanEditOverHttpAsync(string id)
        => (await ClientFor(TestUser.Alex).GetFromJsonAsync<JsonElement>($"/api/pages/{id}")).GetProperty("canEdit").GetBoolean();

    private static object Update(JsonElement view)
        => new
        {
            name = "Changed",
            shortName = view.GetProperty("shortName").GetString(),
            purpose = view.GetProperty("purpose").GetString(),
            text = view.GetProperty("text").GetString(),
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
        return await scope.ServiceProvider.GetRequiredService<IPageAccess>().VisibleTo(actor).Select(p => p.Id).ToListAsync();
    }

    private async Task<object?> FindAsync(TestUser person, string id)
    {
        var actor = await ActorAsync(person);
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<IPageAccess>().FindVisibleAsync(actor, id);
    }
}

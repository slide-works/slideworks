using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Playbooks;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Playbooks;

// The real playbook store through the routes. Sam owns, Alex is the person a playbook is shared with, Mira is a stranger.
// Each test makes playbooks with short names of its own, as the fixture's database is shared. Shared playbooks and viewers
// are seeded with PlaybookRowSeed, never through the sharing route.
[TestFixture]
public class PlaybooksTests : ApiTestFixture
{
    [Test]
    public async Task Create_WhenValid_ShouldStartPrivateAtRevisionOne()
    {
        var view = await CreateAsync(ShortName());

        view.GetProperty("sharing").GetString().ShouldBe("private");
        view.GetProperty("revision").GetInt64().ShouldBe(1);
        view.GetProperty("canEdit").GetBoolean().ShouldBeTrue();
        view.GetProperty("lastEdit").GetString().ShouldBe($"just now, {TestUser.Sam.Name} via the web");
    }

    [Test]
    public async Task Update_WhenRevisionStale_Should409AndWriteNothing()
    {
        var created = await CreateAsync(ShortName());
        var id = created.GetProperty("id").GetString()!;
        using var first = await Client.PutAsJsonAsync($"/api/playbooks/{id}", Update(created, name: "First", revision: 1));
        first.StatusCode.ShouldBe(HttpStatusCode.OK);

        using var stale = await Client.PutAsJsonAsync($"/api/playbooks/{id}", Update(created, name: "Stale", revision: 1));

        stale.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await stale.Content.ReadAsStringAsync()).ShouldBe("""{"error":"revision_stale","message":"This playbook changed after you opened it."}""");
        var after = await Client.GetFromJsonAsync<JsonElement>($"/api/playbooks/{id}");
        after.GetProperty("name").GetString().ShouldBe("First");
        after.GetProperty("revision").GetInt64().ShouldBe(2);
    }

    [Test]
    public async Task Update_WhenValid_ShouldKeepTheTemplateClearedAndBumpRevision()
    {
        var created = await CreateAsync(ShortName(), template: "workshop");
        created.GetProperty("template").GetProperty("usable").GetBoolean().ShouldBeTrue();
        var id = created.GetProperty("id").GetString()!;

        using var response = await Client.PutAsJsonAsync($"/api/playbooks/{id}", Update(created, name: "Renamed", template: null, revision: 1));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var view = await response.Content.ReadFromJsonAsync<JsonElement>();
        view.GetProperty("name").GetString().ShouldBe("Renamed");
        view.GetProperty("template").ValueKind.ShouldBe(JsonValueKind.Null);
        view.GetProperty("revision").GetInt64().ShouldBe(2);
    }

    [Test]
    public async Task Update_WhenSharedViewer_ShouldRefuseNotOwner()
    {
        var id = await SharedWithAlexAsync();
        var view = await ClientFor(TestUser.Alex).GetFromJsonAsync<JsonElement>($"/api/playbooks/{id}");
        view.GetProperty("canEdit").GetBoolean().ShouldBeFalse();
        view.GetProperty("owner").GetString().ShouldBe(TestUser.Sam.Name);

        using var response = await ClientFor(TestUser.Alex).PutAsJsonAsync($"/api/playbooks/{id}", Update(view, name: "Mine now", revision: 1));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadAsStringAsync()).ShouldBe("""{"error":"not_owner","message":"Only the owner can change this playbook. Duplicate it to make your own copy."}""");
        using var delete = await ClientFor(TestUser.Alex).DeleteAsync($"/api/playbooks/{id}");
        delete.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [Test]
    public async Task Update_WhenStranger_ShouldBeNotFound()
    {
        var created = await CreateAsync(ShortName());

        using var response = await ClientFor(TestUser.Mira).PutAsJsonAsync($"/api/playbooks/{created.GetProperty("id").GetString()}", Update(created, revision: 1));

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Create_WhenShortNameTaken_ShouldRefuseWithField()
    {
        var shortName = ShortName();
        await CreateAsync(shortName);

        using var response = await Client.PostAsJsonAsync("/api/playbooks", Form(shortName));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadAsStringAsync()).ShouldBe($$"""{"error":"short_name_taken","field":"shortName","message":"You already have a playbook called {{shortName}}."}""");
    }

    [Test]
    public async Task Create_WhenSomeoneElseHasTheShortName_ShouldSucceed()
    {
        var shortName = ShortName();
        await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Alex, shortName);

        using var response = await Client.PostAsJsonAsync("/api/playbooks", Form(shortName));

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
    }

    [Test]
    public async Task Create_WhenPromptOver50000_ShouldRefuse()
    {
        using var response = await Client.PostAsJsonAsync("/api/playbooks", Form(ShortName(), prompt: new string('x', 50_001)));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        body.GetProperty("error").GetString().ShouldBe("prompt_invalid");
        body.GetProperty("field").GetString().ShouldBe("prompt");
    }

    [Test]
    public async Task Create_When26Inputs_ShouldRefuse()
    {
        var inputs = Enumerable.Range(0, 26).Select(i => new { name = $"in{i}", description = "d", required = false, example = "" }).ToArray();

        using var response = await Client.PostAsJsonAsync("/api/playbooks", Form(ShortName(), inputs: inputs));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("message").GetString().ShouldBe("A playbook can have up to 25 inputs.");
    }

    [Test]
    public async Task Create_WhenTemplateUnusable_ShouldRefuseTemplateUnknown()
    {
        using var response = await Client.PostAsJsonAsync("/api/playbooks", Form(ShortName(), template: "tpl_doesnotexist"));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadAsStringAsync()).ShouldBe("""{"error":"template_unknown","field":"template","message":"There's no template 'tpl_doesnotexist' you can use."}""");
    }

    [Test]
    public async Task Delete_WhenOwner_ShouldHideFromEveryoneAndFreeShortName()
    {
        var shortName = ShortName();
        var id = await SharedWithAlexAsync(shortName);

        using var response = await Client.DeleteAsync($"/api/playbooks/{id}");

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        using var sam = await Client.GetAsync($"/api/playbooks/{id}");
        using var alex = await ClientFor(TestUser.Alex).GetAsync($"/api/playbooks/{id}");
        sam.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        alex.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await ClientFor(TestUser.Alex).GetFromJsonAsync<JsonElement>("/api/playbooks")).GetProperty("shared").EnumerateArray()
            .Select(row => row.GetProperty("id").GetString()).ShouldNotContain(id);
        using var again = await Client.PostAsJsonAsync("/api/playbooks", Form(shortName));
        again.StatusCode.ShouldBe(HttpStatusCode.Created);
    }

    [Test]
    public async Task Duplicate_WhenShared_ShouldMakePrivateCopyNamedCopy()
    {
        var shortName = ShortName();
        var id = await SharedWithAlexAsync(shortName, name: "Sprint review");

        using var response = await ClientFor(TestUser.Alex).PostAsync($"/api/playbooks/{id}/duplicate", content: null);

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        var copy = await response.Content.ReadFromJsonAsync<JsonElement>();
        copy.GetProperty("name").GetString().ShouldBe("Sprint review (copy)");
        copy.GetProperty("shortName").GetString().ShouldBe($"{shortName}-copy");
        copy.GetProperty("sharing").GetString().ShouldBe("private");
        copy.GetProperty("canEdit").GetBoolean().ShouldBeTrue();
        copy.GetProperty("owner").ValueKind.ShouldBe(JsonValueKind.Null);
        copy.GetProperty("revision").GetInt64().ShouldBe(1);
        using var samSees = await Client.GetAsync($"/api/playbooks/{copy.GetProperty("id").GetString()}");
        samSees.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Duplicate_WhenNameAndShortNameAreLong_ShouldCutBoth()
    {
        var shortName = "t" + new string('a', 39);
        var created = await CreateAsync(shortName, name: new string('n', 80));

        using var response = await Client.PostAsync($"/api/playbooks/{created.GetProperty("id").GetString()}/duplicate", content: null);

        var copy = await response.Content.ReadFromJsonAsync<JsonElement>();
        copy.GetProperty("name").GetString().ShouldBe(new string('n', 73) + " (copy)");
        copy.GetProperty("shortName").GetString().ShouldBe("t" + new string('a', 34) + "-copy");
    }

    [Test]
    public async Task Duplicate_WhenStranger_ShouldBeNotFound()
    {
        var created = await CreateAsync(ShortName());

        using var response = await ClientFor(TestUser.Mira).PostAsync($"/api/playbooks/{created.GetProperty("id").GetString()}/duplicate", content: null);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task List_WhenSharedWithAlex_ShouldSplitMineAndSharedNewestFirst()
    {
        var older = await CreateAsync(ShortName(), name: "Older");
        Clock.Advance(TimeSpan.FromMinutes(5));
        var newer = await CreateAsync(ShortName(), name: "Newer");
        var sharedId = await SharedWithAlexAsync();

        var sam = await Client.GetFromJsonAsync<JsonElement>("/api/playbooks");
        var alex = await ClientFor(TestUser.Alex).GetFromJsonAsync<JsonElement>("/api/playbooks");

        var mine = sam.GetProperty("mine").EnumerateArray().Select(r => r.GetProperty("id").GetString()).ToList();
        mine.IndexOf(newer.GetProperty("id").GetString()).ShouldBeLessThan(mine.IndexOf(older.GetProperty("id").GetString()));
        var shared = alex.GetProperty("shared").EnumerateArray().Single(r => r.GetProperty("id").GetString() == sharedId);
        shared.GetProperty("owner").GetString().ShouldBe(TestUser.Sam.Name);
        alex.GetProperty("mine").EnumerateArray().Select(r => r.GetProperty("id").GetString()).ShouldNotContain(sharedId);
        sam.GetProperty("shared").EnumerateArray().Select(r => r.GetProperty("id").GetString()).ShouldNotContain(sharedId);
    }

    [Test]
    public async Task Resolve_WhenShortNameMatchesOwnAndShared_ShouldReturnCandidates()
    {
        var shortName = ShortName();
        var own = await CreateIdAsync(TestUser.Alex, shortName);
        var shared = await SharedWithAlexAsync(shortName);

        var resolution = await ResolveAsync(TestUser.Alex, shortName);

        resolution.Playbook.ShouldBeNull();
        resolution.Candidates.ShouldNotBeNull().Select(c => c.Id).ShouldBe([own, shared], ignoreOrder: true);
        resolution.Candidates.Single(c => c.Id == shared).Owner.ShouldBe(TestUser.Sam.Name);
        resolution.Candidates.Single(c => c.Id == own).Owner.ShouldBeNull();
    }

    [Test]
    public async Task Resolve_WhenShortNameMatchesOne_ShouldReturnThePlaybook()
    {
        var shortName = ShortName();
        var id = await SharedWithAlexAsync(shortName);

        var resolution = await ResolveAsync(TestUser.Alex, shortName);
        var byId = await ResolveAsync(TestUser.Alex, id);

        resolution.Candidates.ShouldBeNull();
        resolution.Playbook.ShouldNotBeNull().Id.ShouldBe(id);
        byId.Playbook.ShouldNotBeNull().ShortName.ShouldBe(shortName);
    }

    [Test]
    public async Task Resolve_WhenNothingVisible_ShouldBeNotFound()
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, ShortName());

        await Should.ThrowAsync<NotFoundException>(() => ResolveAsync(TestUser.Mira, id));
        await Should.ThrowAsync<NotFoundException>(() => ResolveAsync(TestUser.Mira, "nothing-called-this"));
    }

    [Test]
    public async Task Update_WhenDeleted_ShouldBeNotFoundAndWriteNothing()
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, ShortName(), name: "Gone");
        await PlaybookRowSeed.DeletedAsync(Factory, id);
        var form = new { name = "Back", shortName = ShortName(), purpose = "p", template = (string?)null, prompt = "x", inputs = Array.Empty<object>(), revision = 1 };

        using var put = await Client.PutAsJsonAsync($"/api/playbooks/{id}", form);
        using var delete = await Client.DeleteAsync($"/api/playbooks/{id}");

        put.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        delete.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Get_WhenTemplateArchived_ShouldMarkUnusable()
    {
        var manifest = await File.ReadAllTextAsync(Path.Combine(JsonShape.ScreensDirectory(), "..", "template-manifest.sample.json"));
        var template = await TemplateRowSeed.PublishedAsync(Factory, TestUser.Sam, manifest, access: DeckSharing.Named);
        await TemplateRowSeed.ViewerAsync(Factory, template, TestUser.Alex.Email);
        var id = await SharedWithAlexAsync(template: template);
        var before = await ClientFor(TestUser.Alex).GetFromJsonAsync<JsonElement>($"/api/playbooks/{id}");
        before.GetProperty("template").GetProperty("usable").GetBoolean().ShouldBeTrue();

        (await Client.PostAsync($"/api/templates/{template}/archive", null)).EnsureSuccessStatusCode();

        var after = await ClientFor(TestUser.Alex).GetFromJsonAsync<JsonElement>($"/api/playbooks/{id}");
        after.GetProperty("template").GetProperty("usable").GetBoolean().ShouldBeFalse();
        after.GetProperty("template").GetProperty("reason").GetString().ShouldBe("archived");
    }

    [Test]
    public async Task Get_WhenTemplateNotSharedWithReader_ShouldMarkNotShared()
    {
        var manifest = await File.ReadAllTextAsync(Path.Combine(JsonShape.ScreensDirectory(), "..", "template-manifest.sample.json"));
        var template = await TemplateRowSeed.PublishedAsync(Factory, TestUser.Sam, manifest);
        var id = await SharedWithAlexAsync(template: template);

        var view = await ClientFor(TestUser.Alex).GetFromJsonAsync<JsonElement>($"/api/playbooks/{id}");

        view.GetProperty("template").GetProperty("reason").GetString().ShouldBe("notShared");
    }

    private async Task<string> SharedWithAlexAsync(string? shortName = null, string name = "Shared playbook", string? template = null)
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, shortName ?? ShortName(), name: name, template: template,
            inputs: [new PlaybookSeedInput("sprint", "The sprint", true, "Sprint 10")], access: DeckSharing.Named);
        await PlaybookRowSeed.ViewerAsync(Factory, id, TestUser.Alex.Email);
        return id;
    }

    private async Task<PlaybookTestActor> ActorAsync(TestUser person)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var user = await TestPeople.SignInAsync(scope.ServiceProvider, person);
        return new PlaybookTestActor(user.Id, user.Email);
    }

    private async Task<PlaybookResolution> ResolveAsync(TestUser person, string idOrShortName)
    {
        var actor = await ActorAsync(person);
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<IPlaybooks>().ResolveAsync(actor, idOrShortName);
    }

    private static string ShortName() => "t" + Guid.NewGuid().ToString("N")[..13];

    private static object Form(string shortName, string name = "A playbook", string? template = null, string prompt = "## Slides\nOne per area.", object? inputs = null)
        => new
        {
            name,
            shortName,
            purpose = "For the store tests",
            template,
            prompt,
            inputs = inputs ?? new[] { new { name = "quarter", description = "The quarter", required = true, example = "Q4 2026" } },
        };

    private static object Update(JsonElement view, string? name = null, string? template = null, long revision = 1)
        => new
        {
            name = name ?? view.GetProperty("name").GetString(),
            shortName = view.GetProperty("shortName").GetString(),
            purpose = view.GetProperty("purpose").GetString(),
            template,
            prompt = view.GetProperty("prompt").GetString(),
            inputs = view.GetProperty("inputs"),
            revision,
        };

    private async Task<string> CreateIdAsync(TestUser person, string shortName)
        => (await CreateAsync(shortName, person: person)).GetProperty("id").GetString()!;

    private async Task<JsonElement> CreateAsync(string shortName, string name = "A playbook", string? template = null, TestUser? person = null)
    {
        using var response = await ClientFor(person ?? TestUser.Sam).PostAsJsonAsync("/api/playbooks", Form(shortName, name, template));
        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }
}

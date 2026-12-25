using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Pages;

// The real page store's writes through the routes (SW-1430 C2). Sam owns, Alex and Mira are other approved people. Every
// test uses short names of its own, as the fixture's database is shared. Playbooks and parts are seeded with PlaybookRowSeed.
[TestFixture]
public class PageCommandsTests : ApiTestFixture
{
    [Test]
    public async Task Create_WhenValid_ShouldStartPrivateAtRevisionOne()
    {
        var shortName = Short();

        using var response = await Client.PostAsJsonAsync("/api/pages", Form(shortName, name: "  Padded name  "));

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        var view = await response.Content.ReadFromJsonAsync<JsonElement>();
        JsonShape.AssertMatches(view, PageScreenShapes.EDITOR_FILE, PageScreenShapes.Editor);
        view.GetProperty("visibility").GetString().ShouldBe("private");
        view.GetProperty("revision").GetInt64().ShouldBe(1);
        view.GetProperty("name").GetString().ShouldBe("Padded name");
        view.GetProperty("canEdit").GetBoolean().ShouldBeTrue();
        view.GetProperty("owner").ValueKind.ShouldBe(JsonValueKind.Null);
        view.GetProperty("lastEdit").GetString().ShouldBe($"just now, {TestUser.Sam.Name} via the web");
        view.GetProperty("url").GetString().ShouldBe($"{view.GetProperty("url").GetString()!.Split("/playbooks/pages/")[0]}/playbooks/pages/{view.GetProperty("id").GetString()}");
        view.GetProperty("usedIn").GetProperty("others").GetInt32().ShouldBe(0);
        (await StampAsync(view.GetProperty("id").GetString()!)).ShouldBeNull();
    }

    [Test]
    public async Task Create_WhenVisibilityPublic_ShouldStartPublic()
    {
        var shortName = Short();

        using var response = await Client.PostAsJsonAsync("/api/pages", new { name = "A page", shortName, purpose = "A page for the store tests", text = "Do the thing.", visibility = "public" });

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        var view = await response.Content.ReadFromJsonAsync<JsonElement>();
        view.GetProperty("visibility").GetString().ShouldBe("public");
        view.GetProperty("revision").GetInt64().ShouldBe(1);
        (await StampAsync(view.GetProperty("id").GetString()!)).ShouldNotBeNull();
    }

    [Test]
    public async Task Create_WhenVisibilityUnknown_ShouldRefuseAndWriteNothing()
    {
        var shortName = Short();

        using var response = await Client.PostAsJsonAsync("/api/pages", new { name = "A page", shortName, purpose = "A page for the store tests", text = "Do the thing.", visibility = "nope" });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await Client.GetFromJsonAsync<JsonElement>($"/api/pages?scope=yours&q={shortName}")).GetProperty("pages").GetArrayLength().ShouldBe(0);
    }

    [Test]
    public async Task Create_WhenInvalid_ShouldRefuseAndWriteNothing()
    {
        var shortName = Short();

        using var response = await Client.PostAsJsonAsync("/api/pages", Form(shortName, text: "   "));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadAsStringAsync()).ShouldBe("""{"error":"text_invalid","field":"text","message":"The text is empty."}""");
        (await Client.GetFromJsonAsync<JsonElement>($"/api/pages?scope=yours&q={shortName}")).GetProperty("pages").GetArrayLength().ShouldBe(0);
    }

    [Test]
    public async Task Create_WhenShortNameTaken_ShouldRefuseButFreeAfterDelete()
    {
        var shortName = Short();
        var first = await CreateAsync(shortName);

        using var taken = await Client.PostAsJsonAsync("/api/pages", Form(shortName));
        using var other = await ClientFor(TestUser.Alex).PostAsJsonAsync("/api/pages", Form(shortName));
        using var delete = await Client.DeleteAsync($"/api/pages/{first.GetProperty("id").GetString()}");
        using var again = await Client.PostAsJsonAsync("/api/pages", Form(shortName));

        taken.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await taken.Content.ReadAsStringAsync()).ShouldContain($"You already have a page called {shortName}.");
        other.StatusCode.ShouldBe(HttpStatusCode.Created);
        again.StatusCode.ShouldBe(HttpStatusCode.Created);
    }

    [Test]
    public async Task Update_WhenValid_ShouldBumpRevisionAndKeepVisibility()
    {
        var created = await CreateAsync(Short());
        var id = created.GetProperty("id").GetString()!;

        using var response = await Client.PutAsJsonAsync($"/api/pages/{id}", Update(created, name: "Renamed", revision: 1));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var view = await response.Content.ReadFromJsonAsync<JsonElement>();
        view.GetProperty("name").GetString().ShouldBe("Renamed");
        view.GetProperty("revision").GetInt64().ShouldBe(2);
        view.GetProperty("visibility").GetString().ShouldBe("private");
    }

    [Test]
    public async Task Update_WhenRevisionStale_ShouldRefuse409AndWriteNothing()
    {
        var created = await CreateAsync(Short());
        var id = created.GetProperty("id").GetString()!;
        using var first = await Client.PutAsJsonAsync($"/api/pages/{id}", Update(created, name: "First", revision: 1));
        first.StatusCode.ShouldBe(HttpStatusCode.OK);

        using var stale = await Client.PutAsJsonAsync($"/api/pages/{id}", Update(created, name: "Stale", revision: 1));

        stale.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await stale.Content.ReadAsStringAsync()).ShouldBe("""{"error":"revision_stale","message":"This page changed after you opened it."}""");
        var after = await Client.GetFromJsonAsync<JsonElement>($"/api/pages/{id}");
        after.GetProperty("name").GetString().ShouldBe("First");
        after.GetProperty("revision").GetInt64().ShouldBe(2);
    }

    [Test]
    public async Task Update_WhenNotOwner_ShouldRefuseNotOwner()
    {
        var id = await PageRowSeed.PageAsync(Factory, TestUser.Sam, Short(), visibility: Visibility.Public);
        var view = await Client.GetFromJsonAsync<JsonElement>($"/api/pages/{id}");
        using var alex = ClientFor(TestUser.Alex);

        using var update = await alex.PutAsJsonAsync($"/api/pages/{id}", Update(view, name: "Mine now", revision: 1));
        using var visibility = await alex.PutAsJsonAsync($"/api/pages/{id}/visibility", new { visibility = "private", confirm = true });
        using var delete = await alex.DeleteAsync($"/api/pages/{id}");

        foreach (var response in new[] { update, visibility, delete })
        {
            response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
            (await response.Content.ReadAsStringAsync()).ShouldBe("""{"error":"not_owner","message":"Only the owner can change this page. Duplicate it to make your own copy."}""");
        }
        var after = await Client.GetFromJsonAsync<JsonElement>($"/api/pages/{id}");
        after.GetProperty("name").GetString().ShouldBe(view.GetProperty("name").GetString());
        after.GetProperty("visibility").GetString().ShouldBe("public");
    }

    [Test]
    public async Task Update_WhenStrangersPrivatePage_ShouldBe404NotBadRequest()
    {
        var id = await PageRowSeed.PageAsync(Factory, TestUser.Sam, Short());
        using var mira = ClientFor(TestUser.Mira);

        using var update = await mira.PutAsJsonAsync($"/api/pages/{id}", new { name = "", shortName = "x", purpose = "", text = "", revision = 1 });
        using var visibility = await mira.PutAsJsonAsync($"/api/pages/{id}/visibility", new { visibility = "public", confirm = true });
        using var delete = await mira.DeleteAsync($"/api/pages/{id}");
        using var duplicate = await mira.PostAsync($"/api/pages/{id}/duplicate", content: null);

        foreach (var response in new[] { update, visibility, delete, duplicate })
        {
            response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        }
    }

    [Test]
    public async Task Update_WhenShortNameTaken_ShouldRefuse()
    {
        var taken = Short();
        await CreateAsync(taken);
        var created = await CreateAsync(Short());
        var id = created.GetProperty("id").GetString()!;

        using var response = await Client.PutAsJsonAsync($"/api/pages/{id}", Update(created, shortName: taken, revision: 1));

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadAsStringAsync()).ShouldBe($$"""{"error":"short_name_taken","field":"shortName","message":"You already have a page called {{taken}}."}""");
        (await Client.GetFromJsonAsync<JsonElement>($"/api/pages/{id}")).GetProperty("revision").GetInt64().ShouldBe(1);
    }

    [Test]
    public async Task SetVisibility_WhenNotConfirmed_ShouldCountAndWriteNothing()
    {
        var (page, ownPublic) = await UsedPageAsync();
        await PageRowSeed.VisibilityAsync(Factory, page, Visibility.Private);
        await PageRowSeed.VisibilityAsync(Factory, page, Visibility.Public);
        var stampBefore = await StampAsync(page);
        stampBefore.ShouldNotBeNull();
        Clock.Advance(TimeSpan.FromMinutes(10));

        using var response = await Client.PutAsJsonAsync($"/api/pages/{page}/visibility", new { visibility = "private" });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var view = await response.Content.ReadFromJsonAsync<JsonElement>();
        JsonShape.AssertMatches(view, PageScreenShapes.VISIBILITY_FILE, PageScreenShapes.Visibility);
        view.GetProperty("applied").GetBoolean().ShouldBeFalse();
        view.GetProperty("othersLosing").GetInt32().ShouldBe(2);
        view.GetProperty("playbooksMadePrivate").EnumerateArray().Select(p => p.GetProperty("id").GetString()).ShouldBe([ownPublic]);
        (await Client.GetFromJsonAsync<JsonElement>($"/api/pages/{page}")).GetProperty("visibility").GetString().ShouldBe("public");
        (await PlaybookVisibilityAsync(ownPublic)).ShouldBe(Visibility.Public);
        (await StampAsync(page)).ShouldBe(stampBefore);
        (await Client.GetFromJsonAsync<JsonElement>($"/api/pages/{page}")).GetProperty("revision").GetInt64().ShouldBe(1);
    }

    [Test]
    public async Task SetVisibility_WhenPrivateAndOwnPublicPlaybookUsesIt_ShouldMakeBothPrivate()
    {
        var (page, ownPublic) = await UsedPageAsync();
        var ownPrivate = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, Short());
        await PlaybookRowSeed.PartsAsync(Factory, ownPrivate, new PlaybookSeedPart(page, "Page"));
        var othersPublic = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Alex, Short(), visibility: Visibility.Public);
        await PlaybookRowSeed.PartsAsync(Factory, othersPublic, new PlaybookSeedPart(page, "Page"));

        using var response = await Client.PutAsJsonAsync($"/api/pages/{page}/visibility", new { visibility = "private", confirm = true });

        var view = await response.Content.ReadFromJsonAsync<JsonElement>();
        view.GetProperty("applied").GetBoolean().ShouldBeTrue();
        view.GetProperty("visibility").GetString().ShouldBe("private");
        view.GetProperty("othersLosing").GetInt32().ShouldBe(3);
        view.GetProperty("playbooksMadePrivate").EnumerateArray().Select(p => p.GetProperty("id").GetString()).ShouldBe([ownPublic]);
        (await PlaybookVisibilityAsync(ownPublic)).ShouldBe(Visibility.Private);
        (await PlaybookVisibilityAsync(othersPublic)).ShouldBe(Visibility.Public);
    }

    [Test]
    public async Task SetVisibility_WhenPrivate_ShouldStampVisibilityChangedAtAndKeepRevision()
    {
        var created = await CreateAsync(Short());
        var id = created.GetProperty("id").GetString()!;
        using var made = await Client.PutAsJsonAsync($"/api/pages/{id}/visibility", new { visibility = "public", confirm = true });
        var madePublicAt = await StampAsync(id);
        madePublicAt.ShouldNotBeNull();
        Clock.Advance(TimeSpan.FromMinutes(10));
        var now = Clock.GetUtcNow();

        using var response = await Client.PutAsJsonAsync($"/api/pages/{id}/visibility", new { visibility = "private", confirm = true });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var after = await Client.GetFromJsonAsync<JsonElement>($"/api/pages/{id}");
        after.GetProperty("revision").GetInt64().ShouldBe(1);
        after.GetProperty("lastEdit").GetString().ShouldBe($"10 min ago, {TestUser.Sam.Name} via the web");
        var stamp = await StampAsync(id);
        stamp.ShouldBe(now);
        stamp.ShouldNotBe(madePublicAt);
    }

    [Test]
    public async Task SetVisibility_WhenSameAsNow_ShouldApplyAndWriteNothing()
    {
        var created = await CreateAsync(Short());
        var id = created.GetProperty("id").GetString()!;

        using var response = await Client.PutAsJsonAsync($"/api/pages/{id}/visibility", new { visibility = "private" });

        var view = await response.Content.ReadFromJsonAsync<JsonElement>();
        view.GetProperty("applied").GetBoolean().ShouldBeTrue();
        (await StampAsync(id)).ShouldBeNull();
    }

    [Test]
    public async Task SetVisibility_WhenPublicAgain_ShouldBringItBackForOthers()
    {
        var created = await CreateAsync(Short());
        var id = created.GetProperty("id").GetString()!;
        using var alex = ClientFor(TestUser.Alex);
        using var open = await Client.PutAsJsonAsync($"/api/pages/{id}/visibility", new { visibility = "public", confirm = true });
        (await alex.GetAsync($"/api/pages/{id}")).StatusCode.ShouldBe(HttpStatusCode.OK);
        using var close = await Client.PutAsJsonAsync($"/api/pages/{id}/visibility", new { visibility = "private", confirm = true });
        (await alex.GetAsync($"/api/pages/{id}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);

        using var again = await Client.PutAsJsonAsync($"/api/pages/{id}/visibility", new { visibility = "public", confirm = true });

        again.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await alex.GetAsync($"/api/pages/{id}")).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Delete_WhenUsed_ShouldReturnMissingInIncludingOwnersOwn()
    {
        var page = await PageRowSeed.PageAsync(Factory, TestUser.Sam, Short(), visibility: Visibility.Public);
        foreach (var owner in new[] { TestUser.Sam, TestUser.Alex })
        {
            var playbook = await PlaybookRowSeed.PlaybookAsync(Factory, owner, Short());
            await PlaybookRowSeed.PartsAsync(Factory, playbook, new PlaybookSeedPart(page, "Page"));
        }
        var gone = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Mira, Short());
        await PlaybookRowSeed.PartsAsync(Factory, gone, new PlaybookSeedPart(page, "Page"));
        await PlaybookRowSeed.DeletedAsync(Factory, gone);

        using var response = await Client.DeleteAsync($"/api/pages/{page}");

        response.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await Client.GetAsync($"/api/pages/{page}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await db.Pages.AsNoTracking().SingleAsync(p => p.Id == page)).DeletedAt.ShouldNotBeNull();
        (await db.PlaybookParts.CountAsync(p => p.PageId == page)).ShouldBe(3);
    }

    [Test]
    public async Task Delete_WhenQueriedThroughTheService_ShouldAnswerMissingIn()
    {
        var page = await PageRowSeed.PageAsync(Factory, TestUser.Sam, Short(), visibility: Visibility.Public);
        foreach (var owner in new[] { TestUser.Sam, TestUser.Alex })
        {
            var playbook = await PlaybookRowSeed.PlaybookAsync(Factory, owner, Short());
            await PlaybookRowSeed.PartsAsync(Factory, playbook, new PlaybookSeedPart(page, "Page"));
        }
        await using var scope = Factory.Services.CreateAsyncScope();
        var user = await TestPeople.SignInAsync(scope.ServiceProvider, TestUser.Sam);

        var missingIn = await scope.ServiceProvider.GetRequiredService<IPageCommands>().DeleteAsync(new Playbooks.PlaybookTestActor(user.Id, user.Email), page);

        missingIn.ShouldBe(2);
    }

    [Test]
    public async Task Duplicate_WhenSomeoneElsesPublicPage_ShouldMakePrivateCopyWithCopyName()
    {
        var shortName = Short();
        var source = await PageRowSeed.PageAsync(Factory, TestUser.Alex, shortName, name: "Alex's page", purpose: "Alex's purpose.", text: "Alex's text.", visibility: Visibility.Public);

        using var first = await Client.PostAsync($"/api/pages/{source}/duplicate", content: null);
        using var second = await Client.PostAsync($"/api/pages/{source}/duplicate", content: null);

        first.StatusCode.ShouldBe(HttpStatusCode.Created);
        var copy = await first.Content.ReadFromJsonAsync<JsonElement>();
        copy.GetProperty("name").GetString().ShouldBe("Alex's page (copy)");
        copy.GetProperty("shortName").GetString().ShouldBe($"{shortName}-copy");
        copy.GetProperty("purpose").GetString().ShouldBe("Alex's purpose.");
        copy.GetProperty("text").GetString().ShouldBe("Alex's text.");
        copy.GetProperty("visibility").GetString().ShouldBe("private");
        copy.GetProperty("revision").GetInt64().ShouldBe(1);
        copy.GetProperty("owner").ValueKind.ShouldBe(JsonValueKind.Null);
        (await second.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("shortName").GetString().ShouldBe($"{shortName}-copy-2");
    }

    [Test]
    public async Task Duplicate_WhenNameAndShortNameAreLong_ShouldCutThemToFit()
    {
        var shortName = "x" + new string('a', 39);
        var source = await PageRowSeed.PageAsync(Factory, TestUser.Sam, shortName, name: new string('n', 80));

        using var response = await Client.PostAsync($"/api/pages/{source}/duplicate", content: null);

        var copy = await response.Content.ReadFromJsonAsync<JsonElement>();
        copy.GetProperty("name").GetString()!.Length.ShouldBe(80);
        copy.GetProperty("name").GetString().ShouldEndWith(" (copy)");
        copy.GetProperty("shortName").GetString().ShouldBe(shortName[..35] + "-copy");
    }

    // Sam's public page used by two other people's playbooks and by Sam's own public playbook. Returns the page and that playbook.
    private async Task<(string Page, string OwnPublic)> UsedPageAsync()
    {
        var page = await PageRowSeed.PageAsync(Factory, TestUser.Sam, Short(), visibility: Visibility.Public);
        var ownPublic = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, Short(), visibility: Visibility.Public);
        await PlaybookRowSeed.PartsAsync(Factory, ownPublic, new PlaybookSeedPart(page, "Page"));
        foreach (var other in new[] { TestUser.Alex, TestUser.Mira })
        {
            var playbook = await PlaybookRowSeed.PlaybookAsync(Factory, other, Short());
            await PlaybookRowSeed.PartsAsync(Factory, playbook, new PlaybookSeedPart(page, "Page"));
        }
        return (page, ownPublic);
    }

    private async Task<Visibility> PlaybookVisibilityAsync(string id)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().Playbooks.AsNoTracking().Where(p => p.Id == id).Select(p => p.Visibility).SingleAsync();
    }

    private async Task<DateTimeOffset?> StampAsync(string pageId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().Pages.AsNoTracking().Where(p => p.Id == pageId).Select(p => p.VisibilityChangedAt).SingleAsync();
    }

    private async Task<JsonElement> CreateAsync(string shortName)
    {
        using var response = await Client.PostAsJsonAsync("/api/pages", Form(shortName));
        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private static object Form(string shortName, string name = "A page", string text = "Do the thing.")
        => new { name, shortName, purpose = "A page for the store tests", text };

    private static object Update(JsonElement view, string? name = null, string? shortName = null, long revision = 1) => new
    {
        name = name ?? view.GetProperty("name").GetString(),
        shortName = shortName ?? view.GetProperty("shortName").GetString(),
        purpose = view.GetProperty("purpose").GetString(),
        text = view.GetProperty("text").GetString(),
        revision,
    };

    private static string Short() => "t" + Guid.NewGuid().ToString("N")[..13];
}

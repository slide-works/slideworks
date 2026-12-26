using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Playbooks;

// The real parts store through the playbook routes (SW-1430 C3). Sam owns the playbooks; Alex and Mira read them or own pages.
// Pages and part rows are seeded with PageRowSeed and PlaybookRowSeed. Each test uses short names of its own.
[TestFixture]
public class PlaybookPartsTests : ApiTestFixture
{
    [Test]
    public async Task Write_WhenPagesAndOwnText_ShouldRoundTripInOrder()
    {
        var first = await PageAsync(TestUser.Sam, "First", text: "First text.");
        var second = await PageAsync(TestUser.Sam, "Second", text: "Second text.");
        var id = await PlaybookAsync(TestUser.Sam, prompt: "Own text.");

        using var response = await PutAsync(TestUser.Sam, id, [Page(first), Prompt(), Page(second)], prompt: "Own text.");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var saved = await response.Content.ReadFromJsonAsync<JsonElement>();
        KindsOf(saved).ShouldBe(["page", "prompt", "page"]);
        var again = await GetAsync(TestUser.Sam, id);
        again.GetProperty("parts").EnumerateArray().Select(p => p.GetProperty("pageId").GetString()).ShouldBe([first, null, second]);
        var joined = (await JoinedAsync(TestUser.Sam, id)).GetProperty("text").GetString();
        joined.ShouldNotBeNull();
        joined.IndexOf("First text.", StringComparison.Ordinal).ShouldBeLessThan(joined.IndexOf("Own text.", StringComparison.Ordinal));
        joined.IndexOf("Own text.", StringComparison.Ordinal).ShouldBeLessThan(joined.IndexOf("Second text.", StringComparison.Ordinal));
        (await RowsAsync(id)).Select(r => r.Position).ShouldBe([0, 1, 2]);
    }

    [Test]
    public async Task Write_WhenOnlyOwnText_ShouldWriteNoRows()
    {
        var page = await PageAsync(TestUser.Sam, "Dropped");
        var id = await PlaybookAsync(TestUser.Sam);
        (await PutAsync(TestUser.Sam, id, [Page(page), Prompt()])).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await RowsAsync(id)).Count.ShouldBe(2);

        using var response = await PutAsync(TestUser.Sam, id, [Prompt()], revision: 2);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await RowsAsync(id)).ShouldBeEmpty();
        KindsOf(await GetAsync(TestUser.Sam, id)).ShouldBe(["prompt"]);
    }

    [Test]
    public async Task Write_WhenPartsNull_ShouldKeepTheList()
    {
        var page = await PageAsync(TestUser.Sam, "Kept");
        var id = await PlaybookAsync(TestUser.Sam);
        (await PutAsync(TestUser.Sam, id, [Page(page), Prompt()])).StatusCode.ShouldBe(HttpStatusCode.OK);

        using var response = await PutAsync(TestUser.Sam, id, null, revision: 2, name: "Renamed");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        KindsOf(await response.Content.ReadFromJsonAsync<JsonElement>()).ShouldBe(["page", "prompt"]);
    }

    [Test]
    public async Task Write_When21Parts_ShouldRefusePartsInvalid()
    {
        var page = await PageAsync(TestUser.Sam, "Many");
        var id = await PlaybookAsync(TestUser.Sam);

        using var response = await PutAsync(TestUser.Sam, id, Enumerable.Repeat(Page(page), 21).ToArray());

        await ShouldRefuseAsync(response, "parts_invalid", "A playbook can have up to 20 parts.");
        (await RowsAsync(id)).ShouldBeEmpty();
    }

    [Test]
    public async Task Write_WhenTwoOwnTextParts_ShouldRefuse()
    {
        var id = await PlaybookAsync(TestUser.Sam);

        using var response = await PutAsync(TestUser.Sam, id, [Prompt(), Prompt()]);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        await ShouldRefuseAsync(response, "parts_invalid", "A playbook has its own text once.");
    }

    [Test]
    public async Task Write_WhenPartHasWrongShape_ShouldRefuse()
    {
        var page = await PageAsync(TestUser.Sam, "Shape");
        var id = await PlaybookAsync(TestUser.Sam);

        using var noId = await PutAsync(TestUser.Sam, id, [new { kind = "page" }]);
        using var promptWithPage = await PutAsync(TestUser.Sam, id, [new { kind = "prompt", pageId = page }]);

        noId.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        await ShouldRefuseAsync(noId, "parts_invalid", "Each part is a page or the playbook's own text.");
        await ShouldRefuseAsync(promptWithPage, "parts_invalid", "Each part is a page or the playbook's own text.");
    }

    [Test]
    public async Task Write_WhenPageNotVisibleAndNew_ShouldRefusePageUnknown()
    {
        var hidden = await PageAsync(TestUser.Mira, "Hidden");
        var deleted = await PageAsync(TestUser.Sam, "Gone", visibility: Visibility.Public);
        await PageRowSeed.DeletedAsync(Factory, deleted);
        var id = await PlaybookAsync(TestUser.Sam);

        using var others = await PutAsync(TestUser.Sam, id, [Page(hidden), Prompt()]);
        using var gone = await PutAsync(TestUser.Sam, id, [Page(deleted), Prompt()]);

        await ShouldRefuseAsync(others, "page_unknown", $"There's no page {hidden} you can use.");
        await ShouldRefuseAsync(gone, "page_unknown", $"There's no page {deleted} you can use.");
        (await RowsAsync(id)).ShouldBeEmpty();
    }

    [Test]
    public async Task Write_WhenMissingPartKept_ShouldKeepItsPlace()
    {
        var mine = await PageAsync(TestUser.Sam, "Mine");
        var theirs = await PageAsync(TestUser.Mira, "Theirs", name: "Their rules", visibility: Visibility.Public);
        var id = await PlaybookAsync(TestUser.Sam);
        (await PutAsync(TestUser.Sam, id, [Page(theirs), Page(mine), Prompt()])).StatusCode.ShouldBe(HttpStatusCode.OK);
        await PageRowSeed.VisibilityAsync(Factory, theirs, Visibility.Private);

        using var response = await PutAsync(TestUser.Sam, id, [Page(theirs), Page(mine), Prompt()], revision: 2);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var parts = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("parts");
        parts[0].GetProperty("pageId").GetString().ShouldBe(theirs);
        parts[0].GetProperty("missing").GetProperty("why").GetString().ShouldBe("private");
        parts[0].GetProperty("name").GetString().ShouldBe("Their rules");
        (await RowsAsync(id)).Single(r => r.PageId == theirs).PageName.ShouldBe("Their rules");
    }

    [Test]
    public async Task Write_WhenPageRenamed_ShouldRefreshStoredNameForVisiblePages()
    {
        var page = await PageAsync(TestUser.Sam, "Renamed", name: "Old name");
        var id = await PlaybookAsync(TestUser.Sam);
        (await PutAsync(TestUser.Sam, id, [Page(page), Prompt()])).StatusCode.ShouldBe(HttpStatusCode.OK);
        await PageRowSeed.EditAsync(Factory, page, name: "New name");

        (await PutAsync(TestUser.Sam, id, [Page(page), Prompt()], revision: 2)).StatusCode.ShouldBe(HttpStatusCode.OK);

        (await RowsAsync(id)).Single(r => r.PageId == page).PageName.ShouldBe("New name");
    }

    [Test]
    public async Task Write_WhenPublicPlaybookGetsPrivatePage_ShouldRefusePrivatePagesWithNames()
    {
        var alpha = await PageAsync(TestUser.Sam, "Alpha", name: "Alpha rules");
        var beta = await PageAsync(TestUser.Sam, "Beta", name: "Beta rules");
        var id = await PlaybookAsync(TestUser.Sam, Visibility.Public);

        using var one = await PutAsync(TestUser.Sam, id, [Page(alpha), Prompt()]);
        using var two = await PutAsync(TestUser.Sam, id, [Page(beta), Page(alpha), Prompt()]);

        await ShouldRefuseAsync(one, "private_pages", "It uses 1 private page, Alpha rules. A public playbook can only use public pages, or people who run it would get text they can't see.");
        await ShouldRefuseAsync(two, "private_pages", "It uses 2 private pages: Beta rules, Alpha rules. A public playbook can only use public pages, or people who run it would get text they can't see.");
        (await RowsAsync(id)).ShouldBeEmpty();
    }

    [Test]
    public async Task Write_WhenMakePagesPublic_ShouldMakeOwnPagesPublicInSameSave()
    {
        var own = await PageAsync(TestUser.Sam, "Own", name: "Own rules");
        var others = await PageAsync(TestUser.Mira, "Others", visibility: Visibility.Public);
        var id = await PlaybookAsync(TestUser.Sam, Visibility.Public);

        using var response = await PutAsync(TestUser.Sam, id, [Page(own), Page(others), Prompt()], makePagesPublic: true);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var page = await PageStateAsync(own);
        page.Visibility.ShouldBe(Visibility.Public);
        page.VisibilityChangedAt.ShouldNotBeNull();
        (await RowsAsync(id)).Count.ShouldBe(3);
        (await PageStateAsync(others)).VisibilityChangedAt.ShouldBeNull();
    }

    [Test]
    public async Task Write_WhenMakePagesPublicButRefusedLater_ShouldMakeNothingPublic()
    {
        var own = await PageAsync(TestUser.Sam, "Atomic");
        var hidden = await PageAsync(TestUser.Mira, "Atomic-hidden");
        var id = await PlaybookAsync(TestUser.Sam, Visibility.Public);

        using var response = await PutAsync(TestUser.Sam, id, [Page(own), Page(hidden)], makePagesPublic: true);

        await ShouldRefuseAsync(response, "page_unknown", $"There's no page {hidden} you can use.");
        (await PageStateAsync(own)).Visibility.ShouldBe(Visibility.Private);
    }

    [Test]
    public async Task Write_WhenOwnTextEmptyAndNoPage_ShouldRefusePromptInvalid()
    {
        var page = await PageAsync(TestUser.Sam, "Alone");
        var id = await PlaybookAsync(TestUser.Sam);

        using var refused = await PutAsync(TestUser.Sam, id, [Prompt()], prompt: "");
        using var allowed = await PutAsync(TestUser.Sam, id, [Page(page)], prompt: "");

        await ShouldRefuseAsync(refused, "prompt_invalid", "The prompt is empty.");
        allowed.StatusCode.ShouldBe(HttpStatusCode.OK);
        KindsOf(await allowed.Content.ReadFromJsonAsync<JsonElement>()).ShouldBe(["page"]);
    }

    [Test]
    public async Task Write_WhenRevisionStale_ShouldWriteNoPartRows()
    {
        var page = await PageAsync(TestUser.Sam, "Stale");
        var id = await PlaybookAsync(TestUser.Sam);

        using var response = await PutAsync(TestUser.Sam, id, [Page(page), Prompt()], revision: 7);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        (await RowsAsync(id)).ShouldBeEmpty();
    }

    [Test]
    public async Task Write_WhenCreatedWithParts_ShouldWriteThem()
    {
        var page = await PageAsync(TestUser.Sam, "Created");
        var form = new
        {
            name = "With parts", shortName = "w" + Guid.NewGuid().ToString("N")[..10], purpose = "p", template = (string?)null, prompt = "Own.",
            inputs = Array.Empty<object>(), parts = new object[] { Prompt(), Page(page) },
        };

        using var response = await Client.PostAsJsonAsync("/api/playbooks", form);

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        KindsOf(await response.Content.ReadFromJsonAsync<JsonElement>()).ShouldBe(["prompt", "page"]);
    }

    [Test]
    public async Task Resolve_WhenOthersPageMadePrivate_ShouldBeMissingPrivateWithSince()
    {
        var page = await PageAsync(TestUser.Mira, "Shared-rules", name: "Shared rules", text: "Shared text.", visibility: Visibility.Public);
        var id = await PlaybookAsync(TestUser.Sam, Visibility.Public, prompt: "Own text.");
        (await PutAsync(TestUser.Sam, id, [Page(page), Prompt()])).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await GetAsync(TestUser.Alex, id)).GetProperty("parts")[0].GetProperty("missing").ValueKind.ShouldBe(JsonValueKind.Null);
        Clock.Advance(TimeSpan.FromDays(2));
        await PageRowSeed.VisibilityAsync(Factory, page, Visibility.Private);

        // Only the playbook's owner still reads the name (C10).
        var others = (await GetAsync(TestUser.Alex, id)).GetProperty("parts")[0];
        others.GetProperty("missing").GetProperty("why").GetString().ShouldBe("notShared");
        others.GetProperty("name").ValueKind.ShouldBe(JsonValueKind.Null);
        others.GetProperty("purpose").ValueKind.ShouldBe(JsonValueKind.Null);
        (await JoinedAsync(TestUser.Alex, id)).GetProperty("text").GetString().ShouldNotBeNull().ShouldNotContain("Shared");

        foreach (var reader in new[] { TestUser.Sam })
        {
            var part = (await GetAsync(reader, id)).GetProperty("parts")[0];
            part.GetProperty("missing").GetProperty("why").GetString().ShouldBe("private");
            part.GetProperty("missing").GetProperty("since").GetString().ShouldBe(DisplayDate());
            part.GetProperty("name").GetString().ShouldBe("Shared rules");
            part.GetProperty("visibility").ValueKind.ShouldBe(JsonValueKind.Null);
            part.GetProperty("revision").ValueKind.ShouldBe(JsonValueKind.Null);
            part.GetProperty("length").ValueKind.ShouldBe(JsonValueKind.Null);
            part.GetProperty("purpose").ValueKind.ShouldBe(JsonValueKind.Null);
            var joined = (await JoinedAsync(reader, id)).GetProperty("text").GetString();
        joined.ShouldNotBeNull();
            joined.ShouldContain("This part is missing: its owner made the page private on");
            joined.ShouldNotContain("Shared text.");
        }
        (await GetAsync(TestUser.Mira, id)).GetProperty("parts")[0].GetProperty("missing").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public async Task Resolve_WhenPageDeleted_ShouldBeMissingDeletedForOwnerToo()
    {
        var page = await PageAsync(TestUser.Sam, "Deleted-one", name: "Deleted one", visibility: Visibility.Public);
        var id = await PlaybookAsync(TestUser.Sam);
        (await PutAsync(TestUser.Sam, id, [Page(page), Prompt()])).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await GetAsync(TestUser.Sam, id)).GetProperty("parts")[0].GetProperty("missing").ValueKind.ShouldBe(JsonValueKind.Null);

        await PageRowSeed.DeletedAsync(Factory, page);

        var after = await GetAsync(TestUser.Sam, id);
        after.GetProperty("parts")[0].GetProperty("missing").GetProperty("why").GetString().ShouldBe("deleted");
        (await JoinedAsync(TestUser.Sam, id)).GetProperty("text").GetString().ShouldNotBeNull().ShouldContain("its owner deleted the page on");
    }

    [Test]
    public async Task Resolve_WhenPageMadePublicAgain_ShouldComeBack()
    {
        var page = await PageAsync(TestUser.Mira, "Flip", text: "Flip text.", visibility: Visibility.Public);
        var id = await PlaybookAsync(TestUser.Sam);
        (await PutAsync(TestUser.Sam, id, [Page(page), Prompt()])).StatusCode.ShouldBe(HttpStatusCode.OK);
        await PageRowSeed.VisibilityAsync(Factory, page, Visibility.Private);
        (await GetAsync(TestUser.Sam, id)).GetProperty("parts")[0].GetProperty("missing").ValueKind.ShouldBe(JsonValueKind.Object);

        await PageRowSeed.VisibilityAsync(Factory, page, Visibility.Public);

        var part = (await GetAsync(TestUser.Sam, id)).GetProperty("parts")[0];
        part.GetProperty("missing").ValueKind.ShouldBe(JsonValueKind.Null);
        part.GetProperty("owner").GetString().ShouldBe(TestUser.Mira.Name);
        part.GetProperty("length").GetInt32().ShouldBe("Flip text.".Length);
    }

    [Test]
    public async Task Resolve_WhenOwnPrivatePageInOwnPlaybook_ShouldShow()
    {
        var page = await PageAsync(TestUser.Sam, "Own-private", text: "Mine only.");
        var id = await PlaybookAsync(TestUser.Sam);

        (await PutAsync(TestUser.Sam, id, [Page(page), Prompt()])).StatusCode.ShouldBe(HttpStatusCode.OK);

        var part = (await GetAsync(TestUser.Sam, id)).GetProperty("parts")[0];
        part.GetProperty("missing").ValueKind.ShouldBe(JsonValueKind.Null);
        part.GetProperty("owner").ValueKind.ShouldBe(JsonValueKind.Null);
        part.GetProperty("visibility").GetString().ShouldBe("private");
        (await JoinedAsync(TestUser.Sam, id)).GetProperty("text").GetString().ShouldNotBeNull().ShouldContain("Mine only.");
    }

    [Test]
    public async Task Summaries_WhenOneMissing_ShouldCountIt()
    {
        var kept = await PageAsync(TestUser.Sam, "Sum-kept");
        var lost = await PageAsync(TestUser.Mira, "Sum-lost", visibility: Visibility.Public);
        var id = await PlaybookAsync(TestUser.Sam, name: "Summed playbook");
        var plain = await PlaybookAsync(TestUser.Sam, name: "Plain playbook");
        (await PutAsync(TestUser.Sam, id, [Page(kept), Page(lost), Prompt()])).StatusCode.ShouldBe(HttpStatusCode.OK);
        await PageRowSeed.VisibilityAsync(Factory, lost, Visibility.Private);

        var list = await Client.GetFromJsonAsync<JsonElement>("/api/playbooks");

        var rows = list.GetProperty("mine").EnumerateArray().ToList();
        var parts = rows.Single(r => r.GetProperty("id").GetString() == id).GetProperty("parts");
        parts.GetProperty("pages").GetInt32().ShouldBe(2);
        parts.GetProperty("ownText").GetBoolean().ShouldBeTrue();
        parts.GetProperty("missing").GetInt32().ShouldBe(1);
        var none = rows.Single(r => r.GetProperty("id").GetString() == plain).GetProperty("parts");
        none.GetProperty("pages").GetInt32().ShouldBe(0);
        none.GetProperty("ownText").GetBoolean().ShouldBeTrue();
        none.GetProperty("missing").GetInt32().ShouldBe(0);
    }

    [Test]
    public async Task Duplicate_WhenParts_ShouldCopyThem()
    {
        var kept = await PageAsync(TestUser.Sam, "Dup-kept", name: "Dup kept");
        var lost = await PageAsync(TestUser.Mira, "Dup-lost", name: "Dup lost", visibility: Visibility.Public);
        var id = await PlaybookAsync(TestUser.Sam);
        (await PutAsync(TestUser.Sam, id, [Page(kept), Prompt(), Page(lost)])).StatusCode.ShouldBe(HttpStatusCode.OK);
        await PageRowSeed.VisibilityAsync(Factory, lost, Visibility.Private);

        using var response = await Client.PostAsync($"/api/playbooks/{id}/duplicate", null);

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        var copy = await response.Content.ReadFromJsonAsync<JsonElement>();
        var parts = copy.GetProperty("parts").EnumerateArray().ToList();
        parts.Select(p => p.GetProperty("kind").GetString()).ShouldBe(["page", "prompt", "page"]);
        parts[2].GetProperty("pageId").GetString().ShouldBe(lost);
        parts[2].GetProperty("missing").GetProperty("why").GetString().ShouldBe("private");
        parts[2].GetProperty("name").GetString().ShouldBe("Dup lost");
        (await RowsAsync(copy.GetProperty("id").GetString().ShouldNotBeNull())).Select(r => r.Position).ShouldBe([0, 1, 2]);
    }

    [Test]
    public async Task Joined_WhenPagesEdited_ShouldShowTheNewTextOnNextRead()
    {
        var page = await PageAsync(TestUser.Mira, "Live-text", text: "Before the edit.", visibility: Visibility.Public);
        var id = await PlaybookAsync(TestUser.Sam);
        (await PutAsync(TestUser.Sam, id, [Page(page), Prompt()])).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await JoinedAsync(TestUser.Sam, id)).GetProperty("text").GetString().ShouldNotBeNull().ShouldContain("Before the edit.");

        await PageRowSeed.EditAsync(Factory, page, text: "After the edit.");

        var text = (await JoinedAsync(TestUser.Sam, id)).GetProperty("text").GetString();
        text.ShouldNotBeNull();
        text.ShouldContain("After the edit.");
        text.ShouldNotContain("Before the edit.");
        text.ShouldContain("revision 2");
    }

    private string DisplayDate()
    {
        using var scope = Factory.Services.CreateScope();
        return scope.ServiceProvider.GetRequiredService<SlideWorks.WebApi.Infrastructure.IDisplayDates>().Format(Clock.GetUtcNow());
    }

    private static object Page(string id) => new { kind = "page", pageId = id };

    private static object Prompt() => new { kind = "prompt" };

    private static string?[] KindsOf(JsonElement view) => [.. view.GetProperty("parts").EnumerateArray().Select(p => p.GetProperty("kind").GetString())];

    private async Task<string> PageAsync(TestUser owner, string shortName, string name = "Seeded page", string text = "Seeded text.", Visibility visibility = Visibility.Private)
        => await PageRowSeed.PageAsync(Factory, owner, shortName + "-" + Guid.NewGuid().ToString("N")[..6], name: name, text: text, visibility: visibility);

    private async Task<string> PlaybookAsync(TestUser owner, Visibility visibility = Visibility.Private, string prompt = "Build the deck.", string name = "Parts playbook")
        => await PlaybookRowSeed.PlaybookAsync(Factory, owner, "p" + Guid.NewGuid().ToString("N")[..12], name: name, prompt: prompt, visibility: visibility);

    private async Task<HttpResponseMessage> PutAsync(TestUser person, string id, object[]? parts, long revision = 1, string name = "Parts playbook", string prompt = "Build the deck.", bool makePagesPublic = false)
    {
        var shortName = (await GetAsync(TestUser.Sam, id)).GetProperty("shortName").GetString();
        return await ClientFor(person).PutAsJsonAsync($"/api/playbooks/{id}", new
        {
            name, shortName, purpose = "p", template = (string?)null, prompt, inputs = Array.Empty<object>(),
            revision, parts, makePagesPublic,
        });
    }

    private async Task<JsonElement> GetAsync(TestUser person, string id) => await ClientFor(person).GetFromJsonAsync<JsonElement>($"/api/playbooks/{id}");

    private async Task<JsonElement> JoinedAsync(TestUser person, string id) => await ClientFor(person).GetFromJsonAsync<JsonElement>($"/api/playbooks/{id}/joined");

    private static async Task ShouldRefuseAsync(HttpResponseMessage response, string code, string message)
    {
        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        body.GetProperty("error").GetString().ShouldBe(code);
        body.GetProperty("message").GetString().ShouldBe(message);
    }

    private async Task<List<Features.Playbooks.Data.PlaybookPartRecord>> RowsAsync(string playbookId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await db.PlaybookParts.AsNoTracking().Where(p => p.PlaybookId == playbookId).OrderBy(p => p.Position).ToListAsync();
    }

    private async Task<Features.Pages.Data.PageRecord> PageStateAsync(string pageId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().Pages.AsNoTracking().SingleAsync(p => p.Id == pageId);
    }
}

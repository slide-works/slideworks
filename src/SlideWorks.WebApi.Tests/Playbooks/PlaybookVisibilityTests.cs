using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Playbooks;

// Going Public and back through the real sharing route, and the notice. Pages and playbooks are seeded with the row seeds; a page
// is made public only by the save itself. Each test has its own short names, and the notice tests their own people.
[TestFixture]
public class PlaybookVisibilityTests : ApiTestFixture
{
    [Test]
    public async Task Set_WhenPublicWithOwnPrivatePage_ShouldRefusePrivatePagesNamingIt()
    {
        var id = await PlaybookWithPagesAsync(TestUser.Sam, [("Stakeholder voice", Visibility.Private)]);

        using var response = await Put(TestUser.Sam, id, "public");

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadAsStringAsync()).ShouldBe(
            """{"error":"private_pages","message":"It uses 1 private page, Stakeholder voice. A public playbook can only use public pages, or people who run it would get text they can't see."}""");
        (await Get(TestUser.Sam, id)).GetProperty("visibility").GetString().ShouldBe("private");
    }

    [Test]
    public async Task Set_WhenMakePagesPublic_ShouldMakeBothPublicInOneTransaction()
    {
        var id = await PlaybookWithPagesAsync(TestUser.Sam, [("First page", Visibility.Private), ("Second page", Visibility.Private), ("Open page", Visibility.Public)]);

        using var response = await Put(TestUser.Sam, id, "public", makePagesPublic: true);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var sharing = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("sharing");
        sharing.GetProperty("level").GetString().ShouldBe("public");
        sharing.GetProperty("privatePages").GetArrayLength().ShouldBe(0);
        (await PageVisibilitiesAsync(id)).ShouldBe([Visibility.Public, Visibility.Public, Visibility.Public]);
    }

    [Test]
    public async Task Set_WhenPublicWithMissingPart_ShouldNotBlock()
    {
        var gone = await PageRowSeed.PageAsync(Factory, TestUser.Mira, ShortName(), name: "Gone", visibility: Visibility.Private);
        var other = await PageRowSeed.PageAsync(Factory, TestUser.Mira, ShortName(), name: "Hers", visibility: Visibility.Private);
        var deleted = await PageRowSeed.PageAsync(Factory, TestUser.Sam, ShortName(), name: "Deleted");
        await PageRowSeed.DeletedAsync(Factory, deleted);
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, ShortName());
        await PlaybookRowSeed.PartsAsync(Factory, id, PlaybookSeedPart.Prompt(), PlaybookSeedPart.Page(gone, "Gone"), PlaybookSeedPart.Page(other, "Hers"), PlaybookSeedPart.Page(deleted, "Deleted"));

        using var response = await Put(TestUser.Sam, id, "public");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await PageVisibilitiesAsync(id)).ShouldBe([Visibility.Private, Visibility.Private, Visibility.Private]);
    }

    [Test]
    public async Task Set_WhenNotOwner_ShouldRefuseNotOwner()
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, ShortName(), visibility: Visibility.Public);

        using var response = await Put(TestUser.Alex, id, "private");

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        (await response.Content.ReadAsStringAsync()).ShouldContain("\"error\":\"not_owner\"");
        (await response.Content.ReadAsStringAsync()).ShouldBe(
            """{"error":"not_owner","message":"Only the owner can change this playbook. Duplicate it to make your own copy."}""");
        (await Get(TestUser.Sam, id)).GetProperty("visibility").GetString().ShouldBe("public");
    }

    [Test]
    public async Task Set_WhenRepeatedPrivatePage_ShouldNameItOnceAndPublishIt()
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, ShortName());
        var page = await PageRowSeed.PageAsync(Factory, TestUser.Sam, ShortName(), name: "Twice used");
        await PlaybookRowSeed.PartsAsync(Factory, id, PlaybookSeedPart.Prompt(), PlaybookSeedPart.Page(page, "Twice used"), PlaybookSeedPart.Page(page, "Twice used"));

        using var refused = await Put(TestUser.Sam, id, "public");
        using var made = await Put(TestUser.Sam, id, "public", makePagesPublic: true);

        (await refused.Content.ReadAsStringAsync()).ShouldContain("It uses 1 private page, Twice used. A public");
        made.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await PageVisibilitiesAsync(id)).ShouldBe([Visibility.Public, Visibility.Public]);
    }

    [Test]
    public async Task Set_WhenStranger_ShouldBe404()
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, ShortName());

        using var response = await Put(TestUser.Mira, id, "public");

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await Get(TestUser.Sam, id)).GetProperty("visibility").GetString().ShouldBe("private");
    }

    [Test]
    public async Task Set_WhenChanged_ShouldKeepRevisionAndLastEdit()
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, ShortName());
        var before = await Get(TestUser.Sam, id);

        using var made = await Put(TestUser.Sam, id, "public");
        using var back = await Put(TestUser.Sam, id, "private");

        made.StatusCode.ShouldBe(HttpStatusCode.OK);
        back.StatusCode.ShouldBe(HttpStatusCode.OK);
        var after = await Get(TestUser.Sam, id);
        after.GetProperty("visibility").GetString().ShouldBe("private");
        after.GetProperty("revision").GetInt64().ShouldBe(before.GetProperty("revision").GetInt64());
        after.GetProperty("lastEdit").GetString().ShouldBe(before.GetProperty("lastEdit").GetString());
    }

    [Test]
    public async Task Set_WhenGoingPrivateWithPrivatePage_ShouldNotCheckPages()
    {
        var id = await PlaybookWithPagesAsync(TestUser.Sam, [("Mine", Visibility.Private)], visibility: Visibility.Private);
        await PlaybookRowSeed.VisibilityAsync(Factory, id, Visibility.Public);

        using var response = await Put(TestUser.Sam, id, "private");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Visibility_WhenPublic_ShouldBeVisibleToAlexThroughTheRoutes()
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, ShortName(), name: "Switch me");
        using var hidden = await ClientFor(TestUser.Alex).GetAsync($"/api/playbooks/{id}");
        hidden.StatusCode.ShouldBe(HttpStatusCode.NotFound);

        using var response = await Put(TestUser.Sam, id, "public");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await Get(TestUser.Alex, id)).GetProperty("canEdit").GetBoolean().ShouldBeFalse();
        var list = await ClientFor(TestUser.Alex).GetFromJsonAsync<JsonElement>("/api/playbooks");
        list.GetProperty("public").EnumerateArray().Select(p => p.GetProperty("id").GetString()).ShouldContain(id);
    }

    [Test]
    public async Task Notice_WhenSeveralRows_ShouldListThemInNameOrderForTheirOwnerOnly()
    {
        var sam = TestUser.NewApproved();
        var named = await PlaybookRowSeed.PlaybookAsync(Factory, sam, ShortName(), name: "Zed workshop");
        var link = await PlaybookRowSeed.PlaybookAsync(Factory, sam, ShortName(), name: "Alpha review", visibility: Visibility.Public);
        await PlaybookRowSeed.VisibilityChangeAsync(Factory, named, "Named", 2);
        await PlaybookRowSeed.VisibilityChangeAsync(Factory, link, "Link", 0);

        var notice = (await List(sam)).GetProperty("notice");

        notice.GetProperty("lines").EnumerateArray().Select(l => l.GetString()).ShouldBe([
            "Sharing for playbooks is now Private or Public.",
            "Alpha review was shared by link, so it's Public now.",
            "Zed workshop was shared with 2 named people, so it's Private now. Make it Public if they still need it.",
        ]);
        (await List(TestUser.Alex)).GetProperty("notice").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public async Task Notice_WhenDismissed_ShouldBeNull()
    {
        var sam = TestUser.NewApproved();
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, sam, ShortName(), name: "Once");
        await PlaybookRowSeed.VisibilityChangeAsync(Factory, id, "Link", 0);
        using var byAlex = await ClientFor(TestUser.Alex).PostAsync("/api/playbooks/notice/dismiss", content: null);
        byAlex.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await List(sam)).GetProperty("notice").ValueKind.ShouldBe(JsonValueKind.Object);

        using var bySam = await ClientFor(sam).PostAsync("/api/playbooks/notice/dismiss", content: null);

        bySam.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await List(sam)).GetProperty("notice").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public async Task Notice_WhenPlaybookDeleted_ShouldLeaveItOut()
    {
        var sam = TestUser.NewApproved();
        var kept = await PlaybookRowSeed.PlaybookAsync(Factory, sam, ShortName(), name: "Kept");
        var gone = await PlaybookRowSeed.PlaybookAsync(Factory, sam, ShortName(), name: "Gone");
        await PlaybookRowSeed.VisibilityChangeAsync(Factory, kept, "Link", 0);
        await PlaybookRowSeed.VisibilityChangeAsync(Factory, gone, "Link", 0);
        await PlaybookRowSeed.DeletedAsync(Factory, gone);

        var lines = (await List(sam)).GetProperty("notice").GetProperty("lines").EnumerateArray().Select(l => l.GetString()).ToList();

        lines.ShouldBe(["Sharing for playbooks is now Private or Public.", "Kept was shared by link, so it's Public now."]);
        await PlaybookRowSeed.DeletedAsync(Factory, kept);
        (await List(sam)).GetProperty("notice").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    private async Task<string> PlaybookWithPagesAsync(TestUser owner, (string Name, Visibility Visibility)[] pages, Visibility visibility = Visibility.Private)
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, owner, ShortName(), visibility: visibility);
        var parts = new List<PlaybookSeedPart> { PlaybookSeedPart.Prompt() };
        foreach (var (name, pageVisibility) in pages)
        {
            var page = await PageRowSeed.PageAsync(Factory, owner, ShortName(), name: name, visibility: pageVisibility);
            parts.Add(PlaybookSeedPart.Page(page, name));
        }
        await PlaybookRowSeed.PartsAsync(Factory, id, [.. parts]);
        return id;
    }

    private async Task<List<Visibility>> PageVisibilitiesAsync(string playbookId)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await (from part in db.PlaybookParts join page in db.Pages on part.PageId equals page.Id
                      where part.PlaybookId == playbookId orderby part.Position select page.Visibility).ToListAsync();
    }

    private Task<HttpResponseMessage> Put(TestUser person, string id, string visibility, bool makePagesPublic = false)
        => makePagesPublic
            ? ClientFor(person).PutAsJsonAsync($"/api/playbooks/{id}/sharing", new { level = visibility, people = Array.Empty<object>(), makePagesPublic })
            : ClientFor(person).PutAsJsonAsync($"/api/playbooks/{id}/sharing", new { level = visibility, people = Array.Empty<object>() });

    private Task<JsonElement> Get(TestUser person, string id) => ClientFor(person).GetFromJsonAsync<JsonElement>($"/api/playbooks/{id}");

    private Task<JsonElement> List(TestUser person) => ClientFor(person).GetFromJsonAsync<JsonElement>("/api/playbooks");

    private static string ShortName() => "t" + Guid.NewGuid().ToString("N")[..13];
}

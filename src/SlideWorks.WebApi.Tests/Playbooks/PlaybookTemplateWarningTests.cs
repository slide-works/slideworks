using System.Net.Http.Json;
using System.Text.Json;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Playbooks;

// Sam owns each playbook; Alex and Mira are its named viewers. The warning names the viewers who can't use its template.
[TestFixture]
public class PlaybookTemplateWarningTests : ApiTestFixture
{
    [Test]
    public async Task Warning_WhenTemplatePrivateToOwner_ShouldNameEveryViewer()
    {
        var template = await TemplateAsync(DeckSharing.Private);
        var id = await NamedPlaybookAsync(template, TestUser.Alex, TestUser.Mira);

        var view = await SharingAsync(id);
        var warning = view.GetProperty("templateWarning");

        JsonShape.AssertMatches(view, PlaybookScreenShapes.SHARING_FILE, PlaybookScreenShapes.Sharing);
        warning.GetProperty("templateId").GetString().ShouldBe(template);
        warning.GetProperty("templateName").GetString().ShouldNotBeNullOrEmpty();
        warning.GetProperty("people").EnumerateArray().Select(p => p.GetString()).ShouldBe([TestUser.Alex.Email, TestUser.Mira.Email]);
        warning.GetProperty("canShareTemplate").GetBoolean().ShouldBeTrue();
    }

    [Test]
    public async Task Warning_WhenTemplateLinkWithoutViewerRows_ShouldNameEveryViewer()
    {
        var template = await TemplateAsync(DeckSharing.Link);
        var id = await NamedPlaybookAsync(template, TestUser.Alex);

        var warning = (await SharingAsync(id)).GetProperty("templateWarning");

        warning.GetProperty("people").EnumerateArray().Select(p => p.GetString()).ShouldBe([TestUser.Alex.Email]);
    }

    [Test]
    public async Task Warning_WhenTemplateListsEveryViewer_ShouldBeNull()
    {
        var template = await TemplateAsync(DeckSharing.Named);
        await TemplateRowSeed.ViewerAsync(Factory, template, TestUser.Alex.Email);
        await TemplateRowSeed.ViewerAsync(Factory, template, TestUser.Mira.Email);
        var id = await NamedPlaybookAsync(template, TestUser.Alex, TestUser.Mira);

        (await SharingAsync(id)).GetProperty("templateWarning").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public async Task Warning_WhenBuiltInTemplate_ShouldBeNull()
    {
        var id = await NamedPlaybookAsync("workshop", TestUser.Alex);

        (await SharingAsync(id)).GetProperty("templateWarning").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public async Task Warning_WhenPlaybookIsPrivate_ShouldBeNull()
    {
        var template = await TemplateAsync(DeckSharing.Private);
        var id = await NamedPlaybookAsync(template, TestUser.Alex);
        (await Client.PutAsJsonAsync($"/api/playbooks/{id}/sharing", new { level = "private" })).Dispose();

        (await SharingAsync(id)).GetProperty("templateWarning").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public async Task Warning_WhenCallerDoesNotOwnTemplate_ShouldNotOfferShare()
    {
        var template = await TemplateAsync(DeckSharing.Private, TestUser.Alex);
        var id = await NamedPlaybookAsync(template, TestUser.Mira);

        var warning = (await SharingAsync(id)).GetProperty("templateWarning");

        warning.GetProperty("people").EnumerateArray().Select(p => p.GetString()).ShouldBe([TestUser.Mira.Email]);
        warning.GetProperty("canShareTemplate").GetBoolean().ShouldBeFalse();
    }

    [Test]
    public async Task Warning_WhenViewerOwnsPrivateTemplate_ShouldBeNull()
    {
        var template = await TemplateAsync(DeckSharing.Private, TestUser.Alex);
        var id = await NamedPlaybookAsync(template, TestUser.Alex);

        (await SharingAsync(id)).GetProperty("templateWarning").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public async Task Warning_WhenLinkViewerCameFromUse_ShouldNameThem()
    {
        var template = await TemplateAsync(DeckSharing.Private);
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "l" + Guid.NewGuid().ToString("N")[..13], template: template, access: DeckSharing.Link);
        using var mira = ClientFor(TestUser.Mira);
        (await mira.PostAsync($"/api/playbooks/{id}/use", null)).Dispose();

        var warning = (await SharingAsync(id)).GetProperty("templateWarning");

        warning.GetProperty("people").EnumerateArray().Select(p => p.GetString()).ShouldBe([TestUser.Mira.Email]);
    }

    [Test]
    public async Task Set_WhenTemplateIsPrivate_ShouldNotChangeTemplateSharing()
    {
        var template = await TemplateAsync(DeckSharing.Private);
        await NamedPlaybookAsync(template, TestUser.Alex);

        var sharing = await Client.GetFromJsonAsync<JsonElement>($"/api/templates/{template}/sharing");

        sharing.GetProperty("level").GetString().ShouldBe("private");
        sharing.GetProperty("viewers").GetArrayLength().ShouldBe(0);
    }

    private Task<string> TemplateAsync(DeckSharing access, TestUser? owner = null)
        => TemplateRowSeed.PublishedAsync(Factory, owner ?? TestUser.Sam, File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), "..", "template-manifest.sample.json")), access: access);

    private async Task<string> NamedPlaybookAsync(string template, params TestUser[] viewers)
    {
        var id = await PlaybookRowSeed.PlaybookAsync(Factory, TestUser.Sam, "w" + Guid.NewGuid().ToString("N")[..13], template: template);
        using var put = await Client.PutAsJsonAsync($"/api/playbooks/{id}/sharing", new { level = "named", viewers = viewers.Select(v => v.Email) });
        put.EnsureSuccessStatusCode();
        return id;
    }

    private Task<JsonElement> SharingAsync(string id) => Client.GetFromJsonAsync<JsonElement>($"/api/playbooks/{id}/sharing");
}

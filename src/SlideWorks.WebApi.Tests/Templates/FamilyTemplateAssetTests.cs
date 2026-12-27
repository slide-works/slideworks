using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Templates;

// A template's files open to whoever can open a deck on it, the deck's parent counted (SW-1922 C2). Sam owns the template
// and the deck on it; the deck is private and is put inside by row (FamilySeed).
[TestFixture]
[CancelAfter(60000)]
public class FamilyTemplateAssetTests : ApiTestFixture
{
    private const string MANIFEST = """{"name":"Northwind"}""";

    protected override Dictionary<string, string?> ExtraConfig => new(DirectoryOn.Config());

    [TestCase("email")]
    [TestCase("team")]
    public async Task TemplateFile_WhenIOpenADeckThroughItsParent_ShouldBeServed(string by)
    {
        var ana = TestUser.NewApproved();
        var (template, file, deck) = await DeckOnATemplateAsync();
        var parent = await SharingApi.CreateDeckAsync(Client, "The series");
        if (by == "email")
        {
            await SharingApi.PutOkAsync(Client, parent, "named", ana.Email);
        }
        else
        {
            await SharingApi.PutOkAsync(Client, parent, "named");
            await TeamSeed.DeckGrantAsync(Factory, parent, await TeamSeed.GroupAsync(Factory, "Payments", ana.Email));
        }
        var before = await FileStatusAsync(ana, template, file);

        await FamilySeed.PutInsideAsync(Factory, deck, parent);
        var mine = await FileStatusAsync(ana, template, file);
        var strangers = await FileStatusAsync(TestUser.NewApproved(), template, file);
        var anonymous = await FileStatusAsync(TestUser.Anonymous, template, file);

        before.ShouldBe(HttpStatusCode.NotFound);
        mine.ShouldBe(HttpStatusCode.OK);
        strangers.ShouldBe(HttpStatusCode.NotFound);
        anonymous.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task TemplateFile_WhenTheParentIsSharedByLink_ShouldBeServedToAnyone()
    {
        var (template, file, deck) = await DeckOnATemplateAsync();
        var parent = await SharingApi.CreateDeckAsync(Client, "The series");
        await SharingApi.PutOkAsync(Client, parent, "link");
        var before = await FileStatusAsync(TestUser.Anonymous, template, file);

        await FamilySeed.PutInsideAsync(Factory, deck, parent);

        before.ShouldBe(HttpStatusCode.NotFound);
        (await FileStatusAsync(TestUser.Anonymous, template, file)).ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task TemplateFile_WhenADeckIsInsideMyParent_ShouldBeServed()
    {
        var ana = TestUser.NewApproved();
        var (template, file, deck) = await DeckOnATemplateAsync();
        using var client = ClientFor(ana);
        var parent = await SharingApi.CreateDeckAsync(client, "Ana's series");
        var before = await FileStatusAsync(ana, template, file);

        await FamilySeed.PutInsideAsync(Factory, deck, parent);

        before.ShouldBe(HttpStatusCode.NotFound);
        (await FileStatusAsync(ana, template, file)).ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task TemplateFile_WhenOnlyTheDeckInsideIsShared_ShouldRefuseTheParentsTemplate()
    {
        var ana = TestUser.NewApproved();
        var (template, file, deck) = await DeckOnATemplateAsync();
        var (parentTemplate, parentFile, parent) = await DeckOnATemplateAsync();
        await SharingApi.PutOkAsync(Client, deck, "named", ana.Email);

        await FamilySeed.PutInsideAsync(Factory, deck, parent);

        (await FileStatusAsync(ana, template, file)).ShouldBe(HttpStatusCode.OK);
        (await FileStatusAsync(ana, parentTemplate, parentFile)).ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task TemplateFile_WhenTheParentIsInTrash_ShouldBeRefused()
    {
        var ana = TestUser.NewApproved();
        var (template, file, deck) = await DeckOnATemplateAsync();
        var parent = await SharingApi.CreateDeckAsync(Client, "The series");
        await SharingApi.PutOkAsync(Client, parent, "named", ana.Email);
        await FamilySeed.PutInsideAsync(Factory, deck, parent);
        var before = await FileStatusAsync(ana, template, file);

        // The parent alone, its deck left pointing at it, which no route does.
        await using var scope = Factory.Services.CreateAsyncScope();
        var moved = await scope.ServiceProvider.GetRequiredService<AppDbContext>().Decks
            .Where(d => d.Id == parent)
            .ExecuteUpdateAsync(set => set.SetProperty(d => d.DeletedAt, DateTimeOffset.UnixEpoch));
        moved.ShouldBe(1);

        before.ShouldBe(HttpStatusCode.OK);
        (await FileStatusAsync(ana, template, file)).ShouldBe(HttpStatusCode.NotFound);
    }

    // A new template of Sam's with one logo, and a new private deck of Sam's on it.
    private async Task<(string Template, string File, string Deck)> DeckOnATemplateAsync()
    {
        var template = await TemplateRowSeed.DraftAsync(Factory, TestUser.Sam, MANIFEST);
        var file = await LogoAsync(template);
        var deck = await SharingApi.CreateDeckAsync(Client);
        // No route can put a deck on an uploaded template yet, so the deck's row is pointed at it here.
        await using var scope = Factory.Services.CreateAsyncScope();
        var moved = await scope.ServiceProvider.GetRequiredService<AppDbContext>().Decks
            .Where(d => d.Id == deck)
            .ExecuteUpdateAsync(set => set.SetProperty(d => d.Template, template));
        moved.ShouldBe(1);
        return (template, file, deck);
    }

    private async Task<string> LogoAsync(string template)
    {
        using var start = await Client.PostAsJsonAsync($"/api/templates/{template}/assets", new { kind = "logo", fileName = "mark.svg", rightsConfirmed = false });
        start.StatusCode.ShouldBe(HttpStatusCode.Created, await start.Content.ReadAsStringAsync());
        var url = (await start.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("uploadUrl").GetString();
        using var http = Factory.CreateClient();
        using var content = new StringContent("""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8"/></svg>""");
        using var put = await http.PutAsync(url, content);
        put.StatusCode.ShouldBe(HttpStatusCode.OK, await put.Content.ReadAsStringAsync());
        return (await put.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("assetId").GetString()!;
    }

    private async Task<HttpStatusCode> FileStatusAsync(TestUser user, string template, string file)
    {
        using var client = ClientFor(user);
        using var response = await client.GetAsync($"/api/templates/{template}/assets/{file}");
        return response.StatusCode;
    }
}

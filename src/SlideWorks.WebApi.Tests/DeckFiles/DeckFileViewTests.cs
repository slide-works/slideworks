using System.Text;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.ApiOnly;

namespace SlideWorks.WebApi.Tests.DeckFiles;

// What an editor reads of a deck's files (SW-569 C2), and the download itself.
[TestFixture]
public class DeckFileViewTests : DeckFileFixture
{
    private readonly SqlCommandCounter _commands = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices!(services);
        _commands.AddTo(services);
    };

    [Test]
    public async Task View_WhenASlideMoves_ShouldFollowIt()
    {
        var deck = await DeckWithSlideAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        await DeckSeed.AddQuoteAsync(agent, deck, "Ship it");
        await DeckFileSeed.AddAsync(Factory, deck, "first.txt", slides: [1]);
        await DeckFileSeed.AddAsync(Factory, deck, "none.txt");
        await DeckFileSeed.AddAsync(Factory, deck, "also-first.txt", slides: [1]);

        await SlideCalls.OkAsync(agent, "move_slide", new { deck, slide = 1, to = 2 });

        var moved = await Client.FilesAsync(deck);
        moved.Select(f => f.Text("name")).ShouldBe(["also-first.txt", "first.txt", "none.txt"]);
        moved[1].Numbers().ShouldBe([2]);

        await SlideCalls.OkAsync(agent, "delete_slide", new { deck, slide = 2 });

        var kept = await Client.FilesAsync(deck);
        kept.Count.ShouldBe(3);
        kept.SelectMany(f => f.Numbers()).ShouldBeEmpty();
    }

    [Test]
    public async Task View_WhenTheDeckHasMoreFiles_ShouldReadItInTheSameNumberOfQueries()
    {
        var deck = await DeckWithSlideAsync();
        await DeckFileSeed.AddAsync(Factory, deck, "one.txt", slides: [1]);
        var one = await CommandsToReadAsync(deck);
        for (var number = 2; number <= 5; number++)
        {
            await DeckFileSeed.AddAsync(Factory, deck, $"{number}.txt", slides: [1]);
        }

        var five = await CommandsToReadAsync(deck);

        one.ShouldBeGreaterThan(0);
        five.ShouldBe(one);
    }

    [Test]
    public async Task Detail_WhenRead_ShouldListVersionsNewestFirstAndSayWhoAddedThem()
    {
        var deck = await DeckWithSlideAsync();
        var file = await DeckFileSeed.AddAsync(Factory, deck, "a.txt", versions: ["1"u8.ToArray(), "22"u8.ToArray()]);

        var detail = await Client.GetAsync(DeckFileRoutes.Url(deck, $"/{file.Id}")).OkAsync();

        detail.GetProperty("file").Text("id").ShouldBe(file.Id);
        var versions = detail.GetProperty("versions").EnumerateArray().ToList();
        versions.Select(v => v.GetProperty("number").GetInt32()).ShouldBe([2, 1]);
        versions[0].Text("size").ShouldBe("2 B");
        versions[0].Text("actor").ShouldBe(SignedInAs.Name);
        versions[0].Text("actorKind").ShouldBe("person");
        versions[0].GetProperty("isMe").GetBoolean().ShouldBeTrue();
    }

    [Test]
    public async Task Detail_WhenAnotherEditorAddedAVersion_ShouldNotSayItIsMine()
    {
        var deck = await DeckWithSlideAsync();
        var file = await DeckFileSeed.AddAsync(Factory, deck, "a.txt");
        using var shared = await SharingApi.PutAsync(Client, deck, new { level = "named", people = new[] { new { email = TestUser.Alex.Email, access = "write" } } });
        shared.StatusCode.ShouldBe(System.Net.HttpStatusCode.OK);
        using var alex = ClientFor(TestUser.Alex);
        await alex.PostAsync(DeckFileRoutes.Url(deck, $"/{file.Id}/versions"), new StringContent("newer")).OkAsync();

        var detail = await Client.GetAsync(DeckFileRoutes.Url(deck, $"/{file.Id}")).OkAsync();

        var newest = detail.GetProperty("versions")[0];
        newest.Text("actor").ShouldBe(TestUser.Alex.Name);
        newest.GetProperty("isMe").GetBoolean().ShouldBeFalse();
    }

    [Test]
    public async Task View_WhenFilesGoWithSlides_ShouldOrderByFirstSlideThenNameWithNoSlideLast()
    {
        var deck = await DeckWithSlideAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        await DeckSeed.AddQuoteAsync(agent, deck, "Ship it");
        await DeckSeed.AddQuoteAsync(agent, deck, "Slice it");
        // By name alone these would be 0.txt, a.txt, z.txt.
        await DeckFileSeed.AddAsync(Factory, deck, "0.txt");
        await DeckFileSeed.AddAsync(Factory, deck, "a.txt", slides: [3]);
        await DeckFileSeed.AddAsync(Factory, deck, "z.txt", slides: [1]);

        var files = await Client.FilesAsync(deck);

        files.Select(f => f.Text("name")).ShouldBe(["z.txt", "a.txt", "0.txt"]);
    }

    [Test]
    public async Task Content_WhenDownloaded_ShouldBeAnAttachment()
    {
        var deck = await DeckWithSlideAsync();
        var file = await DeckFileSeed.AddAsync(Factory, deck, "page.html", versions: [Encoding.UTF8.GetBytes("<script>alert(1)</script>")]);

        using var response = await Client.GetAsync(DeckFileRoutes.Url(deck, $"/{file.Id}/versions/1/content"));

        response.Content.Headers.ContentDisposition!.DispositionType.ShouldBe("attachment");
        response.Content.Headers.ContentType!.MediaType.ShouldBe("application/octet-stream");
        response.Headers.GetValues("X-Content-Type-Options").ShouldBe(["nosniff"]);
        response.Headers.GetValues("Content-Security-Policy").ShouldBe(["default-src 'none'; sandbox"]);
        (await response.Content.ReadAsStringAsync()).ShouldBe("<script>alert(1)</script>");
    }

    [Test]
    public async Task Content_WhenTheNameHasQuotesThaiAndAnEmoji_ShouldDownloadWithThatName()
    {
        var deck = await DeckWithSlideAsync();
        const string name = "the \"final\" แผนงาน 🚀.pdf";
        var file = await Client.AddAsync(deck, name).OkAsync(System.Net.HttpStatusCode.Created);

        using var response = await Client.GetAsync(DeckFileRoutes.Url(deck, $"/{file.Text("id")}/versions/1/content"));

        response.Content.Headers.ContentDisposition!.FileNameStar.ShouldBe(name);
    }

    private async Task<int> CommandsToReadAsync(string deck)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var views = scope.ServiceProvider.GetRequiredService<Features.DeckFiles.IDeckFileViews>();
        _commands.Reset();
        (await views.ForDeckAsync(deck)).Items.ShouldNotBeEmpty();
        return _commands.Count;
    }
}

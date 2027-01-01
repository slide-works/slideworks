using System.Net;
using System.Net.Http.Headers;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.DeckFiles;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.DeckFiles;

// POST /api/decks/{id}/files and /{file}/versions (SW-569 C3): what is kept, and what is refused before and at the write.
[TestFixture]
public class DeckFileAddTests : DeckFileFixture
{
    private const string TOO_LARGE = "That file is over 50 MB. Link to it from a slide instead.";
    private const string FULL = "This deck has 20 files, which is the most it can hold. Remove one first.";

    [Test]
    public async Task Add_WhenAFileIsSent_ShouldKeepItAndLogOneEntry()
    {
        var deck = await DeckWithSlideAsync();
        var slide = (await Client.SlideIdsAsync(deck))[0];
        using var events = Subscribe(deck);

        var file = await Client.AddAsync(deck, "worksheet.pdf", $"&slide={slide}").OkAsync(HttpStatusCode.Created);

        file.Text("name").ShouldBe("worksheet.pdf");
        file.Text("kind").ShouldBe("PDF");
        file.Text("size").ShouldBe("5 B");
        file.GetProperty("version").GetInt32().ShouldBe(1);
        file.Numbers().ShouldBe([1]);
        file.GetProperty("audience").GetBoolean().ShouldBeFalse();
        (await Client.SummariesAsync(deck))[0].ShouldBe("added worksheet.pdf");
        (await events.BeforeMarkerAsync()).ShouldHaveSingleItem().ShouldBeOfType<DeckFilesChanged>();
    }

    [Test]
    public async Task Add_WhenTheNameIsTaken_ShouldRefuseAndNameTheFile()
    {
        var deck = await DeckWithSlideAsync();
        var first = await Client.AddAsync(deck, "notes.pdf").OkAsync(HttpStatusCode.Created);
        Probe.Forget();

        var refused = await Client.AddAsync(deck, "Notes.PDF").RefusedAsync(HttpStatusCode.Conflict, "file_name_taken", "This deck already has notes.pdf.");

        refused.Text("file").ShouldBe(first.Text("id"));
        Probe.Keys.ShouldBeEmpty();
    }

    [Test]
    public async Task Add_WhenBothAreKept_ShouldAddANumber()
    {
        var deck = await DeckWithSlideAsync();
        await Client.AddAsync(deck, "notes.pdf").OkAsync(HttpStatusCode.Created);

        var second = await Client.AddAsync(deck, "notes.pdf", "&keepBoth=true").OkAsync(HttpStatusCode.Created);

        second.Text("name").ShouldBe("notes (2).pdf");
    }

    [TestCase("a/b.txt")]
    [TestCase("..")]
    public async Task Add_WhenTheNameCannotBeUsed_ShouldRefuseBeforeReadingTheBody(string name)
    {
        var deck = await DeckWithSlideAsync();
        Probe.Forget();

        await Client.AddAsync(deck, name).RefusedAsync(HttpStatusCode.BadRequest, "file_name_invalid", "That file name can't be used.");

        Probe.Keys.ShouldBeEmpty();
    }

    [Test]
    public async Task Add_WhenTheSlideIsNotInTheDeck_ShouldRefuseBeforeReadingTheBody()
    {
        var deck = await DeckWithSlideAsync();
        Probe.Forget();

        await Client.AddAsync(deck, "a.txt", $"&slide={Guid.NewGuid()}").RefusedAsync(HttpStatusCode.BadRequest, "slide_unknown", "That slide is no longer in the deck.");

        Probe.Keys.ShouldBeEmpty();
    }

    [Test]
    public async Task Add_WhenTheDeckIsFull_ShouldRefuseBeforeReadingTheBody()
    {
        var deck = await DeckWithSlideAsync();
        for (var number = 1; number < DeckFileLimits.FILES_MAX; number++)
        {
            await DeckFileSeed.AddAsync(Factory, deck, $"file {number}.txt");
        }

        Probe.Forget();
        var last = await Client.AddAsync(deck, "last.txt").OkAsync(HttpStatusCode.Created);
        Probe.Keys.Count.ShouldBe(1);
        Probe.Forget();

        await Client.AddAsync(deck, "one more.txt").RefusedAsync(HttpStatusCode.Conflict, "files_full", FULL);

        Probe.Keys.ShouldBeEmpty();
        // A file can still be replaced at the limit.
        await Client.PostAsync(DeckFileRoutes.Url(deck, $"/{last.Text("id")}/versions"), new StringContent("again")).OkAsync();
    }

    [Test]
    public async Task Add_WhenTheFileIsEmpty_ShouldRefuse()
    {
        var deck = await DeckWithSlideAsync();

        await Client.AddAsync(deck, "a.txt", body: "").RefusedAsync(HttpStatusCode.BadRequest, "file_empty", "That file is empty.");

        (await RowCountAsync(deck)).ShouldBe(0);
    }

    [Test]
    public async Task Add_WhenTheDeclaredLengthIsOverTheLimit_ShouldRefuseBeforeReadingTheBody()
    {
        var deck = await DeckWithSlideAsync();
        Probe.Forget();
        using var content = new StreamContent(new GeneratedStream(DeckFileLimits.BYTES_MAX + 1));
        content.Headers.ContentLength = DeckFileLimits.BYTES_MAX + 1;

        await Client.PostAsync(DeckFileRoutes.Url(deck, "?name=big.bin"), content).RefusedAsync(HttpStatusCode.RequestEntityTooLarge, "file_too_large", TOO_LARGE);

        Probe.Keys.ShouldBeEmpty();
    }

    [Test]
    public async Task Add_WhenABodyWithNoLengthIsOverTheLimit_ShouldSayTheSame()
    {
        var deck = await DeckWithSlideAsync();
        Probe.Forget();
        using var content = new StreamContent(new GeneratedStream(DeckFileLimits.BYTES_MAX + 1));

        await Client.PostAsync(DeckFileRoutes.Url(deck, "?name=big.bin"), content).RefusedAsync(HttpStatusCode.RequestEntityTooLarge, "file_too_large", TOO_LARGE);

        // The body was read, so the count refused it, and nothing was left behind.
        var key = Probe.Keys.ShouldHaveSingleItem();
        (await Factory.Services.GetRequiredService<Features.Blobs.IBlobStore>().ExistsAsync(key, CancellationToken.None)).ShouldBeFalse();
    }

    [Test]
    public async Task Add_WhenEditAccessIsLostDuringTheUpload_ShouldRefuseAtTheWriteAndKeepNoBlob()
    {
        var deck = await DeckWithSlideAsync();
        using var shared = await SharingApi.PutAsync(Client, deck, new { level = "named", people = new[] { new { email = TestUser.Alex.Email, access = "write" } } });
        shared.StatusCode.ShouldBe(HttpStatusCode.OK);
        using var alex = ClientFor(TestUser.Alex);
        Probe.Forget();
        Probe.AfterPut = () =>
        {
            using var scope = Factory.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var viewer = db.DeckViewers.Single(v => v.DeckId == deck);
            viewer.Access = DeckViewerAccess.Read;
            db.SaveChanges();
        };

        await alex.AddAsync(deck, "a.txt").RefusedAsync(HttpStatusCode.Forbidden, "not_editor", "You can view this deck, but not change its files.");

        var key = Probe.Keys.ShouldHaveSingleItem();
        (await Factory.Services.GetRequiredService<Features.Blobs.IBlobStore>().ExistsAsync(key, CancellationToken.None)).ShouldBeFalse();
        (await RowCountAsync(deck)).ShouldBe(0);
    }

    [Test]
    public async Task Replace_WhenTheBodyIsDeclaredOverTheLimit_ShouldRefuseBeforeReadingIt()
    {
        var deck = await DeckWithSlideAsync();
        var file = await DeckFileSeed.AddAsync(Factory, deck);
        Probe.Forget();
        using var content = new StreamContent(new GeneratedStream(DeckFileLimits.BYTES_MAX + 1));
        content.Headers.ContentLength = DeckFileLimits.BYTES_MAX + 1;

        await Client.PostAsync(DeckFileRoutes.Url(deck, $"/{file.Id}/versions"), content).RefusedAsync(HttpStatusCode.RequestEntityTooLarge, "file_too_large", TOO_LARGE);

        Probe.Keys.ShouldBeEmpty();
    }

    [Test]
    public async Task Replace_WhenTheFileExists_ShouldUseTheNewVersionAndKeepTheRest()
    {
        var deck = await DeckWithSlideAsync();
        var file = await DeckFileSeed.AddAsync(Factory, deck, "a.txt", slides: [1], note: "Bring a pen.");

        var replaced = await Client.PostAsync(DeckFileRoutes.Url(deck, $"/{file.Id}/versions"), new StringContent("newer bytes")).OkAsync();

        replaced.GetProperty("version").GetInt32().ShouldBe(2);
        replaced.Text("name").ShouldBe("a.txt");
        replaced.Text("note").ShouldBe("Bring a pen.");
        replaced.Numbers().ShouldBe([1]);
        (await Client.GetStringAsync(DeckFileRoutes.Url(deck, $"/{file.Id}/versions/2/content"))).ShouldBe("newer bytes");
        (await Client.SummariesAsync(deck))[0].ShouldBe("replaced a.txt");
    }

    private Support.Timing.DeckEventsUntilMarker Subscribe(string deck)
        => Support.Timing.DeckEventsUntilMarker.Subscribe(Factory.Services.GetRequiredService<IDeckEvents>(), deck);
}

using System.Net;
using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.DeckFiles;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.DeckFiles;

// Rename, note, slide links, versions, remove and undo (SW-569 C3).
[TestFixture]
public class DeckFileChangeTests : DeckFileFixture
{
    private const string FILE_GONE = "That file is no longer in this deck.";

    [Test]
    public async Task Change_WhenOnlyTheNoteIsSent_ShouldKeepTheRest()
    {
        var deck = await DeckWithSlideAsync();
        var file = await DeckFileSeed.AddAsync(Factory, deck, "a.txt", slides: [1], note: "Old");

        var changed = await PutAsync(deck, file.Id, new { note = "New" }).OkAsync();

        changed.Text("note").ShouldBe("New");
        changed.Text("name").ShouldBe("a.txt");
        changed.Numbers().ShouldBe([1]);
        (await Client.SummariesAsync(deck))[0].ShouldBe("changed the note on a.txt");
    }

    [Test]
    public async Task Change_WhenTheNoteIsEmpty_ShouldClearIt()
    {
        var deck = await DeckWithSlideAsync();
        var file = await DeckFileSeed.AddAsync(Factory, deck, note: "Old");

        var changed = await PutAsync(deck, file.Id, new { note = "" }).OkAsync();

        changed.GetProperty("note").ValueKind.ShouldBe(System.Text.Json.JsonValueKind.Null);
    }

    [Test]
    public async Task Change_WhenNameAndNoteAreSent_ShouldLogOneEntryAndSendOneEvent()
    {
        var deck = await DeckWithSlideAsync();
        var file = await DeckFileSeed.AddAsync(Factory, deck, "a.txt");
        var before = (await Client.SummariesAsync(deck)).Count;
        using var events = Subscribe(deck);

        var changed = await PutAsync(deck, file.Id, new { name = "b.txt", note = "New" }).OkAsync();

        changed.Text("name").ShouldBe("b.txt");
        changed.Text("note").ShouldBe("New");
        var after = await Client.SummariesAsync(deck);
        after.Count.ShouldBe(before + 1);
        after[0].ShouldBe("renamed a.txt to b.txt");
        (await events.BeforeMarkerAsync()).ShouldHaveSingleItem().ShouldBeOfType<DeckFilesChanged>();
    }

    [Test]
    public async Task Change_WhenNothingDiffers_ShouldWriteNothing()
    {
        var deck = await DeckWithSlideAsync();
        var file = await DeckFileSeed.AddAsync(Factory, deck, "a.txt", slides: [1], note: "Same");
        var slide = (await Client.SlideIdsAsync(deck))[0];
        var before = await Client.SummariesAsync(deck);
        using var events = Subscribe(deck);

        await PutAsync(deck, file.Id, new { name = "a.txt", note = "Same" }).OkAsync();
        await Client.PutAsync(DeckFileRoutes.Url(deck, $"/{file.Id}/slides/{slide}"), null).OkAsync();
        await Client.PostAsync(DeckFileRoutes.Url(deck, $"/{file.Id}/versions/1/use"), null).OkAsync();
        await Client.PostAsync(DeckFileRoutes.Url(deck, $"/{file.Id}/restore"), null).OkAsync();

        (await Client.SummariesAsync(deck)).ShouldBe(before);
        (await events.BeforeMarkerAsync()).ShouldBeEmpty();
    }

    [Test]
    public async Task Change_WhenTheNameIsTakenInvalidOrTheNoteTooLong_ShouldRefuse()
    {
        var deck = await DeckWithSlideAsync();
        var other = await DeckFileSeed.AddAsync(Factory, deck, "b.txt");
        var file = await DeckFileSeed.AddAsync(Factory, deck, "a.txt");

        var taken = await PutAsync(deck, file.Id, new { name = "B.txt" }).RefusedAsync(HttpStatusCode.Conflict, "file_name_taken", "This deck already has b.txt.");
        await PutAsync(deck, file.Id, new { name = "a\\b" }).RefusedAsync(HttpStatusCode.BadRequest, "file_name_invalid", "That file name can't be used.");
        await PutAsync(deck, file.Id, new { note = new string('x', 301) }).RefusedAsync(HttpStatusCode.BadRequest, "note_too_long", "A note can be 300 characters long.");

        taken.Text("file").ShouldBe(other.Id);
        // Only the case of its own name changes.
        (await PutAsync(deck, file.Id, new { name = "A.txt" }).OkAsync()).Text("name").ShouldBe("A.txt");
    }

    [Test]
    public async Task Link_WhenASlideIsAddedAndTakenOff_ShouldLogEach()
    {
        var deck = await DeckWithSlideAsync();
        var file = await DeckFileSeed.AddAsync(Factory, deck, "a.txt");
        var url = DeckFileRoutes.Url(deck, $"/{file.Id}/slides/{(await Client.SlideIdsAsync(deck))[0]}");

        (await Client.PutAsync(url, null).OkAsync()).Numbers().ShouldBe([1]);
        (await Client.DeleteAsync(url).OkAsync()).Numbers().ShouldBeEmpty();

        (await Client.SummariesAsync(deck)).Count(summary => summary == "changed the slides of a.txt").ShouldBe(2);
        await Client.PutAsync(DeckFileRoutes.Url(deck, $"/{file.Id}/slides/{Guid.NewGuid()}"), null)
            .RefusedAsync(HttpStatusCode.BadRequest, "slide_unknown", "That slide is no longer in the deck.");
    }

    [Test]
    public async Task Slides_WhenTwoEditorsLinkAtOnce_ShouldKeepBoth()
    {
        var deck = await DeckWithSlideAsync();
        await AddSlideAsync(deck);
        using var shared = await SharingApi.PutAsync(Client, deck, new { level = "named", people = new[] { new { email = TestUser.Alex.Email, access = "write" } } });
        shared.StatusCode.ShouldBe(HttpStatusCode.OK);
        var file = await DeckFileSeed.AddAsync(Factory, deck);
        var slides = await Client.SlideIdsAsync(deck);
        using var alex = ClientFor(TestUser.Alex);

        await Task.WhenAll(
            Client.PutAsync(DeckFileRoutes.Url(deck, $"/{file.Id}/slides/{slides[0]}"), null).OkAsync(),
            alex.PutAsync(DeckFileRoutes.Url(deck, $"/{file.Id}/slides/{slides[1]}"), null).OkAsync());

        (await Client.FilesAsync(deck)).ShouldHaveSingleItem().Numbers().ShouldBe([1, 2]);
    }

    [Test]
    public async Task Use_WhenAnEarlierVersionIsChosen_ShouldServeItsBytes()
    {
        var deck = await DeckWithSlideAsync();
        var file = await DeckFileSeed.AddAsync(Factory, deck, "a.txt", versions: ["one"u8.ToArray(), "second"u8.ToArray(), "third bytes"u8.ToArray()]);

        var used = await Client.PostAsync(DeckFileRoutes.Url(deck, $"/{file.Id}/versions/2/use"), null).OkAsync();

        used.GetProperty("version").GetInt32().ShouldBe(2);
        used.Text("size").ShouldBe("6 B");
        var detail = await Client.GetAsync(DeckFileRoutes.Url(deck, $"/{file.Id}")).OkAsync();
        var inUse = detail.GetProperty("versions").EnumerateArray().Single(v => v.GetProperty("inUse").GetBoolean());
        inUse.GetProperty("number").GetInt32().ShouldBe(2);
        (await Client.GetStringAsync(DeckFileRoutes.Url(deck, $"/{file.Id}/versions/{inUse.GetProperty("number").GetInt32()}/content"))).ShouldBe("second");
        (await Client.SummariesAsync(deck))[0].ShouldBe("went back to version 2 of a.txt");

        var next = await Client.PostAsync(DeckFileRoutes.Url(deck, $"/{file.Id}/versions"), new StringContent("fourth")).OkAsync();

        next.GetProperty("version").GetInt32().ShouldBe(4);
    }

    [Test]
    public async Task Version_WhenOnlyAnotherFileHasTheNumber_ShouldBeNotFound()
    {
        var deck = await DeckWithSlideAsync();
        await DeckFileSeed.AddAsync(Factory, deck, "two.txt", versions: ["1"u8.ToArray(), "2"u8.ToArray()]);
        var file = await DeckFileSeed.AddAsync(Factory, deck, "one.txt");

        var refused = await Client.PostAsync(DeckFileRoutes.Url(deck, $"/{file.Id}/versions/2/use"), null)
            .RefusedAsync(HttpStatusCode.NotFound, "version_not_found", "That version isn't there.");
        await Client.GetAsync(DeckFileRoutes.Url(deck, $"/{file.Id}/versions/2/content"))
            .RefusedAsync(HttpStatusCode.NotFound, "version_not_found", "That version isn't there.");
        refused.TryGetProperty("file", out var _).ShouldBeFalse();
    }

    [Test]
    public async Task Remove_WhenUndone_ShouldBringTheFileBackAsItWas()
    {
        var deck = await DeckWithSlideAsync();
        var file = await DeckFileSeed.AddAsync(Factory, deck, "a.txt", slides: [1], note: "Keep");

        using var removed = await Client.DeleteAsync(DeckFileRoutes.Url(deck, $"/{file.Id}"));

        removed.StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await Client.FilesAsync(deck)).ShouldBeEmpty();
        await Client.GetAsync(DeckFileRoutes.Url(deck, $"/{file.Id}")).RefusedAsync(HttpStatusCode.NotFound, "file_not_found", FILE_GONE);
        await Client.GetAsync(DeckFileRoutes.Url(deck, $"/{file.Id}/versions/1/content")).RefusedAsync(HttpStatusCode.NotFound, "file_not_found", FILE_GONE);
        await PutAsync(deck, file.Id, new { note = "x" }).RefusedAsync(HttpStatusCode.NotFound, "file_not_found", FILE_GONE);

        var back = await Client.PostAsync(DeckFileRoutes.Url(deck, $"/{file.Id}/restore"), null).OkAsync();

        back.Text("note").ShouldBe("Keep");
        back.Numbers().ShouldBe([1]);
        (await Client.SummariesAsync(deck)).Take(2).ShouldBe(["put a.txt back", "removed a.txt"]);
    }

    [Test]
    public async Task Restore_WhenTheNameWasTaken_ShouldAddANumber()
    {
        var deck = await DeckWithSlideAsync();
        var gone = await DeckFileSeed.AddAsync(Factory, deck, "a.txt", removed: true);
        await DeckFileSeed.AddAsync(Factory, deck, "A.txt");

        var back = await Client.PostAsync(DeckFileRoutes.Url(deck, $"/{gone.Id}/restore"), null).OkAsync();

        back.Text("name").ShouldBe("a (2).txt");
    }

    [Test]
    public async Task Restore_WhenTheDeckIsFull_ShouldRefuse()
    {
        var deck = await DeckWithSlideAsync();
        var gone = await DeckFileSeed.AddAsync(Factory, deck, "gone.txt", removed: true);
        for (var number = 1; number <= DeckFileLimits.FILES_MAX; number++)
        {
            await DeckFileSeed.AddAsync(Factory, deck, $"file {number}.txt");
        }

        var refused = await Client.PostAsync(DeckFileRoutes.Url(deck, $"/{gone.Id}/restore"), null)
            .RefusedAsync(HttpStatusCode.Conflict, "files_full", "This deck has 20 files, which is the most it can hold. Remove one first.");
        refused.Text("error").ShouldBe("files_full");
    }

    [TestCase("GET", "")]
    [TestCase("PUT", "")]
    [TestCase("PUT", "/slides/6f1d2c3b-0000-4000-8000-000000000003")]
    [TestCase("DELETE", "/slides/6f1d2c3b-0000-4000-8000-000000000003")]
    [TestCase("POST", "/versions")]
    [TestCase("POST", "/versions/1/use")]
    [TestCase("GET", "/versions/1/content")]
    [TestCase("DELETE", "")]
    [TestCase("POST", "/restore")]
    public async Task File_WhenItIsAnotherDecks_ShouldBeNotFound(string method, string path)
    {
        var deck = await DeckWithSlideAsync();
        var elsewhere = await DeckFileSeed.AddAsync(Factory, await DeckWithSlideAsync());
        using var request = new HttpRequestMessage(new HttpMethod(method), DeckFileRoutes.Url(deck, $"/{elsewhere.Id}{path}"));
        if (method == "POST" || (method == "PUT" && path.Length == 0))
        {
            request.Content = JsonContent.Create(new { note = "x" });
        }

        var refused = await Client.SendAsync(request).RefusedAsync(HttpStatusCode.NotFound, "file_not_found", FILE_GONE);
        refused.Text("error").ShouldBe("file_not_found");
    }

    private Task<HttpResponseMessage> PutAsync(string deck, string file, object body)
        => Client.PutAsJsonAsync(DeckFileRoutes.Url(deck, $"/{file}"), body);

    private async Task AddSlideAsync(string deck)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        await DeckSeed.AddQuoteAsync(agent, deck, "Ship it");
    }

    private DeckEventsUntilMarker Subscribe(string deck)
        => DeckEventsUntilMarker.Subscribe(Factory.Services.GetRequiredService<IDeckEvents>(), deck);
}

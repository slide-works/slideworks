using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Features.DeckFiles;
using SlideWorks.WebApi.Features.DeckFiles.Contracts;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Tests.Decks;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.DeckFiles;

// The one-time addresses upload_deck_file and list_deck_files hand out (SW-569 C4).
[TestFixture]
[CancelAfter(60000)]
public class DeckFileTransferTests : DeckFileFixture
{
    private const string GONE = "address_gone";

    private static readonly JsonSerializerOptions JSON = new(JsonSerializerDefaults.Web) { Converters = { new JsonStringEnumConverter() } };

    // A gate lets one call in, so each test has its own.
    private Gate _gate = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        base.ConfigureTestServices!(services);
        services.AddScoped<DeckAccess>();
        services.AddScoped<IDeckAccess>(provider => new GatedEditAccess(provider.GetRequiredService<DeckAccess>(), _gate));
    };

    [SetUp]
    public void NewGate() => _gate = new Gate();

    [TearDown]
    public void ReleaseGate() => _gate.Release();

    [Test]
    public async Task Upload_WhenTheCurlLineRuns_ShouldAddTheFile()
    {
        var deck = await DeckWithSlideAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var started = await DeckFileAgent.StartAsync(agent, new { deck, name = "work sheet.pdf", slides = new[] { 1 }, note = "One for each table." });
        started.GetProperty("curl").GetString().ShouldBe($"curl -T 'work sheet.pdf' \"{started.GetProperty("upload_url").GetString()}\"");
        started.GetProperty("expires").GetString().ShouldBe("in 10 minutes");
        using var response = await DeckFileAgent.PutAsync(Factory, started, "twelve bytes");

        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        var uploaded = await response.Content.ReadFromJsonAsync<JsonElement>();
        var file = started.GetProperty("file").GetString()!;
        uploaded.GetProperty("file").GetString().ShouldBe(file);
        uploaded.GetProperty("name").GetString().ShouldBe("work sheet.pdf");
        uploaded.GetProperty("version").GetInt32().ShouldBe(1);
        uploaded.GetProperty("size").GetString().ShouldBe("12 B");
        var detail = await DetailAsync(deck, file);
        detail.File.Note.ShouldBe("One for each table.");
        detail.File.Slides.Select(s => s.Number).ShouldBe([1]);
        var version = detail.Versions.ShouldHaveSingleItem();
        version.Actor.ShouldBe("Claude");
        version.ActorKind.ShouldBe(ActorKind.Agent);
        version.IsMe.ShouldBeTrue();
        (await EntriesAsync(deck)).ShouldBe([("upload_deck_file", "files: added work sheet.pdf")]);
        (await ReadDbAsync(db => db.DeckFileVersions.Where(v => v.FileId == file).Select(v => v.Via).SingleAsync())).ShouldBe(ActorVia.Mcp);
    }

    [Test]
    public async Task Upload_WhenReplacing_ShouldBecomeTheNextVersion()
    {
        var deck = await DeckWithSlideAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var file = await DeckFileAgent.UploadAsync(Factory, agent, new { deck, name = "notes.txt", note = "Keep me.", slides = new[] { 1 } }, "one");

        var started = await DeckFileAgent.StartAsync(agent, new { deck, name = "notes-v2.txt", replaces = file });
        started.GetProperty("file").GetString().ShouldBe(file);
        using var response = await DeckFileAgent.PutAsync(Factory, started, "second");

        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("version").GetInt32().ShouldBe(2);
        var detail = await DetailAsync(deck, file);
        detail.File.Name.ShouldBe("notes-v2.txt");
        detail.File.Note.ShouldBe("Keep me.");
        detail.File.Slides.Count.ShouldBe(1);
        detail.Versions.Select(v => v.Number).ShouldBe([2, 1]);
        (await EntriesAsync(deck))[^1].ShouldBe(("upload_deck_file", "files: replaced notes-v2.txt"));
        (await RowCountAsync(deck)).ShouldBe(1);
    }

    [Test]
    public async Task Upload_WhenTheAddressIsUsedTwice_ShouldWorkOnce()
    {
        var deck = await DeckWithSlideAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var started = await DeckFileAgent.StartAsync(agent, new { deck, name = "once.txt" });

        using var first = await DeckFileAgent.PutAsync(Factory, started, "one");
        using var second = await DeckFileAgent.PutAsync(Factory, started, "two");

        first.StatusCode.ShouldBe(HttpStatusCode.OK, await first.Content.ReadAsStringAsync());
        await ShouldBeGoneAsync(second);
        Probe.Keys.Count.ShouldBe(1);
    }

    // The first is held at its access check, after it has read the row as unused and before it spends it.
    [Test]
    public async Task Upload_WhenTheAddressIsUsedTwiceAtOnce_ShouldWorkOnce()
    {
        var deck = await DeckWithSlideAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var started = await DeckFileAgent.StartAsync(agent, new { deck, name = "once.txt" });
        _gate.Arm(deck);

        var held = DeckFileAgent.PutAsync(Factory, started, "one");
        await _gate.EnteredAsync();
        using var other = await DeckFileAgent.PutAsync(Factory, started, "two");
        _gate.Release();
        using var late = await held;

        other.StatusCode.ShouldBe(HttpStatusCode.OK, await other.Content.ReadAsStringAsync());
        await ShouldBeGoneAsync(late);
        Probe.Keys.Count.ShouldBe(1);
    }

    [TestCase("share")]
    [TestCase("approval")]
    public async Task Upload_WhenAccessEndsWhileTheBytesArrive_ShouldBe404(string ends)
    {
        var deck = await DeckWithSlideAsync();
        var person = TestUser.NewApproved();
        using var theirs = ClientFor(person);
        using var first = await theirs.GetAsync($"/api/decks/{deck}");
        await SharingApi.PutOkAsync(Client, deck, "named");
        await ShareAsync(deck, person, "write");
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, person);
        var started = await DeckFileAgent.StartAsync(agent, new { deck, name = "late.txt" });
        using var body = new PausedContent();

        var put = DeckFileAgent.PutAsync(Factory, started, body);
        await body.ReachedAsync();
        if (ends == "share")
        {
            await ShareAsync(deck, person, "read");
        }
        else
        {
            (await SetAccessAsync(person, UserAccess.Rejected)).ShouldBe(1);
        }
        body.Release();
        using var response = await put;

        await ShouldBeGoneAsync(response);
        await ShouldHaveWrittenNothingAsync(deck);
    }

    [Test]
    public async Task Upload_WhenAccessEndedBeforeTheAddressIsUsed_ShouldLeaveItUnspent()
    {
        var person = TestUser.NewApproved();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, person);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        var started = await DeckFileAgent.StartAsync(agent, new { deck, name = "early.txt" });
        (await SetAccessAsync(person, UserAccess.Rejected)).ShouldBe(1);

        using var response = await DeckFileAgent.PutAsync(Factory, started, "one");

        await ShouldBeGoneAsync(response);
        Probe.Keys.ShouldBeEmpty();
        (await ReadDbAsync(db => db.DeckFileUploads.Where(u => u.DeckId == deck).Select(u => u.UsedAt).SingleAsync())).ShouldBeNull();
    }

    [Test]
    public async Task Upload_WhenTheAddressExpiresWhileTheBytesArrive_ShouldFinish()
    {
        var deck = await DeckWithSlideAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var started = await DeckFileAgent.StartAsync(agent, new { deck, name = "slow.txt" });
        using var body = new PausedContent();

        var put = DeckFileAgent.PutAsync(Factory, started, body);
        await body.ReachedAsync();
        Clock.Advance(TimeSpan.FromMinutes(11));
        body.Release();
        using var response = await put;

        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
    }

    [TestCase("")]
    [TestCase("not-a-token")]
    [TestCase("expired")]
    public async Task Upload_WhenTheAddressIsNotOneToUse_ShouldBeGone(string token)
    {
        var deck = await DeckWithSlideAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var started = await DeckFileAgent.StartAsync(agent, new { deck, name = "old.txt" });
        var url = started.GetProperty("upload_url").GetString()!;
        using var anonymous = ClientFor(TestUser.Anonymous);
        var path = new Uri(url).PathAndQuery;
        if (token == "expired")
        {
            Clock.Advance(TimeSpan.FromMinutes(11));
        }
        else
        {
            path = "/api/deck-files/uploads/" + (token.Length == 0 ? new string('a', 2000) : token);
        }

        using var response = await anonymous.PutAsync(path, new StringContent("one"));

        await ShouldBeGoneAsync(response);
        Probe.Keys.ShouldBeEmpty();
    }

    [TestCase("before")]
    [TestCase("during")]
    public async Task Upload_WhenTheDeckIsDeleted_ShouldBeGoneAndLeaveNoBlob(string when)
    {
        var deck = await DeckWithSlideAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var started = await DeckFileAgent.StartAsync(agent, new { deck, name = "late.txt" });
        using var body = new PausedContent();
        if (when == "before")
        {
            await SlideCalls.OkAsync(agent, "delete_deck", new { deck, confirmed = true });
        }

        var put = DeckFileAgent.PutAsync(Factory, started, body);
        if (when == "during")
        {
            await body.ReachedAsync();
            await SlideCalls.OkAsync(agent, "delete_deck", new { deck, confirmed = true });
        }
        body.Release();
        using var response = await put;

        await ShouldBeGoneAsync(response);
        (await RowCountAsync(deck)).ShouldBe(0);
        // Deleted before, it is refused before a byte is stored.
        Probe.Keys.Count.ShouldBe(when == "before" ? 0 : 1);
        await ShouldHaveNoStoredBlobAsync();
    }

    // Refused when the tool is called, and again at the write when the name is taken meanwhile. Neither suggests
    // replacing the third file.
    [TestCase("call")]
    [TestCase("write")]
    public async Task Upload_WhenReplacingWithAThirdFilesName_ShouldOnlySayItIsTaken(string when)
    {
        var deck = await DeckWithSlideAsync();
        var old = await DeckFileSeed.AddAsync(Factory, deck, "old.txt");
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var args = new { deck, name = "third.txt", replaces = old.Id };
        string? refused;

        if (when == "call")
        {
            await DeckFileSeed.AddAsync(Factory, deck, "third.txt");
            refused = await SlideCalls.ErrorAsync(agent, "upload_deck_file", args);
        }
        else
        {
            var started = await DeckFileAgent.StartAsync(agent, args);
            await DeckFileSeed.AddAsync(Factory, deck, "third.txt");
            using var response = await DeckFileAgent.PutAsync(Factory, started, "bytes");
            refused = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("message").GetString();
        }

        refused.ShouldBe("This deck already has third.txt.");
    }

    [TestCase("name", "file_name_taken")]
    [TestCase("full", "files_full")]
    [TestCase("removed", "file_not_found")]
    [TestCase("slide", "slide_unknown")]
    public async Task Upload_WhenTheWriteIsRefused_ShouldSayWhyAndLeaveNoBlob(string why, string error)
    {
        var deck = await DeckWithSlideAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var old = why == "removed" ? await DeckFileAgent.UploadAsync(Factory, agent, new { deck, name = "old.txt" }, "one") : null;
        var started = await DeckFileAgent.StartAsync(agent, new { deck, name = "new.txt", replaces = old, slides = new[] { 1 } });
        var other = "";
        if (why == "name")
        {
            other = (await DeckFileSeed.AddAsync(Factory, deck, "new.txt")).Id;
        }
        if (why == "full")
        {
            for (var i = 0; i < DeckFileLimits.FILES_MAX; i++)
            {
                await DeckFileSeed.AddAsync(Factory, deck, $"{i}.txt");
            }
        }
        if (why == "removed")
        {
            await SlideCalls.OkAsync(agent, "remove_deck_file", new { file = old });
        }
        if (why == "slide")
        {
            await SlideCalls.OkAsync(agent, "delete_slide", new { deck, slide = 1 });
        }
        Probe.Forget();

        using var response = await DeckFileAgent.PutAsync(Factory, started, "bytes");

        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        body.GetProperty("error").GetString().ShouldBe(error);
        if (why == "name")
        {
            body.GetProperty("message").GetString().ShouldBe($"This deck already has new.txt. To replace it, call again with replaces: \"{other}\".");
        }
        await ShouldHaveNoBlobAsync();
    }

    [TestCase(true)]
    [TestCase(false)]
    public async Task Upload_WhenTheBodyIsOverTheLimit_ShouldRefuseAndLeaveNoBlob(bool declared)
    {
        var deck = await DeckWithSlideAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var started = await DeckFileAgent.StartAsync(agent, new { deck, name = "big.bin" });
        using var content = new StreamContent(new GeneratedStream(DeckFileLimits.BYTES_MAX + 1));
        if (declared)
        {
            content.Headers.ContentLength = DeckFileLimits.BYTES_MAX + 1;
        }

        using var response = await DeckFileAgent.PutAsync(Factory, started, content);

        response.StatusCode.ShouldBe(HttpStatusCode.RequestEntityTooLarge);
        (await ReadDbAsync(db => db.DeckFileVersions.Join(db.DeckFiles.Where(f => f.DeckId == deck), v => v.FileId, f => f.Id, (v, f) => v).CountAsync())).ShouldBe(0);
        // A declared length is refused before a byte is read.
        Probe.Keys.Count.ShouldBe(declared ? 0 : 1);
        await ShouldHaveNoStoredBlobAsync();
    }

    [Test]
    public async Task Upload_WhenADeclaredLengthWasRefused_ShouldStillTakeAFileAtTheSameAddress()
    {
        var deck = await DeckWithSlideAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var started = await DeckFileAgent.StartAsync(agent, new { deck, name = "big.bin" });
        using var content = new StreamContent(new GeneratedStream(DeckFileLimits.BYTES_MAX + 1));
        content.Headers.ContentLength = DeckFileLimits.BYTES_MAX + 1;
        using var refused = await DeckFileAgent.PutAsync(Factory, started, content);
        refused.StatusCode.ShouldBe(HttpStatusCode.RequestEntityTooLarge);

        using var response = await DeckFileAgent.PutAsync(Factory, started, "smaller");

        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
    }

    [Test]
    public async Task List_WhenAFileIsListed_ShouldGiveAnAddressThatDownloadsIt()
    {
        var deck = await DeckWithSlideAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var file = await DeckFileAgent.UploadAsync(Factory, agent, new { deck, name = "notes.txt", note = "Read me.", slides = new[] { 1 } }, "the bytes");

        var list = await SlideCalls.OkAsync(agent, "list_deck_files", new { deck });

        list.GetProperty("expires").GetString().ShouldBe("in 10 minutes");
        var listed = list.GetProperty("files").EnumerateArray().ShouldHaveSingleItem();
        listed.GetProperty("file").GetString().ShouldBe(file);
        listed.GetProperty("name").GetString().ShouldBe("notes.txt");
        listed.GetProperty("size").GetString().ShouldBe("9 B");
        listed.GetProperty("version").GetInt32().ShouldBe(1);
        listed.GetProperty("slides").EnumerateArray().Select(s => s.GetInt32()).ShouldBe([1]);
        listed.GetProperty("note").GetString().ShouldBe("Read me.");
        using var response = await DeckFileAgent.GetAsync(Factory, listed);
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        response.Content.Headers.ContentDisposition!.DispositionType.ShouldBe("attachment");
        (await response.Content.ReadAsStringAsync()).ShouldBe("the bytes");
    }

    [Test]
    public async Task Download_WhenTheFileIsReplacedAfterTheList_ShouldGiveTheListedVersion()
    {
        var deck = await DeckWithSlideAsync();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var file = await DeckFileAgent.UploadAsync(Factory, agent, new { deck, name = "notes.txt" }, "first");
        var listed = (await SlideCalls.OkAsync(agent, "list_deck_files", new { deck })).GetProperty("files")[0];
        await DeckFileAgent.UploadAsync(Factory, agent, new { deck, name = "notes.txt", replaces = file }, "second");

        using var response = await DeckFileAgent.GetAsync(Factory, listed);

        (await response.Content.ReadAsStringAsync()).ShouldBe("first");
    }

    [TestCase("removed")]
    [TestCase("expired")]
    [TestCase("approval")]
    [TestCase("deck")]
    public async Task Download_WhenItMayNoLongerBeGiven_ShouldBeGone(string why)
    {
        var person = TestUser.NewApproved();
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, person);
        var deck = await DeckSeed.CreateDeckAsync(agent);
        var file = await DeckFileAgent.UploadAsync(Factory, agent, new { deck, name = "notes.txt" }, "first");
        var listed = (await SlideCalls.OkAsync(agent, "list_deck_files", new { deck })).GetProperty("files")[0];
        using var before = await DeckFileAgent.GetAsync(Factory, listed);
        before.StatusCode.ShouldBe(HttpStatusCode.OK);
        switch (why)
        {
            case "removed":
                await SlideCalls.OkAsync(agent, "remove_deck_file", new { file });
                break;
            case "expired":
                Clock.Advance(TimeSpan.FromMinutes(11));
                break;
            case "deck":
                await SlideCalls.OkAsync(agent, "delete_deck", new { deck, confirmed = true });
                break;
            default:
                (await SetAccessAsync(person, UserAccess.Rejected)).ShouldBe(1);
                break;
        }

        using var response = await DeckFileAgent.GetAsync(Factory, listed);

        await ShouldBeGoneAsync(response);
    }

    // A tool's own check asks only CanEditAsync; IDeckFiles asks CanViewAsync first, so this holds the call between the two.
    [TestCase("update_deck_file")]
    [TestCase("remove_deck_file")]
    public async Task Tools_WhenAccessEndsAfterTheFileWasFound_ShouldSayTheFileIsGone(string tool)
    {
        var deck = await DeckWithSlideAsync();
        var seeded = await DeckFileSeed.AddAsync(Factory, deck);
        var person = TestUser.NewApproved();
        await ShareAsync(deck, person, "write");
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, person);
        _gate.Arm(ViewOf(deck));

        var error = SlideCalls.ErrorAsync(agent, tool, new { file = seeded.Id });
        await _gate.EnteredAsync();
        await ShareAsync(deck, person, "read");
        _gate.Release();

        (await error).ShouldBe("That file is no longer in this deck.");
    }

    private static string ViewOf(string deck) => "view:" + deck;

    private async Task ShareAsync(string deck, TestUser person, string access)
    {
        using var response = await SharingApi.PutAsync(Client, deck, new { level = "named", people = new[] { new { email = person.Email, access } } });
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
    }

    private Task<int> SetAccessAsync(TestUser person, UserAccess access)
        => ReadDbAsync(db => db.Users.Where(u => u.Email == person.Email).ExecuteUpdateAsync(set => set.SetProperty(u => u.Access, access)));

    private async Task<DeckFileDetail> DetailAsync(string deck, string file)
        => (await Client.GetFromJsonAsync<DeckFileDetail>($"/api/decks/{deck}/files/{file}", JSON))!;

    private async Task<IReadOnlyList<(string?, string)>> EntriesAsync(string deck)
        => await ReadDbAsync(async db => (await db.ActivityEntries.Where(e => e.DeckId == deck && e.Summary.StartsWith("files: ")).ToListAsync())
            .OrderBy(e => e.At)
            .ThenBy(e => e.Summary)
            .Select(e => (e.Tool, e.Summary))
            .ToList());

    private static async Task ShouldBeGoneAsync(HttpResponseMessage response)
    {
        response.StatusCode.ShouldBe(HttpStatusCode.NotFound, await response.Content.ReadAsStringAsync());
        (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString().ShouldBe(GONE);
    }

    private async Task ShouldHaveWrittenNothingAsync(string deck)
    {
        (await RowCountAsync(deck)).ShouldBe(0);
        await ShouldHaveNoBlobAsync();
    }

    // The probe saw a put, so there was something to leave behind.
    private async Task ShouldHaveNoBlobAsync()
    {
        Probe.Keys.ShouldNotBeEmpty();
        await ShouldHaveNoStoredBlobAsync();
    }

    private async Task ShouldHaveNoStoredBlobAsync()
    {
        var blobs = Factory.Services.GetRequiredService<SlideWorks.WebApi.Features.Blobs.IBlobStore>();
        foreach (var key in Probe.Keys)
        {
            (await blobs.ExistsAsync(key, CancellationToken.None)).ShouldBeFalse();
        }
    }

    // The real access check, held at CanEditAsync when the test arms the deck, or at
    // CanViewAsync when it arms ViewOf the deck.
    private sealed class GatedEditAccess(DeckAccess inner, Gate gate) : IDeckAccess
    {
        public async Task<bool> CanViewAsync(string deckId, ICurrentActor actor)
        {
            await gate.PassAsync(ViewOf(deckId));
            return await inner.CanViewAsync(deckId, actor);
        }

        public async Task<bool> CanEditAsync(string deckId, ICurrentActor actor)
        {
            await gate.PassAsync(deckId);
            return await inner.CanEditAsync(deckId, actor);
        }

        public Task<bool> CanCommentAsync(string deckId, ICurrentActor actor) => inner.CanCommentAsync(deckId, actor);

        public Task<bool> IsOwnerAsync(string deckId, ICurrentActor actor) => inner.IsOwnerAsync(deckId, actor);

        public Task<bool> IsDeletedOwnerAsync(string deckId, ICurrentActor actor) => inner.IsDeletedOwnerAsync(deckId, actor);

        public Task<bool> CanPresentAsync(string deckId, ICurrentActor actor) => inner.CanPresentAsync(deckId, actor);

        public Task<IReadOnlySet<string>> PresentableAsync(IReadOnlyCollection<string> deckIds, ICurrentActor actor) => inner.PresentableAsync(deckIds, actor);
    }
}

using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using SlideWorks.WebApi.Features.DeckFiles;
using SlideWorks.WebApi.Features.DeckFiles.Contracts;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.Sharing.Limits;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Data;
using Microsoft.AspNetCore.Mvc.Testing;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Sharing;
using SlideWorks.WebApi.Tests.Slides;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.DeckFiles;

// The routes and tools of a deck's files: their shapes (src/contracts/screens/deck-files.json) and who may call them.
[TestFixture]
public class DeckFileContractTests : ApiTestFixture
{
    // The id the link stub's sample names.
    private const string FILE = "df_3kLm9QpXa2Bz";

    // Every route under /api/decks/{id}/files: its name, method, path, success status and the sample member it answers.
    private static readonly (string Name, string Method, string Path, HttpStatusCode Status, string? Sample)[] ROUTES =
    [
        ("add", "POST", "?name=worksheet.pdf", HttpStatusCode.Created, "file"),
        ("get", "GET", "/{file}", HttpStatusCode.OK, "detail"),
        ("change", "PUT", "/{file}", HttpStatusCode.OK, "file"),
        ("link", "PUT", "/{file}/slides/{slide}", HttpStatusCode.OK, "file"),
        ("unlink", "DELETE", "/{file}/slides/{slide}", HttpStatusCode.OK, "file"),
        ("replace", "POST", "/{file}/versions", HttpStatusCode.OK, "file"),
        ("use", "POST", "/{file}/versions/1/use", HttpStatusCode.OK, "file"),
        ("content", "GET", "/{file}/versions/1/content", HttpStatusCode.OK, null),
        ("remove", "DELETE", "/{file}", HttpStatusCode.NoContent, null),
        ("restore", "POST", "/{file}/restore", HttpStatusCode.OK, "file"),
    ];

    private static readonly string[] CALLERS = ["owner", "parentOwner", "write", "read", "teamWrite", "teamRead", "parentWrite", "privateNamed", "linkOnly", "anonymous", "pending"];

    protected override Dictionary<string, string?> ExtraConfig => new(DirectoryOn.Config())
    {
        [SharingLimits.NEW_PER_HOUR_KEY] = "1000",
        [SharingLimits.NEW_PER_DAY_KEY] = "1000",
    };

    private static IEnumerable<TestCaseData> Routes() => ROUTES.Select(r => new TestCaseData(r.Name).SetArgDisplayNames(r.Name));

    [TestCaseSource(nameof(Routes))]
    public async Task Files_WhenReadOverHttp_ShouldMatchItsSample(string route)
    {
        var deck = await SharingApi.CreateDeckAsync(Client);
        var (_, _, _, status, sample) = ROUTES.Single(r => r.Name == route);
        var (file, slide) = await SeedAsync(deck, TestUser.Sam);

        using var response = await CallAsync(Client, deck, route, file, slide);

        response.StatusCode.ShouldBe(status, await response.Content.ReadAsStringAsync());
        if (sample is not null)
        {
            ShouldHaveTheShapeOf(await response.Content.ReadAsStringAsync(), sample);
        }
        if (route == "content")
        {
            ShouldBeADownload(response);
            (await response.Content.ReadAsStringAsync()).ShouldBe("sample file");
        }
    }

    [Test]
    public async Task Files_WhenAnAddressIsUsed_ShouldMatchItsSampleWithNoSignIn()
    {
        using var anonymous = ClientFor(TestUser.Anonymous);

        using var uploaded = await anonymous.PutAsync("/api/deck-files/uploads/sample-upload", new ByteArrayContent([1, 2, 3]));
        using var downloaded = await anonymous.GetAsync("/api/deck-files/downloads/sample-download");

        uploaded.StatusCode.ShouldBe(HttpStatusCode.OK, await uploaded.Content.ReadAsStringAsync());
        await ShouldBeSampleAsync(uploaded, "uploaded");
        downloaded.StatusCode.ShouldBe(HttpStatusCode.OK);
        ShouldBeADownload(downloaded);
    }

    [TestCaseSource(nameof(CALLERS))]
    public async Task Files_WhenTheCallerMayNotEdit_ShouldBeRefused(string caller)
    {
        var (deck, person) = await DeckForAsync(caller);
        var (file, slide) = await SeedAsync(deck, caller == "parentOwner" ? TestUser.Alex : TestUser.Sam);
        using var client = ClientFor(person);
        // Waiting for approval answers as the deck's own routes do.
        using var deckPage = await client.GetAsync($"/api/decks/{deck}");
        HttpStatusCode? refusal = caller switch
        {
            "read" or "teamRead" or "linkOnly" => HttpStatusCode.Forbidden,
            "privateNamed" => HttpStatusCode.NotFound,
            "anonymous" => HttpStatusCode.Unauthorized,
            "pending" => deckPage.StatusCode,
            _ => null,
        };

        foreach (var route in ROUTES)
        {
            using var response = await CallAsync(client, deck, route.Name, file, slide);
            var body = await response.Content.ReadAsStringAsync();

            response.StatusCode.ShouldBe(refusal ?? route.Status, $"{route.Name}: {body}");
            if (caller is "read" or "teamRead" or "linkOnly")
            {
                var error = JsonDocument.Parse(body).RootElement;
                error.GetProperty("error").GetString().ShouldBe("not_editor");
                error.GetProperty("message").GetString().ShouldBe("You can view this deck, but not change its files.");
                error.TryGetProperty("file", out _).ShouldBeFalse();
            }
        }
        if (caller == "pending")
        {
            deckPage.IsSuccessStatusCode.ShouldBeFalse();
        }
    }

    [TestCase("upload_deck_file")]
    [TestCase("list_deck_files")]
    public async Task Tool_WhenThePersonCannotEditTheDeck_ShouldSayDeckNotFound(string tool)
    {
        var (deck, person) = await DeckForAsync("read");
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, person);

        object arguments = tool == "upload_deck_file" ? new { deck, name = "worksheet.pdf" } : new { deck };
        var error = await SlideCalls.ErrorAsync(agent, tool, arguments);

        error.ShouldBe("Deck not found");
    }

    [Test]
    public async Task Tools_WhenCalled_ShouldMatchTheirSamples()
    {
        var deck = await SharingApi.CreateDeckAsync(Client);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);

        var upload = await SlideCalls.OkAsync(agent, "upload_deck_file", new { deck, name = "worksheet.pdf" });
        var list = await SlideCalls.OkAsync(agent, "list_deck_files", new { deck });
        var update = await SlideCalls.OkAsync(agent, "update_deck_file", new { file = FILE, note = "" });
        var remove = await SlideCalls.OkAsync(agent, "remove_deck_file", new { file = FILE });

        upload.GetProperty("file").GetString().ShouldBe(FILE);
        ShouldBeSample(upload.GetRawText(), "uploadDeckFile");
        ShouldBeSample(list.GetRawText(), "listDeckFiles");
        ShouldBeSample(update.GetRawText(), "updateDeckFile");
        ShouldBeSample(remove.GetRawText(), "removeDeckFile");
    }

    [TestCase("full")]
    [TestCase("summary")]
    public async Task GetDeck_WhenTheDeckHasNoFiles_ShouldHaveNoFilesMember(string detail)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
        var deck = await SharingApi.CreateDeckAsync(Client);
        await AddQuoteSlideAsync(agent, deck);

        var slides = (await SlideCalls.OkAsync(agent, "get_deck", new { deck, detail })).GetProperty("slides");

        slides.GetArrayLength().ShouldBeGreaterThan(0);
        slides.EnumerateArray().Count(slide => slide.TryGetProperty("files", out var _)).ShouldBe(0);
    }

    private static Task<JsonElement> AddQuoteSlideAsync(McpTestClient agent, string deck)
        => SlideCalls.OkAsync(agent, "add_slide", new { deck, layout = "quote", slots = new { quote = "Ship it", attribution = "Sam Rivera" } });

    private async Task<(string Deck, TestUser Person)> DeckForAsync(string caller)
    {
        var person = caller switch
        {
            "owner" => TestUser.Sam,
            "anonymous" => TestUser.Anonymous,
            "pending" => TestUser.NewPending(),
            _ => TestUser.NewApproved(),
        };
        var ownerOfDeck = caller == "parentOwner" ? TestUser.Alex : TestUser.Sam;
        var deck = caller switch
        {
            "write" or "read" => await DeckAsync(ownerOfDeck, "named", (person, caller)),
            "pending" => await DeckAsync(ownerOfDeck, "named", (person, "write")),
            "privateNamed" => await DeckAsync(ownerOfDeck, "private", (person, "write")),
            "linkOnly" or "anonymous" => await DeckAsync(ownerOfDeck, "link"),
            "teamWrite" or "teamRead" => await DeckAsync(ownerOfDeck, "named"),
            _ => await DeckAsync(ownerOfDeck, "private"),
        };
        if (caller is "teamWrite" or "teamRead")
        {
            var team = await TeamSeed.GroupAsync(Factory, $"Files {Guid.NewGuid():N}", person.Email);
            await TeamSeed.DeckGrantAsync(Factory, deck, team, caller == "teamWrite" ? DeckViewerAccess.Write : DeckViewerAccess.Read);
        }
        if (caller == "parentOwner")
        {
            await FamilySeed.PutInsideAsync(Factory, deck, await DeckAsync(person, "private"));
        }
        if (caller == "parentWrite")
        {
            await FamilySeed.PutInsideAsync(Factory, deck, await DeckAsync(ownerOfDeck, "named", (person, "write")));
        }
        return (deck, person);
    }

    private async Task<string> DeckAsync(TestUser owner, string level, params (TestUser Person, string Access)[] people)
    {
        using var client = ClientFor(owner);
        var deck = await SharingApi.CreateDeckAsync(client);
        using var response = await SharingApi.PutAsync(client, deck, new { level, people = people.Select(p => new { email = p.Person.Email, access = p.Access }).ToArray() });
        response.StatusCode.ShouldBe(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        return deck;
    }

    // A slide and a file on it, made as the deck's owner.
    private async Task<(string File, Guid Slide)> SeedAsync(string deck, TestUser owner)
    {
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, owner);
        await AddQuoteSlideAsync(agent, deck);
        var seeded = await DeckFileSeed.AddAsync(Factory, deck, versions: ["sample file"u8.ToArray()], slides: [1], note: "One copy for each table.");
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return (seeded.Id, db.Slides.Single(s => s.DeckId == deck).Id);
    }

    private static async Task<HttpResponseMessage> CallAsync(HttpClient client, string deck, string route, string file, Guid slide)
    {
        var (_, method, path, _, _) = ROUTES.Single(r => r.Name == route);
        using var request = new HttpRequestMessage(new HttpMethod(method), $"/api/decks/{deck}/files{path.Replace("{file}", file).Replace("{slide}", slide.ToString())}");
        if (route is "add" or "replace")
        {
            request.Content = new ByteArrayContent([1, 2, 3]);
        }
        if (route == "change")
        {
            request.Content = JsonContent.Create(new { note = "" });
        }
        return await client.SendAsync(request);
    }

    private static void ShouldBeADownload(HttpResponseMessage response)
    {
        response.Content.Headers.ContentDisposition!.DispositionType.ShouldBe("attachment");
        response.Content.Headers.ContentType!.MediaType.ShouldBe("application/octet-stream");
        response.Headers.GetValues("X-Content-Type-Options").ShouldBe(["nosniff"]);
        response.Headers.GetValues("Content-Security-Policy").ShouldBe(["default-src 'none'; sandbox"]);
    }

    private static async Task ShouldBeSampleAsync(HttpResponseMessage response, string member)
        => ShouldBeSample(await response.Content.ReadAsStringAsync(), member);

    // The sample's members and their kinds; the values are the seeded rows'.
    private static void ShouldHaveTheShapeOf(string json, string member)
    {
        var sample = JsonDocument.Parse(File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), "deck-files.json"))).RootElement.GetProperty(member);
        JsonShape.AssertMatches(JsonDocument.Parse(json).RootElement, sample, member, member == "detail" ? "file.note" : "note");
    }

    private static void ShouldBeSample(string json, string member)
    {
        var sample = JsonNode.Parse(File.ReadAllText(Path.Combine(JsonShape.ScreensDirectory(), "deck-files.json")))![member];
        sample.ShouldNotBeNull(member);
        JsonNode.DeepEquals(JsonNode.Parse(json), sample).ShouldBeTrue($"{member}: {json}");
    }

    // What the controllers, the tools and get_deck pass to and from the services, seen through services swapped in on the test host.
    [TestFixture]
    public class Seams : ApiTestFixture
    {
        private readonly RecordingDeckFiles _files = new();

        protected override Action<IServiceCollection>? ConfigureTestServices => services =>
        {
            services.Replace(ServiceDescriptor.Singleton<IDeckFiles>(_files));
            services.Replace(ServiceDescriptor.Singleton<IDeckFileViews>(new OneFileOnEverySlide(() => Factory)));
        };

        [TestCase("", TestName = "Add_WhenTheBodyIsSentAsAForm_ShouldArriveWhole")]
        [TestCase("/df_3kLm9QpXa2Bz/versions", TestName = "Replace_WhenTheBodyIsSentAsAForm_ShouldArriveWhole")]
        public async Task Upload_WhenTheBodyIsSentAsAForm_ShouldArriveWhole(string path)
        {
            var content = new StringContent("a=1&b=2", Encoding.UTF8);
            content.Headers.ContentType = new MediaTypeHeaderValue("application/x-www-form-urlencoded");

            using var response = await Client.PostAsync($"/api/decks/7Kq2xYp9LmQa/files{path}?name=a.txt", content);

            response.IsSuccessStatusCode.ShouldBeTrue(await response.Content.ReadAsStringAsync());
            _files.Body.ShouldBe("a=1&b=2");
            _files.DeclaredBytes.ShouldBe(7);
        }

        [Test]
        public async Task Files_WhenTheServiceRefuses_ShouldAnswerItsStatusCodeAndSentence()
        {
            using var response = await Client.PostAsync("/api/decks/7Kq2xYp9LmQa/files/df_taken/restore", null);

            response.StatusCode.ShouldBe(HttpStatusCode.Conflict);
            var body = await response.Content.ReadFromJsonAsync<JsonElement>();
            body.GetProperty("error").GetString().ShouldBe("file_name_taken");
            body.GetProperty("message").GetString().ShouldBe("This deck already has notes.pdf.");
            body.GetProperty("file").GetString().ShouldBe("df_other");
        }

        [TestCase("full")]
        [TestCase("summary")]
        public async Task GetDeck_WhenASlideHasAFile_ShouldNameIt(string detail)
        {
            await using var agent = await McpTestClient.ConnectAsAsync(Factory, TestUser.Sam);
            var deck = await SharingApi.CreateDeckAsync(Client);
            await AddQuoteSlideAsync(agent, deck);

            var slide = (await SlideCalls.OkAsync(agent, "get_deck", new { deck, detail })).GetProperty("slides")[0];

            var file = slide.GetProperty("files").EnumerateArray().ShouldHaveSingleItem();
            file.GetProperty("file").GetString().ShouldBe("df_one");
            file.GetProperty("name").GetString().ShouldBe("notes.pdf");
        }

        private sealed class OneFileOnEverySlide(Func<WebApplicationFactory<ApiMarker>> factory) : IDeckFileViews
        {
            public Task<DeckFilesView> ForDeckAsync(string deckId) => throw new NotSupportedException();

            public async Task<IReadOnlyDictionary<Guid, IReadOnlyList<DeckSlideFile>>> BySlideAsync(string deckId)
            {
                await using var scope = factory().Services.CreateAsyncScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                return db.Slides.Where(s => s.DeckId == deckId).Select(s => s.Id).ToList()
                    .ToDictionary(id => id, _ => (IReadOnlyList<DeckSlideFile>)[new DeckSlideFile("df_one", "notes.pdf")]);
            }
        }

        private sealed class RecordingDeckFiles : IDeckFiles
        {
            private static readonly DeckFileView VIEW = new("df_one", "a.txt", "TXT", "7 B", false, null, [], 1);

            public string? Body { get; private set; }

            public long? DeclaredBytes { get; private set; }

            public Task<DeckFileView> AddAsync(string deckId, string? name, Guid? slideId, bool keepBoth, Stream body, long? declaredBytes, ICurrentActor actor, string? tool, CancellationToken cancellationToken)
                => RecordAsync(body, declaredBytes);

            public Task<DeckFileView> ReplaceAsync(string deckId, string fileId, Stream body, long? declaredBytes, ICurrentActor actor, string? tool, CancellationToken cancellationToken)
                => RecordAsync(body, declaredBytes);

            public Task<DeckFileView> RestoreAsync(string deckId, string fileId, ICurrentActor actor, string? tool, CancellationToken cancellationToken)
                => throw DeckFileRefusals.NameTaken("notes.pdf", "df_other");

            public Task<DeckFileDetail> GetAsync(string deckId, string fileId, ICurrentActor actor, CancellationToken cancellationToken) => throw new NotSupportedException();

            public Task<DeckFileView> ChangeAsync(string deckId, string fileId, string? name, string? note, IReadOnlyList<Guid>? slideIds, ICurrentActor actor, string? tool, CancellationToken cancellationToken) => throw new NotSupportedException();

            public Task<DeckFileView> LinkSlideAsync(string deckId, string fileId, Guid slideId, ICurrentActor actor, string? tool, CancellationToken cancellationToken) => throw new NotSupportedException();

            public Task<DeckFileView> UnlinkSlideAsync(string deckId, string fileId, Guid slideId, ICurrentActor actor, string? tool, CancellationToken cancellationToken) => throw new NotSupportedException();

            public Task<DeckFileView> UseVersionAsync(string deckId, string fileId, int number, ICurrentActor actor, string? tool, CancellationToken cancellationToken) => throw new NotSupportedException();

            public Task<DeckFileContent> OpenVersionAsync(string deckId, string fileId, int number, ICurrentActor actor, CancellationToken cancellationToken) => throw new NotSupportedException();

            public Task RemoveAsync(string deckId, string fileId, ICurrentActor actor, string? tool, CancellationToken cancellationToken) => throw new NotSupportedException();

            private async Task<DeckFileView> RecordAsync(Stream body, long? declaredBytes)
            {
                using var reader = new StreamReader(body);
                Body = await reader.ReadToEndAsync();
                DeclaredBytes = declaredBytes;
                return VIEW;
            }
        }
    }
}

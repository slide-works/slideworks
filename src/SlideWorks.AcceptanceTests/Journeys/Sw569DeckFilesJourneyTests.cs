using System.Collections.Concurrent;
using System.Diagnostics;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.AcceptanceTests.Pages;
using SlideWorks.Core.Rendering;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.AcceptanceTests.Journeys;

// Files kept with a deck (SW-569) end to end: an editor on the deck page, an agent over MCP with curl, and a person who
// can only view the deck. Decks, slides and sharing are made through the public routes.
public class Sw569DeckFilesJourneyTests : AcceptanceTest
{
    // The first assertion after a hub push waits as long as the repo's other journeys do (15 s).
    private const float PUSH_TIMEOUT = 15_000;

    [Test]
    public async Task Editor_WhenAddingAndReplacingAFile_ShouldDownloadTheNewVersion()
    {
        var sam = TestUser.NewApproved();
        var mira = TestUser.NewApproved();
        var deckId = await CreateSharedDeckAsync(sam, mira, "write");
        await using var miraContext = await Browser.NewContextAsync(ContextOptions());
        var page = await miraContext.NewPageAsync();
        await SignIn.AsAsync(page, mira);
        var deck = new DeckPage(page);
        var files = new DeckFilesDialog(page);
        const string FIRST = "The first handout.";
        const string SECOND = "The second handout, with one more line.";

        await deck.GotoAsync(deckId);
        await Expect(deck.Files).ToHaveTextAsync("Files");
        await deck.Files.ClickAsync();
        await Expect(files.Empty).ToBeVisibleAsync();
        await files.Input.SetInputFilesAsync(TextFile("handout.txt", FIRST));
        await Expect(files.RowName).ToHaveTextAsync(["handout.txt"]);
        await Expect(files.Finished).ToHaveTextAsync("handout.txt is uploaded.");
        await Expect(files.Count).ToHaveTextAsync("1 of 20 files");

        // A new version under another name: the file keeps its own.
        await files.RowOpen.ClickAsync();
        await Expect(files.Title).ToHaveTextAsync("handout.txt");
        (await DownloadAsync(page, files.Download)).ShouldBe(("handout.txt", FIRST));
        await files.ReplaceInput.SetInputFilesAsync(TextFile("handout-final.txt", SECOND));
        await Expect(files.Version).ToHaveCountAsync(2);
        await Expect(files.Version.First).ToContainTextAsync("Version 2, in use");
        await Expect(files.Title).ToHaveTextAsync("handout.txt");
        (await DownloadAsync(page, files.Download)).ShouldBe(("handout.txt", SECOND));

        await files.SlideAdd.ClickAsync();
        await Expect(files.SlideChoices).ToHaveCountAsync(2);
        await files.SlideChoices.Nth(1).ClickAsync();
        await Expect(files.Slides).ToHaveCountAsync(1);
        await files.Close.ClickAsync();
        await Expect(deck.Files).ToHaveTextAsync("Files · 1");
        await Expect(deck.FilePaperclips).ToHaveCountAsync(1);
        await Expect(deck.Thumbnail(2).GetByTestId("deck-thumb-files")).ToHaveAttributeAsync("aria-label", "1 file");

        // The slide window shows it, and the link outlives a reload.
        await page.ReloadAsync();
        await deck.SelectSlideAsync(2);
        var section = new SlideFilesSection(page);
        await Expect(section.Open).ToHaveTextAsync(["handout.txt"]);
        await section.Open.ClickAsync();
        await Expect(files.Title).ToHaveTextAsync("handout.txt");
        await Expect(files.Version).ToHaveCountAsync(2);

        await files.Remove.ClickAsync();
        await Expect(files.Removed).ToContainTextAsync("handout.txt was removed.");
        await Expect(files.Rows).ToHaveCountAsync(0);
        await files.Close.ClickAsync();
        await Expect(section.Empty).ToBeVisibleAsync();
        await page.ReloadAsync();
        await Expect(deck.Files).ToHaveTextAsync("Files");
        await Expect(deck.Thumbnails).ToHaveCountAsync(2);
        await Expect(deck.FilePaperclips).ToHaveCountAsync(0);
    }

    [Test]
    public async Task Agent_WhenUploadingAHandout_ShouldShowOnTheOpenDeckPage()
    {
        var sam = TestUser.NewApproved();
        await SignIn.AsAsync(Page, sam);
        var deckId = await CreateDeckAsync(Page, "Workshop");
        await AgentSeed.AddQuotesAsync(sam, deckId, "Ship small.");
        await using var agent = await AgentSeed.ConnectAsync(sam);
        var deck = new DeckPage(Page);
        // The page reads the deck, joins its live channel and reads it again. After that second read only the hub's push
        // can bring the file in.
        var reads = 0;
        await Page.RunAndWaitForResponseAsync(
            () => deck.GotoAsync(deckId),
            read => new Uri(read.Url).AbsolutePath == $"/api/decks/{deckId}" && ++reads == 2,
            new() { Timeout = PUSH_TIMEOUT });
        await Expect(deck.Files).ToHaveTextAsync("Files");

        var started = await AgentSeed.CallAsync(agent, "upload_deck_file", new()
        {
            ["deck"] = deckId,
            ["name"] = "room plan.txt",
            ["slides"] = new[] { 1 },
        });
        const string PLAN = "Tables of four, by the window.";
        var answer = await RunCurlAsync(started.GetProperty("curl").GetString()!, "room plan.txt", PLAN);
        answer.GetProperty("file").GetString().ShouldBe(started.GetProperty("file").GetString());
        answer.GetProperty("version").GetInt32().ShouldBe(1);

        await Expect(deck.Files).ToHaveTextAsync("Files · 1", new() { Timeout = PUSH_TIMEOUT });
        await Expect(deck.Thumbnail(1).GetByTestId("deck-thumb-files")).ToHaveAttributeAsync("aria-label", "1 file");
        await Expect(deck.ActivityRows.Filter(new() { HasText = "added room plan.txt" })).ToHaveCountAsync(1);
        await deck.Files.ClickAsync();
        var files = new DeckFilesDialog(Page);
        await Expect(files.RowName).ToHaveTextAsync(["room plan.txt"]);
        await files.RowOpen.ClickAsync();
        (await DownloadAsync(Page, files.Download)).ShouldBe(("room plan.txt", PLAN));
    }

    [Test]
    public async Task Viewer_WhenOpeningADeckWithFiles_ShouldSeeNoneAnywhere()
    {
        const string NAME = "answer-key.txt";
        var sam = TestUser.NewApproved();
        var alex = TestUser.NewApproved();
        var deckId = await CreateSharedDeckAsync(sam, alex, "read");
        var added = await Page.APIRequest.PostAsync($"/api/decks/{deckId}/files?name={NAME}", new()
        {
            DataByte = Encoding.UTF8.GetBytes("42"),
            Headers = new Dictionary<string, string> { ["Origin"] = AcceptanceApp.BaseUrl },
        });
        added.Status.ShouldBe(201, await added.TextAsync());
        var fileId = JsonDocument.Parse(await added.TextAsync()).RootElement.GetProperty("id").GetString()!;
        // The owner's read names the file, so the search below looks for the right words.
        var owners = await (await Page.APIRequest.GetAsync($"/api/decks/{deckId}")).TextAsync();
        owners.ShouldContain(NAME);
        owners.ShouldContain(fileId);

        await using var alexContext = await Browser.NewContextAsync(ContextOptions());
        var page = await alexContext.NewPageAsync();
        await SignIn.AsAsync(page, alex);
        var answers = await ApiAnswers.KeepAsync(page);

        var decks = new DecksPage(page);
        await decks.GotoAsync();
        await Expect(decks.SharedRow("Answers talk")).ToBeVisibleAsync();
        await Expect(decks.Library).Not.ToContainTextAsync(NAME);
        await answers.ShouldNameNoFileAsync("/api/decks", "Answers talk", NAME, fileId);

        var player = new PlayerPage(page);
        await player.GotoAsync(deckId);
        await Expect(player.Player).ToContainTextAsync("Ship often.");
        await Expect(player.Player).Not.ToContainTextAsync(NAME);
        await answers.ShouldNameNoFileAsync($"/api/play/{deckId}", "Ship often.", NAME, fileId);

        var token = AcceptanceApp.Services.GetRequiredService<IRenderTokens>().Issue(deckId, RenderPurpose.Print);
        var print = new PrintPage(page);
        await print.GotoAsync(deckId, token);
        await Expect(print.Root).ToHaveAttributeAsync("data-ready", "true", new() { Timeout = PUSH_TIMEOUT });
        await Expect(print.Slides).ToHaveCountAsync(2);
        await Expect(print.Root).Not.ToContainTextAsync(NAME);
        await answers.ShouldNameNoFileAsync($"/api/render/{deckId}/print", "Ship often.", NAME, fileId);

        // Their deck page is no way round it: it opens for editors only.
        var deck = new DeckPage(page);
        await deck.GotoAsync(deckId);
        await Expect(deck.Root).ToContainTextAsync("Deck not found");
        await Expect(deck.Files).ToHaveCountAsync(0);
        await Expect(deck.FilePaperclips).ToHaveCountAsync(0);
        await answers.ShouldNameNoFileAsync($"/api/decks/{deckId}", "Deck not found", NAME, fileId);
        var content = await page.APIRequest.GetAsync($"/api/decks/{deckId}/files/{fileId}/versions/1/content");
        content.Status.ShouldBe(403);
    }

    // A deck of the owner's with two slides, shared with one person, with "read" or "write". Leaves the owner signed in.
    private async Task<string> CreateSharedDeckAsync(TestUser owner, TestUser other, string access)
    {
        await SignIn.AsAsync(Page, owner);
        var deckId = await CreateDeckAsync(Page, "Answers talk");
        await AgentSeed.AddQuotesAsync(owner, deckId, "Ship small.", "Ship often.");
        // The other person exists before they are named, as someone who has signed in once.
        using (var scope = AcceptanceApp.Services.CreateScope())
        {
            await TestPeople.SignInAsync(scope.ServiceProvider, other);
        }
        var update = new { level = "named", people = new[] { new { email = other.Email, access } } };
        var response = await Page.APIRequest.PutAsync($"/api/decks/{deckId}/sharing", Body(update));
        response.Status.ShouldBe(200, await response.TextAsync());
        return deckId;
    }

    private static async Task<string> CreateDeckAsync(IPage page, string title)
    {
        var response = await page.APIRequest.PostAsync("/api/decks", Body(new { title }));
        response.Status.ShouldBe(201, await response.TextAsync());
        return JsonDocument.Parse(await response.TextAsync()).RootElement.GetProperty("id").GetString()!;
    }

    private static APIRequestContextOptions Body(object body) => new()
    {
        DataObject = body,
        Headers = new Dictionary<string, string> { ["Origin"] = AcceptanceApp.BaseUrl },
    };

    private static FilePayload TextFile(string name, string text) => new() { Name = name, MimeType = "text/plain", Buffer = Encoding.UTF8.GetBytes(text) };

    private static async Task<(string Name, string Text)> DownloadAsync(IPage page, ILocator link)
    {
        var download = await page.RunAndWaitForDownloadAsync(() => link.ClickAsync());
        var path = await download.PathAsync();
        return (download.SuggestedFilename, await File.ReadAllTextAsync(path));
    }

    // Runs the tool's curl line as an agent would, in a folder that holds the file under the name the line sends.
    private static async Task<JsonElement> RunCurlAsync(string line, string name, string text)
    {
        var folder = Directory.CreateTempSubdirectory("slide-works-curl-");
        try
        {
            await File.WriteAllTextAsync(Path.Combine(folder.FullName, name), text);
            var start = new ProcessStartInfo("/bin/sh", ["-c", line])
            {
                WorkingDirectory = folder.FullName,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
            };
            using var curl = Process.Start(start)!;
            var output = curl.StandardOutput.ReadToEndAsync();
            var errors = curl.StandardError.ReadToEndAsync();
            using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(30));
            await curl.WaitForExitAsync(limit.Token);
            curl.ExitCode.ShouldBe(0, await errors);
            return JsonSerializer.Deserialize<JsonElement>(await output);
        }
        finally
        {
            folder.Delete(recursive: true);
        }
    }

    // Every answer of the API to one page, kept before the page gets it: a body asked for afterwards can be gone once the
    // page has moved on. The live channel is under /hubs and isn't routed.
    private sealed class ApiAnswers
    {
        private static readonly TimeSpan LIMIT = TimeSpan.FromMilliseconds(PUSH_TIMEOUT);

        private readonly ConcurrentQueue<(string Path, string Body)> kept = new();
        private readonly ConcurrentQueue<string> failures = new();
        private int onTheirWay;

        public static async Task<ApiAnswers> KeepAsync(IPage page)
        {
            var answers = new ApiAnswers();
            await page.RouteAsync("**/api/**", answers.PassOnAsync);
            return answers;
        }

        // Waits for the answers still on their way, then searches every answer so far. The marker, looked for in the
        // answers of one path, shows that those are the ones that carry the deck.
        public async Task ShouldNameNoFileAsync(string path, string marker, string name, string fileId)
        {
            var waited = Stopwatch.StartNew();
            while (Volatile.Read(ref onTheirWay) > 0)
            {
                waited.Elapsed.ShouldBeLessThan(LIMIT, "an answer is still on its way");
                await Task.Delay(20);
            }
            failures.ShouldBeEmpty();
            var answers = kept.ToArray();
            string.Concat(answers.Where(a => a.Path == path).Select(a => a.Body)).ShouldContain(marker);
            foreach (var (from, body) in answers)
            {
                body.ShouldNotContain(name, customMessage: from);
                body.ShouldNotContain(fileId, customMessage: from);
            }
        }

        private async Task PassOnAsync(IRoute route)
        {
            Interlocked.Increment(ref onTheirWay);
            var path = new Uri(route.Request.Url).AbsolutePath;
            try
            {
                var response = await route.FetchAsync(new() { Timeout = PUSH_TIMEOUT });
                kept.Enqueue((path, await response.TextAsync()));
                await route.FulfillAsync(new() { Response = response });
            }
            catch (Exception e) when (e is PlaywrightException or TimeoutException)
            {
                // The page got nothing, or less than was sent: the next check fails on it.
                failures.Enqueue($"{path}: {e.Message}");
            }
            finally
            {
                Interlocked.Decrement(ref onTheirWay);
            }
        }
    }
}

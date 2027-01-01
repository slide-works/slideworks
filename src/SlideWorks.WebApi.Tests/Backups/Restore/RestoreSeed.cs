using System.Formats.Tar;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using ShipLean.Backups;
using ShipLean.Backups.Runs;
using ShipLean.Backups.Schedule;
using SlideWorks.WebApi.Features.Backups;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.ApiOnly;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Backups.Restore;

// What the restore tests share: a server outside Development with a folder of its own, what people put on it, the calls
// the admin's page makes to back it up, and the restore guide's steps.
public static class RestoreSeed
{
    public const string PASSPHRASE = "made-up passphrase one";

    public const string ROUTE = "/api/admin/backups";

    private const string RENDER_TOKEN_KEY = "made-up-render-token-key-of-32-chars-or-more";

    // A server as the image runs it: Production, and one data folder that holds the SQLite database, the sign-in keys
    // and, unless a setting puts them elsewhere, the uploaded files. Dispose loses the folder with everything in it.
    public sealed class Server : IDisposable
    {
        private readonly WebApplicationFactory<ApiMarker> _factory;
        private readonly List<HttpClient> _clients = [];
        private readonly string _temp;

        // storage replaces the tier's database settings. A SQLite server with no database yet gets a new one.
        public Server(
            string root, FakeTimeProvider clock, IReadOnlyDictionary<string, string?>? storage = null,
            Dictionary<string, string?>? more = null, Action<IServiceCollection>? configure = null)
        {
            Root = root;
            Clock = clock;
            Directory.CreateDirectory(DataPath);
            var settings = new Dictionary<string, string?>(PgTools.Settings())
            {
                ["SLIDEWORKS_DATA_PATH"] = DataPath,
                ["RenderTokens:Key"] = RENDER_TOKEN_KEY,
            };
            _temp = settings[PgTools.TEMP_SETTING]!;
            foreach (var (key, value) in more ?? [])
            {
                settings[key] = value;
            }

            if (storage is null && !File.Exists(DatabasePath))
            {
                SqliteTemplate.WriteTo(DatabasePath);
            }

            _factory = TestAppFactory.Create(
                    DatabasePath, clock, settings, configureServices: configure,
                    storage: storage ?? new Dictionary<string, string?>())
                .WithWebHostBuilder(builder => builder.UseEnvironment("Production"));
            _ = _factory.Server;
        }

        public string Root { get; }

        public FakeTimeProvider Clock { get; }

        public string DataPath => Path.Combine(Root, "data");

        public string DatabasePath => Path.Combine(DataPath, "slide-works.db");

        public WebApplicationFactory<ApiMarker> Factory => _factory;

        public IServiceProvider Services => _factory.Services;

        public HttpClient Anonymous() => Client(null, null);

        public HttpClient SignedInAs(TestUser user) => Client(user, null);

        // Signed in by the app's own cookie and nothing else.
        public HttpClient WithCookie(string cookie) => Client(null, cookie);

        public void Dispose()
        {
            _clients.ForEach(client => client.Dispose());
            _factory.Dispose();
            Directory.Delete(Root, recursive: true);
            Directory.Delete(_temp, recursive: true);
        }

        private HttpClient Client(TestUser? user, string? cookie)
        {
            var client = _factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false, HandleCookies = false });
            client.DefaultRequestHeaders.Add("Origin", TestAppFactory.PUBLIC_URL);
            if (user is not null)
            {
                client.DefaultRequestHeaders.Add(TestAuthScheme.HEADER, user.Email);
            }

            if (cookie is not null)
            {
                client.DefaultRequestHeaders.Add("Cookie", cookie);
            }

            _clients.Add(client);
            return client;
        }
    }

    // What a person uploaded, with where each part is read back from.
    public sealed record Seeded(string DeckTitle, string DeckPath, IReadOnlyDictionary<string, byte[]> Files);

    public static string NewFolder() => Directory.CreateDirectory($"/tmp/slideworks-restore-{Guid.NewGuid():N}").FullName;

    // Through the public routes: a deck with an image of more than a megabyte and a file kept with
    // it, a page with a file, and an avatar.
    public static async Task<Seeded> SeedAsync(Server server)
    {
        var admin = server.SignedInAs(TestUser.Ada);
        var files = new Dictionary<string, byte[]>();
        const string title = "Quarterly review";

        var deck = (await JsonAsync(await admin.PostAsJsonAsync("/api/decks", new { title }))).GetProperty("id").GetString()!;

        var picture = new byte[1_500_000];
        new Random(1).NextBytes(picture);
        byte[] signature = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
        signature.CopyTo(picture, 0);
        var image = await JsonAsync(await admin.PostAsJsonAsync(
            $"/api/decks/{deck}/images", new { name = "map.png", contentType = "image/png" }));
        var upload = new ByteArrayContent(picture);
        upload.Headers.ContentType = new MediaTypeHeaderValue("image/png");
        using (var put = await server.Anonymous().PutAsync(new Uri(image.GetProperty("uploadUrl").GetString()!).PathAndQuery, upload))
        {
            put.IsSuccessStatusCode.ShouldBeTrue(await put.Content.ReadAsStringAsync());
        }

        files[$"/api/images/{image.GetProperty("image").GetString()}"] = picture;

        var handout = new byte[300_000];
        new Random(2).NextBytes(handout);
        var kept = (await JsonAsync(await admin.PostAsync($"/api/decks/{deck}/files?name=handout.bin", new ByteArrayContent(handout))))
            .GetProperty("id").GetString()!;
        files[$"/api/decks/{deck}/files/{kept}/versions/1/content"] = handout;

        var script = Encoding.UTF8.GetBytes(string.Concat(Enumerable.Range(0, 5000).Select(line => $"print({line})\n")));
        var file = (await JsonAsync(await admin.PostAsync("/api/page-files?name=run.py", new ByteArrayContent(script))))
            .GetProperty("id").GetString()!;
        await JsonAsync(await admin.PostAsJsonAsync(
            "/api/pages",
            new { name = "Run sheet", shortName = "run-sheet", purpose = "A page with a file", text = "Run it.", files = new[] { file } }));
        files[$"/api/page-files/{file}/content"] = script;

        var photo = new ByteArrayContent(SampleImage.Png());
        photo.Headers.ContentType = new MediaTypeHeaderValue("image/png");
        await JsonAsync(await admin.PostAsync("/api/me/photo", photo));
        var me = await admin.GetStringAsync("/api/me");
        var avatar = Regex.Match(me, "/api/people/[0-9a-f-]+/photo/[0-9A-Za-z]+").Value;
        avatar.ShouldNotBeEmpty(me);
        // The server keeps its own copy of a photo, so it is what it serves that has to come back.
        files[avatar] = await admin.GetByteArrayAsync(avatar);

        await ShouldServeAsync(admin, new Seeded(title, $"/api/decks/{deck}", files));
        return new Seeded(title, $"/api/decks/{deck}", files);
    }

    public static async Task ShouldServeAsync(HttpClient client, Seeded seeded)
    {
        var deck = await client.GetStringAsync(seeded.DeckPath);
        deck.ShouldContain(seeded.DeckTitle);
        seeded.Files.Count.ShouldBe(4);
        foreach (var (path, bytes) in seeded.Files)
        {
            using var response = await client.GetAsync(path);
            response.StatusCode.ShouldBe(HttpStatusCode.OK, path);
            var served = await response.Content.ReadAsByteArrayAsync();
            (served.Length, Hash(served)).ShouldBe((bytes.Length, Hash(bytes)), path);
        }
    }

    // Saves a folder destination with the schedule on, presses Back up now, waits for the run, and answers the one object
    // it left there.
    public static async Task<string> BackUpAsync(Server server, string destination)
    {
        var admin = server.SignedInAs(TestUser.Ada);
        await JsonAsync(await admin.PutAsJsonAsync(ROUTE, Settings(destination, enabled: true)));
        await JsonAsync(await admin.PostAsync($"{ROUTE}/run", null));
        var run = await FinishedRunAsync(admin);
        run.GetProperty("message").GetString().ShouldBeNull();
        run.GetProperty("result").GetString().ShouldBe("done");
        return StoredIn(destination);
    }

    public static object Settings(string folder, bool enabled) => new
    {
        enabled,
        destination = new { provider = "folder", folder = new { path = folder } },
        cron = "0 2 * * *",
        keep = 14,
        passphrase = PASSPHRASE,
    };

    public static async Task<JsonElement> FinishedRunAsync(HttpClient admin)
    {
        JsonElement run = default;
        await Bounded.UntilAsync(
            async () =>
            {
                run = (await admin.GetFromJsonAsync<JsonElement>(ROUTE)).GetProperty("runs")[0];
                return run.GetProperty("result").GetString() != "running";
            },
            "the backup run",
            TimeSpan.FromMinutes(2));
        return run;
    }

    public static string StoredIn(string destination) =>
        Directory.EnumerateFiles(destination, "*", SearchOption.AllDirectories).ShouldHaveSingleItem();

    // The guide's download step: the whole destination, with its folders. Answers where the given object is now.
    public static string Download(string destination, string stored, string to)
    {
        foreach (var source in Directory.EnumerateFiles(destination, "*", SearchOption.AllDirectories))
        {
            var target = Path.Combine(to, Path.GetRelativePath(destination, source));
            Directory.CreateDirectory(Path.GetDirectoryName(target)!);
            File.Copy(source, target);
        }

        return Path.Combine(to, Path.GetRelativePath(destination, stored));
    }

    public static async Task DecryptAsync(string stored, string output) =>
        await CommandAsync(["decrypt-backup", "--in", stored, "--out", output], []);

    public static Task<string> RestoreBlobsAsync(string stored, Dictionary<string, string?> target) =>
        CommandAsync(["restore-blobs", "--in", stored], target);

    // The guide's unpack step, and the names of what came out.
    public static async Task<IReadOnlyList<string>> UnpackAsync(string archive, string into)
    {
        await using var stream = File.OpenRead(archive);
        await using var tar = new TarReader(stream);
        var names = new List<string>();
        while (await tar.GetNextEntryAsync() is { } entry)
        {
            var path = Path.GetFullPath(Path.Combine(into, entry.Name));
            path.ShouldStartWith(into);
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            await entry.ExtractToFileAsync(path, overwrite: false);
            names.Add(entry.Name);
        }

        return names;
    }

    // The restored row of the run that made the backup is closed by the package, and with the schedule switched off no
    // run follows, even days past the next scheduled time.
    public static async Task ShouldCloseTheRunAndStartNoneAsync(RestoreSeed.Server server, SqlCommandCounter commands)
    {
        var runs = server.Services.GetRequiredService<IBackupRunStore>();
        int Looks() => commands.Texts.Count(sql => sql.Contains("\"BackupSettings\"", StringComparison.Ordinal));
        async Task NextLookAsync()
        {
            var before = Looks();
            await Bounded.UntilAsync(
                () =>
                {
                    server.Clock.Advance(BackupScheduleService.PollInterval);
                    return Task.FromResult(Looks() > before);
                },
                "the schedule's next look");
        }

        server.Clock.Advance(TimeSpan.FromDays(2));
        await Bounded.UntilAsync(
            async () =>
            {
                server.Clock.Advance(BackupScheduleService.PollInterval);
                return (await runs.RecentAsync(5, default)).All(run => run.State != BackupRunState.Running);
            },
            "the restored run to be closed");
        for (var look = 0; look < 5; look++)
        {
            await NextLookAsync();
        }

        var only = (await runs.RecentAsync(5, default)).ShouldHaveSingleItem();
        only.State.ShouldBe(BackupRunState.Failed);
        only.Error.ShouldBe(AbandonedRuns.Error);
    }

    public static string Hash(byte[] bytes) => Convert.ToHexString(SHA256.HashData(bytes));

    public static async Task<JsonElement> JsonAsync(HttpResponseMessage response)
    {
        using (response)
        {
            var body = await response.Content.ReadAsStringAsync();
            response.IsSuccessStatusCode.ShouldBeTrue($"{response.RequestMessage?.RequestUri}: {response.StatusCode} {body}");
            return JsonDocument.Parse(body).RootElement.Clone();
        }
    }

    // The image's own command, as the guide runs it: the passphrase and the target's settings in the environment.
    private static async Task<string> CommandAsync(string[] arguments, Dictionary<string, string?> settings)
    {
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>(settings) { ["SLIDEWORKS_BACKUP_PASSPHRASE"] = PASSPHRASE })
            .Build();
        var output = new StringWriter();
        var error = new StringWriter();

        var exit = await RestoreCommands.RunAsync(
            arguments, new StringReader(""), output, error, configuration, Path.GetTempPath());

        exit.ShouldBe(0, error.ToString());
        return output.ToString();
    }
}

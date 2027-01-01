using System.Diagnostics;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using ShipLean.Backups;
using SlideWorks.WebApi.Features.Backups;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Backups.Files;

// What the image's own commands give back from an archive the app wrote.
[TestFixture]
public class RestoreCommandTests
{
    private static readonly string[] Keys = ["images/deck/one", "templates/template/two", "avatars/user/three", "page-files/four", "deck-files/deck/five"];

    private string _root = "";

    [SetUp]
    public void CreateRoot() => _root = Directory.CreateDirectory($"/tmp/slideworks-restore-{Guid.NewGuid():N}").FullName;

    [TearDown]
    public void DeleteRoot() => Directory.Delete(_root, recursive: true);

    [Test]
    public async Task Restore_WhenTheArchiveIsGiven_ShouldPutEveryFileBack()
    {
        using var host = new BackupHost();
        var files = await BackUpAsync(host);

        // A relative data folder is taken from the content root, as the app takes it.
        var (exit, output, error) = await RestoreAsync(host.Stored, new Dictionary<string, string?> { ["SLIDEWORKS_DATA_PATH"] = "restored" });

        exit.ShouldBe(0, error);
        output.ShouldContain($"Restored {Keys.Length}, skipped 0");
        var restored = Path.Combine(_root, "restored");
        output.ShouldStartWith($"Restoring into the blob store: File ({restored})");
        error.ShouldBeEmpty();
        var paths = Directory.EnumerateFiles(restored, "*", SearchOption.AllDirectories)
            .Select(path => Path.GetRelativePath(restored, path).Replace(Path.DirectorySeparatorChar, '/'));
        paths.ShouldBe(Keys, ignoreOrder: true);
        foreach (var key in Keys)
        {
            (await File.ReadAllBytesAsync(Path.Combine(restored, key))).ShouldBe(files[key]);
        }
    }

    [Test]
    public async Task Restore_WhenTheBlobTableIsMissing_ShouldCreateIt()
    {
        using var host = new BackupHost();
        var files = await BackUpAsync(host);
        var database = TestDb.CreateEmpty();
        try
        {
            var (exit, _, error) = await RestoreAsync(
                host.Stored, new Dictionary<string, string?> { [BlobStoreServices.DB_CONNECTION] = database });

            exit.ShouldBe(0, error);
            await using var store = new PostgresBlobStore(NpgsqlDataSource.Create(database));
            foreach (var key in Keys)
            {
                var blob = (await store.GetAsync(key, CancellationToken.None)).ShouldNotBeNull();
                await using var content = blob.Content;
                using var copy = new MemoryStream();
                await content.CopyToAsync(copy);
                copy.ToArray().ShouldBe(files[key]);
            }
        }
        finally
        {
            TestDb.Drop(database);
        }
    }

    [TestCase(BlobStoreServices.DB_CONNECTION, "Host=db.example;made-up-word=hidden-value")]
    [TestCase(BlobStoreServices.S3_CONNECTION, "bucket=example-uploads;serviceUrl=hidden-value")]
    [TestCase("SLIDEWORKS_DATA_PATH", "/proc/hidden-value")]
    public async Task Restore_WhenASettingIsBad_ShouldNameItAndNotItsValue(string setting, string value)
    {
        var (exit, _, error) = await RestoreAsync(_root, new Dictionary<string, string?> { [setting] = value });

        exit.ShouldBe(1);
        error.ShouldContain(setting);
        error.ShouldNotContain("hidden-value");
    }

    // The input is missing, so nothing connects to either store.
    [Test]
    public async Task Restore_WhenBothBlobSettingsAreSet_ShouldSayWhereItWritesAndWarnWithoutSecrets()
    {
        var (_, output, error) = await RestoreAsync(Path.Combine(_root, "missing"), new Dictionary<string, string?>
        {
            [BlobStoreServices.S3_CONNECTION] = "bucket=example-uploads;region=eu-west-1;accessKey=AKIAEXAMPLE;secretKey=hidden-value",
            [BlobStoreServices.DB_CONNECTION] = "Host=db.example;Password=hidden-value",
        });

        output.ShouldContain("Restoring into the blob store: S3 (bucket=example-uploads;");
        error.ShouldContain($"{BlobStoreServices.S3_CONNECTION} and {BlobStoreServices.DB_CONNECTION} are both set");
        (output + error).ShouldNotContain("hidden-value");
    }

    [Test]
    public async Task Restore_WhenTheFilesGoToPostgres_ShouldSayWhichDatabaseWithoutItsPasswords()
    {
        var (_, output, error) = await RestoreAsync(Path.Combine(_root, "missing"), new Dictionary<string, string?>
        {
            [BlobStoreServices.DB_CONNECTION] = "Host=db.example;Database=uploads;Password=hidden-value;SSL Password=hidden-value",
        });

        output.ShouldContain("Restoring into the blob store: Postgres (Host=db.example;Database=uploads)");
        (output + error).ShouldNotContain("hidden-value");
    }

    // The settings are ones the app refuses to start with: outside Development it needs a render token key.
    [Test]
    public async Task Command_WhenRun_ShouldNotStartTheApp()
    {
        var database = Path.Combine(_root, "slide-works.db");

        var app = await StartProcessAsync(database);
        var command = await StartProcessAsync(database, "decrypt-backup");

        app.Exit.ShouldNotBe(0);
        app.Exit.ShouldNotBe(2);
        command.Exit.ShouldBe(2, command.Error);
        command.Error.ShouldContain("decrypt-backup --in");
        command.Output.ShouldBeEmpty();
        File.Exists(database).ShouldBeFalse();
    }

    private async Task<(int Exit, string Output, string Error)> StartProcessAsync(string database, params string[] arguments)
    {
        var start = new ProcessStartInfo("dotnet")
        {
            WorkingDirectory = _root,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
        };
        start.ArgumentList.Add(Path.Combine(AppContext.BaseDirectory, "SlideWorks.WebApi.dll"));
        arguments.ToList().ForEach(start.ArgumentList.Add);
        foreach (var name in start.Environment.Keys.Where(name => name.StartsWith("SLIDEWORKS_", StringComparison.Ordinal)).ToList())
        {
            start.Environment.Remove(name);
        }

        start.Environment["ASPNETCORE_ENVIRONMENT"] = "Production";
        start.Environment["ASPNETCORE_HTTP_PORTS"] = "0";
        start.Environment["SLIDEWORKS_DB_PATH"] = database;
        start.Environment["SLIDEWORKS_DATA_PATH"] = Path.Combine(_root, "data");
        using var process = Process.Start(start)!;
        var output = process.StandardOutput.ReadToEndAsync();
        var error = process.StandardError.ReadToEndAsync();
        try
        {
            await Bounded.AwaitAsync(process.WaitForExitAsync(), "the process", TimeSpan.FromMinutes(1));
        }
        finally
        {
            if (!process.HasExited)
            {
                process.Kill(entireProcessTree: true);
            }
        }

        // The app's own refusal is not under test, and it may leave files behind.
        if (arguments.Length == 0 && File.Exists(database))
        {
            File.Delete(database);
        }

        return (process.ExitCode, await output, await error);
    }

    private static async Task<Dictionary<string, byte[]>> BackUpAsync(BackupHost host)
    {
        var blobs = host.Services.GetRequiredService<IBlobStore>();
        var files = new Dictionary<string, byte[]>();
        foreach (var (key, index) in Keys.Select((key, index) => (key, index)))
        {
            // Larger than a copy buffer, and not valid text.
            var bytes = new byte[100_000 * (index + 1)];
            new Random(index).NextBytes(bytes);
            files[key] = bytes;
            await blobs.PutAsync(key, new MemoryStream(bytes), "image/png", CancellationToken.None);
        }

        var run = await host.RunAsync();

        run.Error.ShouldBeNull();
        run.State.ShouldBe(BackupRunState.Succeeded);
        (run.FilesCopied, run.FilesMissing).ShouldBe((Keys.Length, 0));
        return files;
    }

    private async Task<(int Exit, string Output, string Error)> RestoreAsync(string input, Dictionary<string, string?> settings)
    {
        settings["SLIDEWORKS_BACKUP_PASSPHRASE"] = BackupHost.PASSPHRASE;
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(settings).Build();
        var output = new StringWriter();
        var error = new StringWriter();

        var exit = await RestoreCommands.RunAsync(
            ["restore-blobs", "--in", input], new StringReader(""), output, error, configuration, _root);

        return (exit, output.ToString(), error.ToString());
    }
}

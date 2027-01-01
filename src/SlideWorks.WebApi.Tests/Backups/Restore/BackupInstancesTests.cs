using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using ShipLean.Backups;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.ApiOnly;
using SlideWorks.WebApi.Tests.Support.Storage;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.Backups.Restore;

// Two pods with one database: the run log and the lock let only one of them back up at a time.
[TestFixture]
[CancelAfter(180000)]
public class BackupInstancesTests
{
    private const string RUN = $"{RestoreSeed.ROUTE}/run";

    private readonly List<string> _folders = [];

    [TearDown]
    public void DeleteFolders()
    {
        _folders.ForEach(folder => Directory.Delete(folder, recursive: true));
        _folders.Clear();
    }

    [Test]
    public async Task Run_WhenTwoInstancesStartAtOnce_ShouldMakeOneBackup()
    {
        // The copy waits, so the run that started first is still going when the other instance is asked.
        var release = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var destination = RestoreSeed.NewFolder();
        _folders.Add(destination);
        await using var pods = await TwoInstances.StartAsync(
            new FakeTimeProvider(TimeProvider.System.GetUtcNow()),
            configureServices: services => Hold(services, release.Task),
            hostConfig: () =>
            {
                var settings = PgTools.Settings();
                _folders.Add(settings[PgTools.TEMP_SETTING]!);
                return settings;
            });
        using var a = pods.A.ClientFor(TestUser.Ada);
        using var b = pods.B.ClientFor(TestUser.Ada);
        await RestoreSeed.JsonAsync(await a.PutAsJsonAsync(RestoreSeed.ROUTE, RestoreSeed.Settings(destination, enabled: false)));

        HttpResponseMessage[] answers;
        try
        {
            answers = await Task.WhenAll(a.PostAsync(RUN, null), b.PostAsync(RUN, null));
        }
        finally
        {
            release.SetResult();
        }

        answers.Select(answer => answer.StatusCode).ShouldBe([HttpStatusCode.OK, HttpStatusCode.Conflict], ignoreOrder: true);
        var refused = answers.Single(answer => answer.StatusCode == HttpStatusCode.Conflict);
        (await refused.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("error").GetString().ShouldBe("A backup is already running.");
        var run = await RestoreSeed.FinishedRunAsync(b);
        run.GetProperty("result").GetString().ShouldBe("done", run.GetProperty("message").GetString());
        (await a.GetFromJsonAsync<JsonElement>(RestoreSeed.ROUTE)).GetProperty("runs").GetArrayLength().ShouldBe(1);
        RestoreSeed.StoredIn(destination).ShouldNotBeNull();
    }

    private static void Hold(IServiceCollection services, Task release)
    {
        var real = services.Single(descriptor => descriptor.ServiceType == typeof(IBackupDatabase));
        services.Remove(real);
        services.AddSingleton<IBackupDatabase>(
            provider => new HeldCopy((IBackupDatabase)real.ImplementationFactory!(provider), release));
    }

    private sealed class HeldCopy(IBackupDatabase inner, Task release) : IBackupDatabase
    {
        public string Extension => inner.Extension;

        public async Task CopyAsync(Stream output, CancellationToken cancellationToken)
        {
            await Bounded.AwaitAsync(release, "the test to let the copy go", TimeSpan.FromMinutes(1));
            await inner.CopyAsync(output, cancellationToken);
        }
    }
}

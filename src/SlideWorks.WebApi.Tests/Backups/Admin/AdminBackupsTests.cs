using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ShipLean.Backups;
using SlideWorks.Core;
using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Features.Backups;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.Backups.Admin;

// GET /api/admin/backups and POST /api/admin/backups/schedule: each state in its exact words, and the runs.
[TestFixture]
public class AdminBackupsTests : AdminBackupsFixture
{
    private const string LOCKED = "SlideWorks can't read the saved passphrase, because its sign-in keys have changed.";

    [Test]
    public async Task View_WhenNothingIsSaved_ShouldSayNotSetUp()
    {
        (await StatusAsync()).ShouldBe(("notSetUp", "Nothing is backed up yet. Choose a destination and a passphrase, then save.", false));
        var view = await ViewAsync();
        view.GetProperty("settings").ValueKind.ShouldBe(JsonValueKind.Null);
        view.GetProperty("schedule").GetProperty("cron").GetString().ShouldBe("0 2 * * *");
        view.GetProperty("runs").GetArrayLength().ShouldBe(0);
        view.GetProperty("regions").EnumerateArray()
            .ShouldContain(r => r.GetProperty("code").GetString() == "eu-west-1" && r.GetProperty("name").GetString() == "Europe (Ireland)");
        var names = view.GetProperty("regions").EnumerateArray().Select(r => r.GetProperty("name").GetString()!).ToList();
        names.ShouldBe(names.OrderBy(n => n, StringComparer.Ordinal));
    }

    [Test]
    public async Task View_WhenTheKeysAreLostAndASecretKeyIsSaved_ShouldSayToTypeBoth()
    {
        await SaveSettingsAsync(secretKey: SECRET_KEY);
        await LoseTheKeysAsync();

        (await StatusAsync()).ShouldBe(("locked", $"{LOCKED} Type the passphrase and the secret key again and save. No backup runs until then.", false));
    }

    [Test]
    public async Task View_WhenTheKeysAreLost_ShouldSayToTypeThePassphrase()
    {
        await SaveSettingsAsync();
        await AddRunAsync(BackupRunState.Failed, TimeSpan.FromHours(1), error: "The folder could not be written to.");
        await LoseTheKeysAsync();

        (await StatusAsync()).ShouldBe(("locked", $"{LOCKED} Type it again and save. No backup runs until then.", false));
    }

    [Test]
    public async Task View_WhenARunHoldsTheLock_ShouldSayWhoStartedIt()
    {
        var admin = await AdminIdAsync();
        await SaveSettingsAsync();
        await LoseTheKeysAsync();
        await AddRunAsync(BackupRunState.Running, TimeSpan.FromMinutes(2), admin.ToString(), bytes: 5_000);
        await using var lease = await Factory.Services.GetRequiredService<IBackupLock>().TryTakeAsync(default);

        (await StatusAsync()).ShouldBe(("running", "Started 2 min ago by Ada Brooks.", false));

        var run = (await ViewAsync()).GetProperty("runs")[0];
        run.GetProperty("result").GetString().ShouldBe("running");
        run.GetProperty("took").ValueKind.ShouldBe(JsonValueKind.Null);
        run.GetProperty("size").ValueKind.ShouldBe(JsonValueKind.Null);
        run.GetProperty("message").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public async Task View_WhenAScheduledRunHoldsTheLock_ShouldNameNobody()
    {
        await SaveSettingsAsync();
        await AddRunAsync(BackupRunState.Running, TimeSpan.Zero);
        await using var lease = await Factory.Services.GetRequiredService<IBackupLock>().TryTakeAsync(default);

        (await StatusAsync()).ShouldBe(("running", "Started just now.", false));
    }

    [TestCase(true)]
    [TestCase(false)]
    public async Task View_WhenTheLastRunFailed_ShouldSayWhyAndTheLastSuccess(bool enabled)
    {
        await SaveSettingsAsync(enabled);
        await AddRunAsync(BackupRunState.Succeeded, TimeSpan.FromHours(30));
        await AddRunAsync(BackupRunState.Failed, TimeSpan.FromHours(2), error: "The folder could not be written to.");

        (await StatusAsync()).ShouldBe(("failing", "The folder could not be written to. Last success yesterday.", true));
    }

    [Test]
    public async Task View_WhenNoRunEverSucceeded_ShouldLeaveTheLastSuccessOut()
    {
        await SaveSettingsAsync();
        await AddRunAsync(BackupRunState.Failed, TimeSpan.FromHours(2), error: "The folder could not be written to.");

        (await StatusAsync()).ShouldBe(("failing", "The folder could not be written to.", true));
    }

    [Test]
    public async Task View_WhenARunDiedWithItsProcess_ShouldCallItFailed()
    {
        await SaveSettingsAsync();
        await AddRunAsync(BackupRunState.Running, TimeSpan.FromHours(2));

        (await StatusAsync()).ShouldBe(("failing", "The backup stopped before it finished.", true));

        var run = (await ViewAsync()).GetProperty("runs")[0];
        run.GetProperty("result").GetString().ShouldBe("failed");
        run.GetProperty("message").GetString().ShouldBe("The backup stopped before it finished.");
        run.GetProperty("took").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [TestCase(false, "A scheduled backup did not run.")]
    [TestCase(true, "A scheduled backup did not run. Last success 2 days ago.")]
    public async Task View_WhenAnOccurrenceWentBy_ShouldSayOverdue(bool succeededBefore, string detail)
    {
        await SaveSettingsAsync();
        if (succeededBefore)
        {
            await AddRunAsync(BackupRunState.Succeeded, TimeSpan.FromHours(1));
        }

        Clock.Advance(TimeSpan.FromHours(48));

        (await StatusAsync()).ShouldBe(("overdue", detail, true));
    }

    [TestCase(true, "First backup tomorrow at 09:00, or back up now.")]
    [TestCase(false, "The schedule is off. Nothing is backed up until you press Back up now.")]
    public async Task View_WhenNothingHasRun_ShouldSayNeverRun(bool enabled, string detail)
    {
        await SaveSettingsAsync(enabled);

        (await StatusAsync()).ShouldBe(("neverRun", detail, true));
    }

    [TestCase(true, 0, "Last backup 7 h ago. Next one tomorrow at 09:00.")]
    [TestCase(false, 0, "Last backup 7 h ago. The schedule is off.")]
    [TestCase(true, 1, "Last backup 7 h ago, with 1 uploaded file missing. Next one tomorrow at 09:00.")]
    [TestCase(false, 1, "Last backup 7 h ago, with 1 uploaded file missing. The schedule is off.")]
    [TestCase(true, 3, "Last backup 7 h ago, with 3 uploaded files missing. Next one tomorrow at 09:00.")]
    [TestCase(false, 3, "Last backup 7 h ago, with 3 uploaded files missing. The schedule is off.")]
    public async Task View_WhenTheLastRunSucceeded_ShouldSayOk(bool enabled, int missing, string detail)
    {
        await SaveSettingsAsync(enabled);
        await AddRunAsync(BackupRunState.Succeeded, TimeSpan.FromHours(7), missing: missing);

        (await StatusAsync()).ShouldBe(("ok", detail, true));
    }

    // The run is read as running, then finishes before the lock is asked for.
    [Test]
    public async Task View_WhenARunFinishesWhileItIsRead_ShouldNotCallItDead()
    {
        await SaveSettingsAsync();
        await AddRunAsync(BackupRunState.Running, TimeSpan.FromMinutes(1));
        FinishingLock.OnAsked = () => WithDbAsync(db => db.BackupRuns
            .ExecuteUpdateAsync(set => set.SetProperty(r => r.State, BackupRunState.Succeeded)));

        var view = await ViewAsync();

        view.GetProperty("state").GetString().ShouldBe("ok");
        view.GetProperty("runs")[0].GetProperty("result").GetString().ShouldBe("done");
    }

    // The run that was read finishes and another instance starts one, both before the runs are read again.
    [Test]
    public async Task View_WhenAnotherRunStartsWhileItIsRead_ShouldCallThatOneRunning()
    {
        await SaveSettingsAsync();
        await AddRunAsync(BackupRunState.Running, TimeSpan.FromMinutes(5));
        IBackupLease? lease = null;
        var asked = 0;
        FinishingLock.OnAsked = async () =>
        {
            if (++asked == 1)
            {
                await WithDbAsync(db => db.BackupRuns
                    .ExecuteUpdateAsync(set => set.SetProperty(r => r.State, BackupRunState.Succeeded)));
                await AddRunAsync(BackupRunState.Running, TimeSpan.Zero);
            }
            else
            {
                lease = await Factory.Services.GetRequiredService<IBackupLock>().TryTakeAsync(default);
            }
        };

        var view = await ViewAsync();

        view.GetProperty("state").GetString().ShouldBe("running");
        view.GetProperty("runs")[0].GetProperty("result").GetString().ShouldBe("running");
        view.GetProperty("runs")[1].GetProperty("result").GetString().ShouldBe("done");
        await lease!.DisposeAsync();
    }

    [TearDown]
    public void ForgetTheLock() => FinishingLock.OnAsked = null;

    [TestCase(true)]
    [TestCase(false)]
    public async Task View_WhenWhoStartedARunIsGone_ShouldNameNobody(bool rejected)
    {
        var admin = await AdminIdAsync();
        var gone = Guid.NewGuid();
        if (rejected)
        {
            await WithDbAsync(db =>
            {
                db.Users.Add(new User
                {
                    Id = gone,
                    Email = "alex@team.example",
                    Name = "Alex Chen",
                    Access = UserAccess.Rejected,
                    CreatedAt = Clock.GetUtcNow(),
                });
                return db.SaveChangesAsync();
            });
        }

        await SaveSettingsAsync();
        await AddRunAsync(BackupRunState.Succeeded, TimeSpan.FromHours(3), admin.ToString());
        await AddRunAsync(BackupRunState.Succeeded, TimeSpan.FromHours(2), gone.ToString());

        var runs = (await ViewAsync()).GetProperty("runs");

        runs[1].GetProperty("by").GetString().ShouldBe("Ada Brooks");
        runs[0].GetProperty("by").ValueKind.ShouldBe(JsonValueKind.Null);
        runs[0].GetProperty("scheduled").GetBoolean().ShouldBeFalse();
    }

    [Test]
    public async Task View_WhenRead_ShouldMatchItsSample()
    {
        var admin = await AdminIdAsync();
        await SaveSettingsAsync(secretKey: SECRET_KEY);
        await AddRunAsync(BackupRunState.Succeeded, TimeSpan.FromDays(9), bytes: 45_000_000, copied: 301, pruned: true);
        await AddRunAsync(BackupRunState.Succeeded, TimeSpan.FromDays(2), admin.ToString(), bytes: 47_000_000, copied: 310, missing: 1);
        await AddRunAsync(BackupRunState.Failed, TimeSpan.FromDays(1), error: "The upload failed: the bucket refused it.");
        await AddRunAsync(BackupRunState.Succeeded, TimeSpan.FromHours(7), bytes: 1_240_000_000, copied: 0);

        var view = await ViewAsync();

        JsonShape.AssertMatches(view, "admin-backups.json", ScreenShapes.AdminBackups);
        var runs = view.GetProperty("runs");
        runs.GetArrayLength().ShouldBe(4);
        runs[0].GetProperty("at").GetString().ShouldBe("7 h ago");
        runs[0].GetProperty("took").GetString().ShouldBe("12 s");
        runs[0].GetProperty("size").GetString().ShouldBe("1.2 GB");
        runs[0].GetProperty("files").GetString().ShouldBe("0");
        runs[0].GetProperty("scheduled").GetBoolean().ShouldBeTrue();
        runs[1].GetProperty("at").GetString().ShouldBe("Yesterday");
        runs[1].GetProperty("size").ValueKind.ShouldBe(JsonValueKind.Null);
        runs[2].GetProperty("files").GetString().ShouldBe("310, 1 missing");
        runs[2].GetProperty("size").GetString().ShouldBe("47 MB");
        runs[3].GetProperty("deleted").GetBoolean().ShouldBeTrue();
        var settings = view.GetProperty("settings");
        settings.GetProperty("saved").GetString().ShouldBe("just now");
        settings.GetProperty("passphrase").GetProperty("number").GetInt32().ShouldBe(1);
        settings.GetProperty("destination").GetProperty("s3").GetProperty("hasSecretKey").GetBoolean().ShouldBeTrue();
        var next = view.GetProperty("schedule").GetProperty("next");
        next.GetArrayLength().ShouldBe(3);
        next[0].GetString().ShouldBe("tomorrow at 09:00");
        next[1].GetString().ShouldBe(DisplayDate.Format(Clock.GetUtcNow().AddHours(47)));
    }

    [Test]
    public async Task View_WhenThereAreMoreRuns_ShouldShowTheNewestTwenty()
    {
        await SaveSettingsAsync();
        for (var hour = 1; hour <= 21; hour++)
        {
            await AddRunAsync(BackupRunState.Succeeded, TimeSpan.FromHours(hour));
        }

        var runs = (await ViewAsync()).GetProperty("runs");

        runs.GetArrayLength().ShouldBe(20);
        runs[0].GetProperty("at").GetString().ShouldBe("1 h ago");
    }

    [Test]
    public async Task Schedule_WhenGoodOrBad_ShouldSayItInWords()
    {
        var good = await JsonAsync(await Admin.PostAsJsonAsync($"{ROUTE}/schedule", new { cron = DAILY }));
        var bad = await JsonAsync(await Admin.PostAsJsonAsync($"{ROUTE}/schedule", new { cron = "0 * * *" }));
        var often = await JsonAsync(await Admin.PostAsJsonAsync($"{ROUTE}/schedule", new { cron = "*/5 * * * *" }));
        var empty = await JsonAsync(await Admin.PostAsync($"{ROUTE}/schedule", null));

        good.GetProperty("text").GetString().ShouldBe("At 09:00");
        good.GetProperty("error").ValueKind.ShouldBe(JsonValueKind.Null);
        good.GetProperty("next")[0].GetString().ShouldBe("tomorrow at 09:00");
        bad.GetProperty("error").GetString().ShouldBe("Enter 5 fields: minute, hour, day of month, month and day of week.");
        bad.GetProperty("text").ValueKind.ShouldBe(JsonValueKind.Null);
        bad.GetProperty("next").GetArrayLength().ShouldBe(0);
        often.GetProperty("error").GetString().ShouldBe("Runs must be at least 1 hour apart.");
        often.GetProperty("next").GetArrayLength().ShouldBe(0);
        empty.GetProperty("cron").GetString().ShouldBe("");
        empty.GetProperty("error").GetString().ShouldBe("Enter 5 fields: minute, hour, day of month, month and day of week.");
    }

    [TestCase(0, "0 B")]
    [TestCase(999, "999 B")]
    [TestCase(48_000_000, "48 MB")]
    [TestCase(999_999, "1 MB")]
    [TestCase(1_200_000_000, "1.2 GB")]
    public void Size_WhenWorded_ShouldUseDecimalUnits(long bytes, string words)
    {
        BackupSize.Of(bytes).ShouldBe(words);
    }

    [TestCase(12, "12 s")]
    [TestCase(200, "3 min")]
    [TestCase(3_900, "1 h 5 min")]
    [TestCase(7_200, "2 h")]
    public void Took_WhenWorded_ShouldUseTheLargestUnits(int seconds, string words)
    {
        BackupStatusWords.Took(TimeSpan.FromSeconds(seconds)).ShouldBe(words);
    }

    [TestCase(BackupFilesPlace.Archive, true, "Each backup holds the database, the sign-in keys and every uploaded file.")]
    [TestCase(BackupFilesPlace.Database, true, "Uploaded files are in the same database, so every backup has them.")]
    [TestCase(BackupFilesPlace.S3, false, "Uploaded files are in S3 and are not in these backups. Turn on versioning for that bucket.")]
    public void Files_WhenElsewhere_ShouldSayWhetherTheyAreIn(BackupFilesPlace place, bool included, string note)
    {
        BackupStatusWords.Files(place).ShouldBe(new BackupFilesView(included, note));
    }

    protected override void Configure(IServiceCollection services) => FinishingLock.Wrap(services);
}

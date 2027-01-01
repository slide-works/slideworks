using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Backups;
using SlideWorks.WebApi.Tests.Support.Storage;

namespace SlideWorks.WebApi.Tests.Backups.Admin;

// PUT /api/admin/backups: what it keeps, and each sentence it refuses with.
[TestFixture]
public class AdminBackupsSaveTests : AdminBackupsFixture
{
    private const string CHOOSE = "Choose where backups go: an S3 bucket or a folder.";

    private const string SEND = "Send enabled, cron and keep with every save.";

    private Task<HttpResponseMessage> PutAsync(object body) => Admin.PutAsJsonAsync(ROUTE, body);

    private async Task<SavedBackupSettings?> SavedAsync() =>
        await Factory.Services.GetRequiredService<IBackupSettings>().ReadAsync(default);

    [TestCase("")]
    [TestCase("null")]
    [TestCase("{}")]
    [TestCase("""{"destination":{"provider":"ftp"}}""")]
    [TestCase("""{"destination":{"provider":"s3"}}""")]
    [TestCase("""{"destination":{"provider":"folder"}}""")]
    public async Task Save_WhenNoDestinationIsChosen_ShouldSayToChoose(string body)
    {
        using var content = body.Length == 0 ? null : new StringContent(body, Encoding.UTF8, "application/json");

        (await RefusalAsync(await Admin.PutAsync(ROUTE, content)))
            .ShouldBe((HttpStatusCode.BadRequest, CHOOSE));
        (await RefusalAsync(await Admin.PostAsync($"{ROUTE}/test", content)))
            .ShouldBe((HttpStatusCode.BadRequest, CHOOSE));
    }

    [TestCase("{")]
    [TestCase("""{"keep":"many"}""")]
    public async Task Save_WhenTheBodyIsNotWhatItShouldBe_ShouldSayItInTheAppsWords(string body)
    {
        using var content = new StringContent(body, Encoding.UTF8, "application/json");

        (await RefusalAsync(await Admin.PutAsync(ROUTE, content)))
            .ShouldBe((HttpStatusCode.BadRequest, "body: expected JSON"));
    }

    [Test]
    public async Task Save_WhenTheDestinationIsBad_ShouldSaveNothing()
    {
        (await RefusalAsync(await PutAsync(Settings(FolderDestination("relative/folder")))))
            .ShouldBe((HttpStatusCode.BadRequest, "Enter the full path of the folder, starting from the root."));
        (await RefusalAsync(await PutAsync(Settings(new { provider = "s3", s3 = new { } }))))
            .ShouldBe((HttpStatusCode.BadRequest, "Enter the bucket name."));

        (await SavedAsync()).ShouldBeNull();
    }

    [TestCase(null, "0 9 * * *", 14)]
    [TestCase(true, null, 14)]
    [TestCase(true, "0 9 * * *", null)]
    public async Task Save_WhenSomethingIsMissing_ShouldAskForAllThree(bool? enabled, string? cron, int? keep)
    {
        var body = new { enabled, destination = FolderDestination(NewFolder()), cron, keep, passphrase = PASSPHRASE };

        (await RefusalAsync(await PutAsync(body)))
            .ShouldBe((HttpStatusCode.BadRequest, SEND));
        (await SavedAsync()).ShouldBeNull();
    }

    [TestCase("0 * * *", 14, PASSPHRASE, "Enter 5 fields: minute, hour, day of month, month and day of week.")]
    [TestCase(DAILY, 0, PASSPHRASE, "Keep between 1 and 365 backups.")]
    [TestCase(DAILY, 14, "short", "The passphrase must be 12 to 256 characters.")]
    [TestCase(DAILY, 14, null, "Set a passphrase: every backup is encrypted with it.")]
    public async Task Save_WhenARuleRefuses_ShouldSaySoAndSaveNothing(string cron, int keep, string? passphrase, string error)
    {
        var body = new { enabled = true, destination = FolderDestination(NewFolder()), cron, keep, passphrase };

        (await RefusalAsync(await PutAsync(body)))
            .ShouldBe((HttpStatusCode.BadRequest, error));
        (await SavedAsync()).ShouldBeNull();
    }

    [Test]
    public async Task Save_WhenThePrefixHasNoSlash_ShouldSaveItWithOne()
    {
        var view = await JsonAsync(await PutAsync(Settings(S3Destination(prefix: "nightly"))));

        view.GetProperty("settings").GetProperty("destination").GetProperty("s3").GetProperty("prefix").GetString()
            .ShouldBe("nightly/");
    }

    [Test]
    public async Task Save_WhenTheSecretIsLeftOut_ShouldKeepIt()
    {
        var bucket = await S3Server.NewBucketAsync();
        object Destination(string? secretKey) => S3Destination(
            bucket.Bucket, accessKeyId: bucket.AccessKey, secretKey: secretKey, endpointUrl: bucket.ServiceUrl!.ToString());
        async Task<bool> TestsOkAsync(string? secretKey) =>
            (await JsonAsync(await Admin.PostAsJsonAsync($"{ROUTE}/test", Destination(secretKey)))).GetProperty("ok").GetBoolean();
        await JsonAsync(await PutAsync(Settings(Destination(bucket.SecretKey))));

        await JsonAsync(await PutAsync(Settings(Destination(null), passphrase: null)));

        (await TestsOkAsync(null)).ShouldBeTrue();
        // The test can tell a wrong key from the saved one.
        (await TestsOkAsync("made-up-wrong-key")).ShouldBeFalse();
        (await SavedAsync())!.PassphraseGeneration.ShouldBe(1);
    }

    [Test]
    public async Task Save_WhenAnAccessKeyIdHasNoSecretKey_ShouldAskForIt()
    {
        var destination = S3Destination(secretKey: null);

        (await RefusalAsync(await PutAsync(Settings(destination))))
            .ShouldBe((HttpStatusCode.BadRequest, "Enter the secret key that goes with this access key ID."));
        (await RefusalAsync(await Admin.PostAsJsonAsync($"{ROUTE}/test", destination)))
            .ShouldBe((HttpStatusCode.BadRequest, "Enter the secret key that goes with this access key ID."));
    }

    [Test]
    public async Task Save_WhenLockedAndTheSecretKeyIsLeftOut_ShouldAskForItAgain()
    {
        await SaveSettingsAsync(secretKey: SECRET_KEY);
        await LoseTheKeysAsync();
        var destination = S3Destination(secretKey: null);

        (await RefusalAsync(await PutAsync(Settings(destination))))
            .ShouldBe((HttpStatusCode.BadRequest, "Type the secret key again: the saved one can't be read."));
        (await RefusalAsync(await Admin.PostAsJsonAsync($"{ROUTE}/test", destination)))
            .ShouldBe((HttpStatusCode.BadRequest, "Type the secret key again: the saved one can't be read."));
    }

    [Test]
    public async Task Save_WhenLockedAndNoPassphraseIsSent_ShouldAskForOne()
    {
        await SaveSettingsAsync();
        await LoseTheKeysAsync();

        (await RefusalAsync(await PutAsync(Settings(FolderDestination(NewFolder()), passphrase: null))))
            .ShouldBe((HttpStatusCode.BadRequest, "Set a passphrase: every backup is encrypted with it."));
    }

    [Test]
    public async Task Save_WhenLockedWithANewPassphrase_ShouldUnlockAtTheNextGeneration()
    {
        await SaveSettingsAsync();
        await LoseTheKeysAsync();
        var folder = NewFolder();

        var view = await JsonAsync(await PutAsync(Settings(FolderDestination(folder))));

        view.GetProperty("state").GetString().ShouldBe("neverRun");
        var settings = view.GetProperty("settings");
        settings.GetProperty("passphrase").GetProperty("number").GetInt32().ShouldBe(2);
        settings.GetProperty("destination").GetProperty("folder").GetProperty("path").GetString().ShouldBe(folder);
        settings.GetProperty("destination").GetProperty("s3").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public async Task Read_WhenSaved_ShouldNeverHoldASecret()
    {
        var saved = await PutAsync(Settings(S3Destination()));
        var read = await Admin.GetAsync(ROUTE);

        foreach (var response in new[] { saved, read })
        {
            var body = await response.Content.ReadAsStringAsync();
            response.IsSuccessStatusCode.ShouldBeTrue(body);
            // The search looks at a body that has the settings in it.
            body.ShouldContain("AKIAEXAMPLE");
            body.ShouldNotContain(SECRET_KEY);
            body.ShouldNotContain(PASSPHRASE);
        }
    }
}

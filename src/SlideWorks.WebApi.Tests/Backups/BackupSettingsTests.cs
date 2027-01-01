using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using ShipLean.Backups;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Backups;

namespace SlideWorks.WebApi.Tests.Backups;

[TestFixture]
public class BackupSettingsTests : ApiTestFixture
{
    private const string PASSPHRASE = "made-up passphrase one";
    private const string SECRET_KEY = "made-up-secret-key";
    private const string CRON = "0 2 * * *";

    private IBackupSettings Settings => Factory.Services.GetRequiredService<IBackupSettings>();

    // Every test starts with nothing saved.
    [SetUp]
    public async Task ClearSettings()
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<AppDbContext>().BackupSettings.ExecuteDeleteAsync();
    }

    [Test]
    public async Task Save_WhenThePassphraseIsNew_ShouldStartTheNextGeneration()
    {
        await SaveAsync(S3(SECRET_KEY), PASSPHRASE);
        var first = (await ReadAsync())!;
        Clock.Advance(TimeSpan.FromDays(1));

        await SaveAsync(S3(null), null);
        var kept = (await ReadAsync())!;
        await SaveAsync(S3(null), "made-up passphrase two");
        var changed = (await ReadAsync())!;

        first.PassphraseGeneration.ShouldBe(1);
        kept.PassphraseGeneration.ShouldBe(1);
        kept.Passphrase.ShouldBe(PASSPHRASE);
        kept.PassphraseSetAt.ShouldBe(first.PassphraseSetAt);
        kept.UpdatedAt.ShouldBe(first.UpdatedAt + TimeSpan.FromDays(1));
        changed.PassphraseGeneration.ShouldBe(2);
        changed.Passphrase.ShouldBe("made-up passphrase two");
        changed.PassphraseSetAt.ShouldBe(kept.UpdatedAt);
    }

    [Test]
    public async Task Save_WhenTheSecretKeyIsNull_ShouldKeepTheSavedOne()
    {
        await SaveAsync(S3(SECRET_KEY), PASSPHRASE);

        await SaveAsync(S3(null), null);
        var kept = (await ReadAsync())!;
        await SaveAsync(S3(""), null);
        var cleared = (await ReadAsync())!;

        kept.Destination.S3!.SecretKey.ShouldBe(SECRET_KEY);
        kept.HasSecretKey.ShouldBeTrue();
        cleared.Destination.S3!.SecretKey.ShouldBeNull();
        cleared.HasSecretKey.ShouldBeFalse();
        cleared.SecretsReadable.ShouldBeTrue();
    }

    [Test]
    public async Task Save_WhenThereIsNoAccessKeyId_ShouldClearTheSecretKey()
    {
        await SaveAsync(S3(SECRET_KEY), PASSPHRASE);

        await SaveAsync(S3("another-made-up-key", accessKeyId: null), null);
        var saved = (await ReadAsync())!;

        saved.Destination.S3!.AccessKeyId.ShouldBeNull();
        saved.Destination.S3.SecretKey.ShouldBeNull();
        saved.HasSecretKey.ShouldBeFalse();
    }

    [Test]
    public async Task Save_WhenTheProviderChanges_ShouldClearTheOtherOnesSettings()
    {
        await SaveAsync(S3(SECRET_KEY), PASSPHRASE);

        await SaveAsync(new BackupDestinationConfig("folder", null, new FolderDestinationConfig("/mnt/share/slideworks")), null);
        var saved = (await ReadAsync())!;

        saved.Destination.ShouldBe(new BackupDestinationConfig("folder", null, new FolderDestinationConfig("/mnt/share/slideworks")));
        saved.HasSecretKey.ShouldBeFalse();
        saved.Passphrase.ShouldBe(PASSPHRASE);
    }

    [Test]
    public async Task Save_WhenRead_ShouldHoldNoSecretInTheTable()
    {
        await SaveAsync(S3(SECRET_KEY), PASSPHRASE);

        await using var scope = Factory.Services.CreateAsyncScope();
        var row = await scope.ServiceProvider.GetRequiredService<AppDbContext>().BackupSettings.AsNoTracking().SingleAsync();
        var saved = (await ReadAsync())!;

        saved.Passphrase.ShouldBe(PASSPHRASE);
        saved.Destination.S3!.SecretKey.ShouldBe(SECRET_KEY);
        row.Passphrase.ShouldNotBeNullOrEmpty();
        row.Passphrase.ShouldNotContain(PASSPHRASE);
        row.S3SecretKey.ShouldNotBeNull().ShouldNotContain(SECRET_KEY);
        saved.ToString().ShouldContain("example-backups");
        saved.ToString().ShouldNotContain(PASSPHRASE);
        saved.ToString().ShouldNotContain(SECRET_KEY);
    }

    [Test]
    public async Task Save_WhenTheFirstSaveHasNoPassphrase_ShouldRefuseAndSaveNothing()
    {
        var refused = await Should.ThrowAsync<InvalidOperationException>(() => SaveAsync(S3(SECRET_KEY), null));

        refused.Message.ShouldNotContain(SECRET_KEY);
        (await ReadAsync()).ShouldBeNull();
    }

    [Test]
    public async Task Save_WhenTwoFirstSavesRunAtOnce_ShouldMakeOneRow()
    {
        await Task.WhenAll(
            Task.Run(() => SaveAsync(S3(SECRET_KEY), PASSPHRASE)),
            Task.Run(() => SaveAsync(S3(SECRET_KEY), "made-up passphrase two")));

        var saved = (await ReadAsync())!;

        saved.PassphraseGeneration.ShouldBe(2);
        await using var scope = Factory.Services.CreateAsyncScope();
        (await scope.ServiceProvider.GetRequiredService<AppDbContext>().BackupSettings.CountAsync()).ShouldBe(1);
    }

    [Test]
    public async Task Read_WhenTheKeysAreGone_ShouldSaySecretsAreNotReadable()
    {
        await SaveAsync(S3(SECRET_KEY), PASSPHRASE);
        (await Factory.Services.GetRequiredService<IBackupConfigReader>().ReadAsync(default)).ShouldNotBeNull().IncludeFiles.ShouldBeTrue();
        // The same database on a host whose keys never protected anything.
        await using var otherKeys = Factory.WithWebHostBuilder(builder => builder.ConfigureTestServices(
            services => services.AddSingleton<IDataProtectionProvider>(new EphemeralDataProtectionProvider())));

        var saved = (await otherKeys.Services.GetRequiredService<IBackupSettings>().ReadAsync(default)).ShouldNotBeNull();

        saved.SecretsReadable.ShouldBeFalse();
        saved.Passphrase.ShouldBeNull();
        saved.Destination.S3!.SecretKey.ShouldBeNull();
        saved.HasSecretKey.ShouldBeTrue();
        (await otherKeys.Services.GetRequiredService<IBackupConfigReader>().ReadAsync(default)).ShouldBeNull();
    }

    private static BackupDestinationConfig S3(string? secretKey, string? accessKeyId = "AKIAEXAMPLE") =>
        new("s3", new S3DestinationConfig("eu-west-1", null, "example-backups", "slideworks/", false, accessKeyId, secretKey));

    // Saved with the schedule off, so no run starts however far a test moves the clock.
    private Task SaveAsync(BackupDestinationConfig destination, string? newPassphrase) =>
        Settings.SaveAsync(false, destination, CRON, 14, newPassphrase, default);

    private Task<SavedBackupSettings?> ReadAsync() => Settings.ReadAsync(default);
}

namespace SlideWorks.AcceptanceTests.Pages;

// The admin's backups page at /admin/backups, inside the signed-in shell. One member for every test id in
// src/SlideWorks.Client/src/admin/backups/testIds.ts (ADMIN_BACKUPS_TEST_IDS); add one there and here together.
public sealed class AdminBackupsPage(IPage page)
{
    public const string PATH = "/admin/backups";

    public ILocator Page => page.GetByTestId("admin-backups-page");

    public ILocator Loading => page.GetByTestId("admin-backups-loading");

    public ILocator Failed => page.GetByTestId("admin-backups-failed");

    public ILocator Card => page.GetByTestId("admin-backups-card");

    public ILocator Pill => page.GetByTestId("admin-backups-pill");

    public ILocator Detail => page.GetByTestId("admin-backups-detail");

    public ILocator FilesNote => page.GetByTestId("admin-backups-files-note");

    public ILocator SaveFirst => page.GetByTestId("admin-backups-save-first");

    public ILocator UsesSaved => page.GetByTestId("admin-backups-uses-saved");

    public ILocator RunNow => page.GetByTestId("admin-backups-run-now");

    public ILocator CardError => page.GetByTestId("admin-backups-card-error");

    public ILocator S3Choice => page.GetByTestId("admin-backups-choose-s3");

    public ILocator FolderChoice => page.GetByTestId("admin-backups-choose-folder");

    public ILocator Service => page.GetByTestId("admin-backups-service");

    public ILocator Region => page.GetByTestId("admin-backups-region");

    public ILocator Endpoint => page.GetByTestId("admin-backups-endpoint");

    public ILocator SigningRegion => page.GetByTestId("admin-backups-signing-region");

    public ILocator PathStyle => page.GetByTestId("admin-backups-path-style");

    public ILocator HttpWarning => page.GetByTestId("admin-backups-http-warning");

    public ILocator Bucket => page.GetByTestId("admin-backups-bucket");

    public ILocator Prefix => page.GetByTestId("admin-backups-prefix");

    public ILocator AccessKeyId => page.GetByTestId("admin-backups-access-key-id");

    public ILocator SecretKey => page.GetByTestId("admin-backups-secret-key");

    public ILocator FolderPath => page.GetByTestId("admin-backups-folder-path");

    public ILocator TestConnection => page.GetByTestId("admin-backups-test");

    public ILocator TestResult => page.GetByTestId("admin-backups-test-result");

    public ILocator Enabled => page.GetByTestId("admin-backups-enabled");

    public ILocator Cron => page.GetByTestId("admin-backups-cron");

    public ILocator CronHint => page.GetByTestId("admin-backups-cron-hint");

    public ILocator Keep => page.GetByTestId("admin-backups-keep");

    public ILocator PresetDaily => page.GetByTestId("admin-backups-preset-daily");

    public ILocator PresetSixHours => page.GetByTestId("admin-backups-preset-six-hours");

    public ILocator PresetSundays => page.GetByTestId("admin-backups-preset-sundays");

    public ILocator PassphraseNote => page.GetByTestId("admin-backups-passphrase-note");

    public ILocator Passphrase => page.GetByTestId("admin-backups-passphrase");

    public ILocator PassphraseAgain => page.GetByTestId("admin-backups-passphrase-again");

    public ILocator Mismatch => page.GetByTestId("admin-backups-mismatch");

    public ILocator Saved => page.GetByTestId("admin-backups-saved");

    public ILocator Save => page.GetByTestId("admin-backups-save");

    public ILocator SaveError => page.GetByTestId("admin-backups-save-error");

    public ILocator Runs => page.GetByTestId("admin-backups-runs");

    public ILocator Run => page.GetByTestId("admin-backups-run");

    public ILocator RunMessage => page.GetByTestId("admin-backups-run-message");

    public async Task GotoAsync() => await page.GotoAsync(PATH);
}

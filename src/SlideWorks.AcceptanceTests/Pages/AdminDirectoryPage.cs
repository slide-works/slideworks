namespace SlideWorks.AcceptanceTests.Pages;

// The admin's team directory page at /admin/directory, inside the signed-in shell. One member for every test id in
// src/SlideWorks.Client/src/admin/directory/testIds.ts (ADMIN_DIRECTORY_TEST_IDS); add one there and here together.
public sealed class AdminDirectoryPage(IPage page)
{
    public const string PATH = "/admin/directory";

    public ILocator Page => page.GetByTestId("admin-directory-page");

    public ILocator Loading => page.GetByTestId("admin-directory-loading");

    public ILocator Failed => page.GetByTestId("admin-directory-failed");

    // What the page shows when no directory is set up.
    public ILocator Off => page.GetByTestId("admin-directory-off");

    public ILocator Card => page.GetByTestId("admin-directory-card");

    public ILocator Status => page.GetByTestId("admin-directory-status");

    public ILocator Counts => page.GetByTestId("admin-directory-counts");

    public ILocator Problem => page.GetByTestId("admin-directory-problem");

    public ILocator Summary => page.GetByTestId("admin-directory-summary");

    public ILocator Runs => page.GetByTestId("admin-directory-runs");

    // One row per sync, newest first.
    public ILocator Run => page.GetByTestId("admin-directory-run");

    public ILocator RunMessage => page.GetByTestId("admin-directory-run-message");

    public async Task GotoAsync() => await page.GotoAsync(PATH);
}

namespace SlideWorks.AcceptanceTests.Pages;

// The admin's usage counts page at /admin/usage, and the notice above every page until an admin answers it. One member for
// every test id in src/SlideWorks.Client/src/usage/testIds.ts (ADMIN_USAGE_TEST_IDS); add one there and here together.
public sealed class AdminUsagePage(IPage page)
{
    public const string PATH = "/admin/usage";

    public ILocator Page => page.GetByTestId("admin-usage-page");

    public ILocator Loading => page.GetByTestId("admin-usage-loading");

    public ILocator Failed => page.GetByTestId("admin-usage-failed");

    public ILocator Toggle => page.GetByTestId("admin-usage-toggle");

    // What the page shows instead when the server's own setting turns the counts off.
    public ILocator Locked => page.GetByTestId("admin-usage-locked");

    public ILocator Error => page.GetByTestId("admin-usage-error");

    public ILocator Notice => page.GetByTestId("usage-notice");

    public ILocator NoticeOk => page.GetByTestId("usage-notice-ok");

    public ILocator NoticeError => page.GetByTestId("usage-notice-error");

    public async Task GotoAsync() => await page.GotoAsync(PATH);
}

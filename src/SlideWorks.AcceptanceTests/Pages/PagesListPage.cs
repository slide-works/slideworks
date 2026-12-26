namespace SlideWorks.AcceptanceTests.Pages;

// The Pages tab of the playbooks library at /playbooks/pages, and the visibility confirmation dialog it and the editors share.
public sealed class PagesListPage(IPage page)
{
    public const string PATH = "/playbooks/pages";

    public ILocator Root => page.GetByTestId("pages-page");

    public ILocator VisibilityDialog => page.GetByTestId("page-visibility-dialog");

    public ILocator VisibilityConfirm => page.GetByTestId("page-visibility-confirm");

    public ILocator VisibilityCancel => page.GetByTestId("page-visibility-cancel");

    // The filter chips: "all", "yours" or "public".
    public ILocator Scope(string scope) => page.GetByTestId($"pages-scope-{scope}");

    public ILocator Rows => page.GetByTestId("pages-row");

    public ILocator YoursGroup => page.GetByTestId("pages-group-yours");

    public ILocator SharedGroup => page.GetByTestId("pages-group-shared");

    public ILocator PublicGroup => page.GetByTestId("pages-group-public");

    public ILocator RowNames => page.GetByTestId("pages-row-name");

    public ILocator RowSharing => page.GetByTestId("pages-row-sharing");

    public ILocator RowAccess => page.GetByTestId("pages-row-access");

    public ILocator RowOpenLinks => page.GetByTestId("pages-row-open");

    public ILocator RowUsedIn => page.GetByTestId("pages-row-used-in");

    public ILocator RowFiles => page.GetByTestId("pages-row-files");

    public ILocator DuplicateButtons => page.GetByTestId("pages-row-duplicate");

    public ILocator Search => page.GetByTestId("pages-search");

    public ILocator NewPageLink => page.GetByTestId("pages-new");

    public ILocator LoadMore => page.GetByTestId("pages-load-more");

    public ILocator Empty => page.GetByTestId("pages-empty");

    public ILocator NoMatch => page.GetByTestId("pages-no-match");

    public ILocator Failed => page.GetByTestId("pages-failed");

    public ILocator Retry => page.GetByTestId("pages-retry");

    public ILocator ActionError => page.GetByTestId("pages-action-error");

    public async Task GotoAsync() => await page.GotoAsync(PATH);
}

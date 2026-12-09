namespace SlideWorks.AcceptanceTests.Pages;

// The playbooks library at /playbooks: the person's own playbooks and "Shared with you". Locators by test id; methods are
// added by the acceptance journeys.
public sealed class PlaybooksPage(IPage page)
{
    public const string PATH = "/playbooks";

    public ILocator Root => page.GetByTestId("playbooks-page");

    public async Task GotoAsync() => await page.GotoAsync(PATH);
}

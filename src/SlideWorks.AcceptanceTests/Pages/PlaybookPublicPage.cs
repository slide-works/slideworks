namespace SlideWorks.AcceptanceTests.Pages;

// The page a playbook's share link opens, /pb/{id}, for a signed-in person.
public sealed class PlaybookPublicPage(IPage page)
{
    public ILocator Root => page.GetByTestId("playbook-public-page");

    public static string PathOf(string playbookId) => $"/pb/{playbookId}";
}

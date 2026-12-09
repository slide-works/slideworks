namespace SlideWorks.AcceptanceTests.Pages;

// The page a playbook's share link opens, /pb/{id}, for a signed-in person.
public sealed class PlaybookPublicPage(IPage page)
{
    public ILocator Root => page.GetByTestId("playbook-public-page");

    public ILocator Message => page.GetByTestId("playbook-public-message");

    public ILocator Retry => page.GetByTestId("playbook-public-retry");

    public ILocator Name => page.GetByTestId("playbook-public-name");

    public ILocator Owner => page.GetByTestId("playbook-public-owner");

    public ILocator Purpose => page.GetByTestId("playbook-public-purpose");

    public ILocator Inputs => page.GetByTestId("playbook-public-inputs");

    public ILocator Template => page.GetByTestId("playbook-public-template");

    public ILocator Add => page.GetByTestId("playbook-public-add");

    public ILocator ViewPrompt => page.GetByTestId("playbook-public-view-prompt");

    public ILocator Error => page.GetByTestId("playbook-public-error");

    public ILocator Prompt => page.GetByTestId("playbook-public-prompt");

    public static string PathOf(string playbookId) => $"/pb/{playbookId}";
}

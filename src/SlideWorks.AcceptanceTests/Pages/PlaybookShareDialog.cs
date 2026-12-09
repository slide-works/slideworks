namespace SlideWorks.AcceptanceTests.Pages;

// The share dialog opened from a playbook's editor. It saves on each change and Done closes it.
public sealed class PlaybookShareDialog(IPage page)
{
    public ILocator Root => page.GetByTestId("playbook-share-dialog");

    public ILocator Chips => Root.GetByTestId("sharing-chip-email");

    public ILocator EmailInput => Root.GetByTestId("sharing-email-input");

    public ILocator Done => Root.GetByTestId("playbook-share-done");

    public ILocator Error => Root.GetByTestId("playbook-share-error");

    public ILocator LoadError => Root.GetByTestId("playbook-share-load-error");

    public ILocator Retry => Root.GetByTestId("playbook-share-retry");

    public ILocator Note => Root.GetByTestId("playbook-share-note");

    // The warning that the people named cannot use the playbook's template, and its three ways out.
    public ILocator TemplateWarning => Root.GetByTestId("playbook-template-warning");

    public ILocator ShareTemplate => Root.GetByTestId("playbook-template-warning-share");

    public ILocator LeaveIt => Root.GetByTestId("playbook-template-warning-leave");

    public ILocator AskOwner => Root.GetByTestId("playbook-template-warning-ask");

    // The radio for a level by its wire name: "private", "link" or "named".
    public ILocator Level(string level) => Root.GetByTestId($"sharing-level-{level}").GetByTestId("sharing-radio");

    public async Task ChooseAsync(string level) => await Level(level).CheckAsync();

    // Types an email and presses Enter, which turns it into a chip and saves.
    public async Task AddEmailAsync(string email)
    {
        await EmailInput.FillAsync(email);
        await EmailInput.PressAsync("Enter");
    }
}

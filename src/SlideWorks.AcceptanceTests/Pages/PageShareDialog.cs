namespace SlideWorks.AcceptanceTests.Pages;

// "Share this page", opened by the page editor's Share button: private, public or only the people and teams below, the
// list, the link, Cancel and Save. Going to or leaving Public asks in PageEditorPage.ConfirmDialog before it saves.
public sealed class PageShareDialog(IPage page)
{
    public ILocator Root => page.GetByTestId("page-share-dialog");

    public ILocator LoadError => Root.GetByTestId("page-share-load-error");

    // The radio for a level by its wire name: "private", "public" or "named".
    public ILocator Level(string level) => Root.GetByTestId($"sharing-level-{level}").GetByTestId("sharing-radio");

    public ILocator EmailInput => Root.GetByTestId("sharing-email-input");

    public ILocator PersonEmails => Root.GetByTestId("sharing-person-email");

    public ILocator TeamNames => Root.GetByTestId("sharing-team-name");

    public ILocator Error => Root.GetByTestId("sharing-error");

    public ILocator AgentsNote => Root.GetByTestId("sharing-agents-note");

    public ILocator Link => Root.GetByTestId("sharing-link");

    public ILocator CopyLink => Root.GetByTestId("sharing-copy-link");

    // Types a team's name and picks it from the suggestions, which adds it as Can view.
    public async Task AddTeamAsync(string name)
    {
        await Root.GetByTestId("sharing-email-input").FillAsync(name);
        await Root.GetByTestId("sharing-suggestion").Filter(new LocatorFilterOptions { HasText = name }).ClickAsync();
    }

    public ILocator Save => Root.GetByTestId("sharing-save");

    public ILocator Cancel => Root.GetByTestId("sharing-cancel");

    public async Task ChooseAsync(string level) => await Level(level).CheckAsync();
}

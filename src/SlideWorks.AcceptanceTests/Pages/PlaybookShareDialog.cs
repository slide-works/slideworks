namespace SlideWorks.AcceptanceTests.Pages;

// The dialog the playbook editor's Share button opens: Private, Public (with what everyone signed in may do) or only
// people and teams below, the share list, a note on private pages, Copy link, Cancel and Save. Saving Public with private
// pages asks PlaybookEditorPage.VisibilityDialog first. The share list itself is the deck dialog's (SharingDialog).
public sealed class PlaybookShareDialog(IPage page)
{
    public ILocator Root => page.GetByTestId("playbook-share-dialog");

    // The radio for a level by its wire name: "private", "public" or "named".
    public ILocator Level(string level) => Root.GetByTestId($"sharing-level-{level}").GetByTestId("sharing-radio");

    // "Everyone signed in": "read" or "write", shown under Public.
    public ILocator Everyone => Root.GetByTestId("playbook-share-everyone");

    public ILocator EveryoneWarning => Root.GetByTestId("playbook-share-everyone-warning");

    public ILocator PrivateNote => Root.GetByTestId("playbook-share-private-note");

    public ILocator AgentsNote => Root.GetByTestId("playbook-share-agents-note");

    public ILocator Error => Root.GetByTestId("playbook-share-error");

    public ILocator LimitError => Root.GetByTestId("playbook-share-limit-error");

    public ILocator LoadError => Root.GetByTestId("playbook-share-load-error");

    // Types a team's name and picks it from the suggestions, which adds it as Can view.
    public async Task AddTeamAsync(string name)
    {
        await Root.GetByTestId("sharing-email-input").FillAsync(name);
        await Root.GetByTestId("sharing-suggestion").Filter(new LocatorFilterOptions { HasText = name }).ClickAsync();
    }

    public ILocator Save => Root.GetByTestId("playbook-share-save");

    public ILocator Cancel => Root.GetByTestId("playbook-share-cancel");
}

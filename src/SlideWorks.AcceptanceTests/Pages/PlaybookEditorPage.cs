namespace SlideWorks.AcceptanceTests.Pages;

// The playbook editor at /playbooks/{id}, and the create form at /playbooks/new. One locator per part of the editor.
public sealed class PlaybookEditorPage(IPage page)
{
    public const string NEW_PATH = "/playbooks/new";

    public ILocator Root => page.GetByTestId("playbook-editor");

    public ILocator Header => page.GetByTestId("playbook-editor-header");

    public ILocator ReadOnlyBanner => page.GetByTestId("playbook-read-only-banner");

    public ILocator AboutCard => page.GetByTestId("playbook-about-card");

    public ILocator Form => page.GetByTestId("playbook-form");

    public ILocator InputsTable => page.GetByTestId("playbook-inputs-table");

    public ILocator DeleteDialog => page.GetByTestId("playbook-delete-dialog");

    public static string PathOf(string playbookId) => $"/playbooks/{playbookId}";
}

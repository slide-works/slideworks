using System.Text.RegularExpressions;

namespace SlideWorks.AcceptanceTests.Pages;

// The playbook editor at /playbooks/{id}, and the create form at /playbooks/new. One locator per part of the editor.
public sealed partial class PlaybookEditorPage(IPage page)
{
    public const string NEW_PATH = "/playbooks/new";

    // Ids the editor builds with the input's number; written whole here so the test-id guard sees them.
    private const string INPUT_NAME = "playbook-input-name-";
    private const string INPUT_DESCRIPTION = "playbook-input-description-";
    private const string INPUT_EXAMPLE = "playbook-input-example-";
    private const string INPUT_REQUIRED = "playbook-input-required-";

    public ILocator Root => page.GetByTestId("playbook-editor");

    public ILocator Header => page.GetByTestId("playbook-editor-header");

    public ILocator ReadOnlyBanner => page.GetByTestId("playbook-read-only-banner");

    public ILocator AboutCard => page.GetByTestId("playbook-about-card");

    public ILocator AboutTemplateWarning => page.GetByTestId("playbook-about-template-warning");

    public ILocator Form => page.GetByTestId("playbook-form");

    // The note under the template picker when the template cannot be used.
    public ILocator TemplateWarning => Form.GetByTestId("playbook-template-warning");

    // The line a save with something missing shows, and nothing is sent.
    public ILocator SaveProblems => Form.GetByTestId("playbook-save-problems");

    // "Only need one reusable prompt?" on a new playbook.
    public ILocator PageOffer => Form.GetByTestId("playbook-page-offer");

    public ILocator MakePage => Form.GetByTestId("playbook-make-page");

    public ILocator BrowseTemplates => Form.GetByTestId("playbook-browse-templates");

    public ILocator TemplateDialog => page.GetByTestId("playbook-template-dialog");

    public ILocator TemplateOptions => TemplateDialog.GetByTestId("playbook-template-option");

    public ILocator TemplateRadios => TemplateDialog.GetByTestId("playbook-template-radio");

    public ILocator TemplateNote => TemplateDialog.GetByTestId("playbook-template-note");

    public ILocator OpenTemplates => TemplateDialog.GetByTestId("playbook-open-templates");

    public ILocator CancelTemplate => TemplateDialog.GetByTestId("playbook-template-cancel");

    public ILocator UseTemplate => TemplateDialog.GetByTestId("playbook-template-use");

    public ILocator InputsTable => page.GetByTestId("playbook-inputs-table");

    public ILocator DeleteDialog => page.GetByTestId("playbook-delete-dialog");

    public ILocator Name => Form.GetByTestId("playbook-name");

    public ILocator ShortName => Form.GetByTestId("playbook-short-name");

    public ILocator Purpose => Form.GetByTestId("playbook-purpose");

    public ILocator Template => Form.GetByTestId("playbook-template");

    public ILocator Prompt => Form.GetByTestId("playbook-prompt");

    public ILocator Save => Form.GetByTestId("playbook-save");

    public ILocator AddInput => page.GetByTestId("playbook-add-input");

    public ILocator InputName(int n) => page.GetByTestId($"{INPUT_NAME}{n}");

    public ILocator InputDescription(int n) => page.GetByTestId($"{INPUT_DESCRIPTION}{n}");

    public ILocator InputExample(int n) => page.GetByTestId($"{INPUT_EXAMPLE}{n}");

    public ILocator InputRequired(int n) => page.GetByTestId($"{INPUT_REQUIRED}{n}");

    // The owner's Private / Public switch in the header, its two options and a refused switch's message.
    public ILocator VisibilitySwitch => Header.GetByTestId("playbook-visibility-switch");

    public ILocator VisibilityPrivate => VisibilitySwitch.GetByTestId("playbook-visibility-private");

    public ILocator VisibilityPublic => VisibilitySwitch.GetByTestId("playbook-visibility-public");

    public ILocator VisibilityError => VisibilitySwitch.GetByTestId("playbook-visibility-error");

    // "Make both public" and its Cancel: the Pages area's shared confirmation dialog.
    public ILocator VisibilityDialog => page.GetByTestId("page-visibility-dialog");

    public ILocator VisibilityConfirm => VisibilityDialog.GetByTestId("page-visibility-confirm");

    public ILocator VisibilityCancel => VisibilityDialog.GetByTestId("page-visibility-cancel");

    public ILocator More => Header.GetByTestId("playbook-more");

    public ILocator DuplicateItem => page.GetByTestId("playbook-duplicate-item");

    public ILocator DeleteItem => page.GetByTestId("playbook-delete-item");

    public ILocator DeleteConfirm => DeleteDialog.GetByTestId("playbook-delete-confirm");

    // "Duplicate to my playbooks" on the read-only banner of someone else's public playbook.
    public ILocator DuplicateToMine => ReadOnlyBanner.GetByTestId("playbook-duplicate-to-mine");

    // The card a save shows when the playbook changed after the editor opened it.
    public ILocator ConflictCard => page.GetByTestId("playbook-conflict-card");

    public ILocator ReloadTheirs => ConflictCard.GetByTestId("playbook-reload-theirs");

    public static string PathOf(string playbookId) => $"/playbooks/{playbookId}";

    // The id in the editor's address, once the page has moved to a saved playbook.
    public static Regex SavedUrl() => SAVED_URL();

    public async Task FillInputAsync(int n, string name, string description, string example, bool required)
    {
        await AddInput.ClickAsync();
        await InputName(n).FillAsync(name);
        await InputDescription(n).FillAsync(description);
        await InputExample(n).FillAsync(example);
        if (required)
        {
            await InputRequired(n).CheckAsync();
        }
    }

    [GeneratedRegex(@"/playbooks/(?<id>pbk_[0-9A-Za-z]+)$")]
    private static partial Regex SAVED_URL();
}

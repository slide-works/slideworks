using System.Text.RegularExpressions;

namespace SlideWorks.AcceptanceTests.Pages;

// One page's editor at /playbooks/pages/{id}, or /playbooks/pages/new.
public sealed partial class PageEditorPage(IPage page)
{
    public const string NEW_PATH = "/playbooks/pages/new";

    public ILocator Root => page.GetByTestId("page-editor");

    // The picker and the view panel are opened from a playbook's editor; they have no page of their own.
    public ILocator Picker => page.GetByTestId("page-picker");

    public ILocator ViewPanel => page.GetByTestId("page-view-panel");

    public ILocator Header => page.GetByTestId("page-editor-header");

    public ILocator More => page.GetByTestId("page-editor-more");

    public ILocator RenameItem => page.GetByTestId("page-editor-rename");

    public ILocator DuplicateItem => page.GetByTestId("page-editor-duplicate");

    public ILocator DeleteItem => page.GetByTestId("page-editor-delete");

    public ILocator Form => page.GetByTestId("page-editor-form");

    public ILocator NameField => page.GetByTestId("page-editor-name");

    public ILocator ShortNameField => page.GetByTestId("page-editor-short-name");

    public ILocator PurposeField => page.GetByTestId("page-editor-purpose");

    public ILocator TextField => page.GetByTestId("page-editor-text");

    public ILocator Counter => page.GetByTestId("page-editor-counter");

    public ILocator Save => page.GetByTestId("page-editor-save");

    public ILocator BroughtOver => page.GetByTestId("page-editor-brought-over");

    public ILocator Preview => page.GetByTestId("page-preview-open");

    public ILocator PreviewEmptyHint => page.GetByTestId("page-preview-empty-hint");

    public ILocator PreviewDialog => page.GetByTestId("page-preview-dialog");

    public ILocator PreviewClose => page.GetByTestId("page-preview-close");

    public ILocator PreviewUnsaved => page.GetByTestId("page-preview-unsaved");

    public ILocator PreviewTemplate => page.GetByTestId("page-preview-template");

    public ILocator PreviewMessage => page.GetByTestId("page-preview-message");

    public ILocator PreviewCopy => page.GetByTestId("page-preview-copy");

    public ILocator PreviewRefused => page.GetByTestId("page-preview-refused");

    public ILocator PreviewConnect => page.GetByTestId("page-preview-connect");

    public ILocator PreviewUnsavedFiles => page.GetByTestId("page-preview-unsaved-files");

    public ILocator Files => page.GetByTestId("page-files");

    public ILocator AddFile => page.GetByTestId("page-files-add");

    public ILocator FileInput => page.GetByTestId("page-files-input");

    public ILocator ReplaceInput => page.GetByTestId("page-files-replace-input");

    public ILocator FileRows => page.GetByTestId("page-file-row");

    public ILocator FilesError => page.GetByTestId("page-files-error");

    public ILocator UploadWaiting => page.GetByTestId("page-files-waiting");

    public ILocator FileDialog => page.GetByTestId("page-file-dialog");

    public ILocator FileContents => page.GetByTestId("page-file-contents");

    public ILocator FileCopy => page.GetByTestId("page-file-copy");

    public ILocator FileDownload => page.GetByTestId("page-file-download");

    public ILocator FileClose => page.GetByTestId("page-file-close");

    public ILocator ConflictCard => page.GetByTestId("page-editor-conflict");

    public ILocator LoadTheirs => page.GetByTestId("page-editor-load-theirs");

    public ILocator SaveMine => page.GetByTestId("page-editor-save-mine");

    public ILocator ReadOnlyBanner => page.GetByTestId("page-editor-read-only");

    public ILocator DuplicateToMine => page.GetByTestId("page-editor-duplicate-to-mine");

    // The owner's Share button. The pill beside it says who can open the page; others get it with their access.
    public ILocator Share => page.GetByTestId("page-share");

    public ILocator SharePill => page.GetByTestId("page-share-pill");

    public ILocator Access => page.GetByTestId("page-access");

    public ILocator ShareFailure => page.GetByTestId("page-share-failure");

    // TODO: the journeys written for the old Private / Public switch click these. They move to Share and PageShareDialog.
    public ILocator MakePrivate => new PageShareDialog(page).Level("private");

    public ILocator MakePublic => new PageShareDialog(page).Level("public");

    public ILocator UsedInCard => page.GetByTestId("page-editor-used-in");

    public ILocator AboutCard => page.GetByTestId("page-editor-about");

    // The confirmation dialog shared by a change to or from Public and delete (VisibilityConfirmDialog).
    public ILocator ConfirmDialog => page.GetByTestId("page-visibility-dialog");

    public ILocator ConfirmButton => page.GetByTestId("page-visibility-confirm");

    public ILocator CancelButton => page.GetByTestId("page-visibility-cancel");

    // The URL a new page's save lands on; the id is the `id` group.
    public static Regex SavedUrl() => SAVED_URL();

    [GeneratedRegex(@"/playbooks/pages/(?<id>(?!new$)[^/?#]+)$")]
    private static partial Regex SAVED_URL();

    public static string PathOf(string id) => $"/playbooks/pages/{id}";

    public async Task GotoAsync(string id) => await page.GotoAsync(PathOf(id));

    public async Task GotoNewAsync() => await page.GotoAsync(NEW_PATH);
}

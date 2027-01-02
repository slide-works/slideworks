namespace SlideWorks.AcceptanceTests.Pages;

// The deck page's Files window: the list of the deck's files, one file, and the uploads on their way.
public sealed class DeckFilesDialog(IPage page)
{
    public ILocator Root => page.GetByTestId("deck-files-dialog");

    public ILocator Title => Root.GetByTestId("deck-files-title");

    public ILocator Close => Root.GetByTestId("deck-files-close");

    // "‹ Files", on one file.
    public ILocator Back => Root.GetByTestId("deck-files-back");

    public ILocator List => Root.GetByTestId("deck-files-list");

    // "6 of 20 files"
    public ILocator Count => Root.GetByTestId("deck-files-count");

    public ILocator Add => Root.GetByTestId("deck-files-add");

    public ILocator Input => Root.GetByTestId("deck-files-input");

    public ILocator DropArea => Root.GetByTestId("deck-files-drop");

    public ILocator Empty => Root.GetByTestId("deck-files-empty");

    public ILocator Full => Root.GetByTestId("deck-files-full");

    // Why the window went back to the list.
    public ILocator Notice => Root.GetByTestId("deck-files-notice");

    public ILocator Rows => Root.GetByTestId("deck-file-row");

    public ILocator RowOpen => Root.GetByTestId("deck-file-row-open");

    public ILocator RowKind => Root.GetByTestId("deck-file-row-kind");

    public ILocator RowName => Root.GetByTestId("deck-file-row-name");

    public ILocator RowMeta => Root.GetByTestId("deck-file-row-meta");

    public ILocator Removed => Root.GetByTestId("deck-files-removed");

    public ILocator Undo => Root.GetByTestId("deck-files-undo");

    public ILocator Finished => Root.GetByTestId("deck-files-finished");

    // An upload shows in the list, on its file and in the slide window: look inside one of them.
    public ILocator Uploads => page.GetByTestId("deck-file-upload");

    public ILocator UploadName => page.GetByTestId("deck-file-upload-name");

    public ILocator UploadProgress => page.GetByTestId("deck-file-upload-progress");

    public ILocator UploadMessage => page.GetByTestId("deck-file-upload-message");

    public ILocator UploadCancel => page.GetByTestId("deck-file-upload-cancel");

    public ILocator UploadDismiss => page.GetByTestId("deck-file-upload-dismiss");

    public ILocator UploadReplace => page.GetByTestId("deck-file-upload-replace");

    public ILocator UploadKeepBoth => page.GetByTestId("deck-file-upload-keep-both");

    // One file.
    public ILocator Detail => Root.GetByTestId("deck-file-detail");

    public ILocator Loading => Detail.GetByTestId("deck-file-loading");

    public ILocator Error => Detail.GetByTestId("deck-file-error");

    public ILocator Name => Detail.GetByTestId("deck-file-name");

    public ILocator NameInput => Detail.GetByTestId("deck-file-name-input");

    public ILocator Rename => Detail.GetByTestId("deck-file-rename");

    public ILocator RenameSave => Detail.GetByTestId("deck-file-rename-save");

    public ILocator RenameCancel => Detail.GetByTestId("deck-file-rename-cancel");

    public ILocator NameError => Detail.GetByTestId("deck-file-name-error");

    public ILocator Note => Detail.GetByTestId("deck-file-note");

    public ILocator NoteSaved => Detail.GetByTestId("deck-file-note-saved");

    public ILocator NoteError => Detail.GetByTestId("deck-file-note-error");

    public ILocator Replace => Detail.GetByTestId("deck-file-replace");

    public ILocator ReplaceInput => Detail.GetByTestId("deck-file-replace-input");

    public ILocator Download => Detail.GetByTestId("deck-file-download");

    public ILocator Remove => Detail.GetByTestId("deck-file-remove");

    public ILocator Slides => Detail.GetByTestId("deck-file-slide");

    public ILocator SlideRemove => Detail.GetByTestId("deck-file-slide-remove");

    public ILocator SlideAdd => Detail.GetByTestId("deck-file-slide-add");

    public ILocator SlidePicker => Detail.GetByTestId("deck-file-slide-picker");

    public ILocator SlideFilter => Detail.GetByTestId("deck-file-slide-filter");

    public ILocator SlideChoices => Detail.GetByTestId("deck-file-slide-choice");

    public ILocator Versions => Detail.GetByTestId("deck-file-versions");

    public ILocator Version => Detail.GetByTestId("deck-file-version");

    public ILocator VersionInUse => Detail.GetByTestId("deck-file-version-in-use");

    public ILocator VersionDownload => Detail.GetByTestId("deck-file-version-download");

    public ILocator VersionUse => Detail.GetByTestId("deck-file-version-use");
}

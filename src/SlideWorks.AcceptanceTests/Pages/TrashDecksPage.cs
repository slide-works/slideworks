namespace SlideWorks.AcceptanceTests.Pages;

public sealed class TrashDecksPage(IPage page)
{
    public ILocator Root => page.GetByTestId("deck-trash-page");

    public ILocator Empty => page.GetByTestId("trash-empty");

    public ILocator Rows => Root.GetByTestId("deleted-deck-row");

    public ILocator Dialog => page.GetByTestId("deck-restore-dialog");

    public ILocator Cancel => Dialog.GetByTestId("deck-restore-cancel");

    public ILocator Confirm => Dialog.GetByTestId("deck-restore-confirm");

    public ILocator Row(string title) => Rows.Filter(new LocatorFilterOptions { HasText = title });

    public static ILocator Restore(ILocator row) => row.GetByTestId("deck-restore");
}

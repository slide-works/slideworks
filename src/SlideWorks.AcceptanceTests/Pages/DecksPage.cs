using System.Text.RegularExpressions;
using static Microsoft.Playwright.Assertions;

namespace SlideWorks.AcceptanceTests.Pages;

// The decks library at /decks, inside the signed-in shell: the presenter's own decks, "Shared with you", the "Connect
// an agent" banner and "+ New deck".
public sealed class DecksPage(IPage page)
{
    public const string PATH = "/decks";

    public ILocator Shell => page.GetByTestId("app-shell");

    public ILocator UserMenu => page.GetByTestId("user-menu");

    public ILocator Library => page.GetByTestId("decks-page");

    public ILocator Error => page.GetByTestId("decks-error");

    public ILocator ConnectBanner => page.GetByTestId("connect-banner");

    public ILocator McpUrl => ConnectBanner.GetByTestId("connect-mcp-url");

    public ILocator Rows => page.GetByTestId("decks-table").GetByTestId("deck-row");

    public ILocator SharedRows => page.GetByTestId("shared-with-me").GetByTestId("shared-row");

    // A "Shared with you" row by its exact title, and its "Can edit" or "Can view" cell.
    public ILocator SharedRow(string title) =>
        SharedRows.Filter(new LocatorFilterOptions
        {
            Has = page.GetByTestId("deck-title").Filter(new LocatorFilterOptions { HasTextRegex = new Regex($"^{Regex.Escape(title)}$") }),
        });

    public static ILocator SharedTitle(ILocator row) => row.GetByTestId("deck-title");

    public static ILocator SharedAccess(ILocator row) => row.GetByTestId("shared-access");

    public ILocator Empty => page.GetByTestId("decks-empty");

    public ILocator Trash => page.GetByTestId("decks-trash");

    // One of the presenter's own decks, by its exact title.
    public ILocator Row(string title) =>
        Rows.Filter(new LocatorFilterOptions
        {
            Has = page.GetByTestId("deck-title").Filter(new LocatorFilterOptions { HasTextRegex = new Regex($"^{Regex.Escape(title)}$") }),
        });

    public static ILocator LastChange(ILocator row) => row.GetByTestId("deck-last-change");

    public static ILocator Sharing(ILocator row) => row.GetByTestId("deck-sharing");

    public static ILocator Present(ILocator row) => row.GetByTestId("deck-present");

    // A deck's rows wherever they are drawn and whoever's it is: the presenter's table, "Shared with you" and Pinned.
    public ILocator AnyRows => page.GetByTestId("deck-row").Or(page.GetByTestId("shared-row"));

    public ILocator AnyRow(string title) =>
        AnyRows.Filter(new LocatorFilterOptions
        {
            Has = page.GetByTestId("deck-title").Filter(new LocatorFilterOptions { HasTextRegex = new Regex($"^{Regex.Escape(title)}$") }),
        });

    // The ▸ of a parent's row, its "2 inside" pill, and the line on a deck whose parent its owner can't see.
    public static ILocator FamilyToggle(ILocator row) => row.GetByTestId("family-toggle");

    public static ILocator FamilyCount(ILocator row) => row.GetByTestId("family-count");

    public static ILocator HiddenParent(ILocator row) => row.GetByTestId("deck-hidden-parent");

    // A part of a row that neither is a link nor a button, to take hold of the row by.
    private static ILocator Grip(ILocator row) => row.GetByTestId("deck-updated");

    public static ILocator MenuToggle(ILocator row) => row.GetByTestId("row-menu-toggle");

    public ILocator Menu => page.GetByTestId("row-menu");

    // ⋯ → "Inside a deck": choose the parent by its title, then press Move. The select and the button have no test id,
    // so they are used from the keyboard: Tab from the folder field reaches the select, typing picks the option, and Tab
    // reaches Move.
    public async Task PutInsideAsync(ILocator row, string parentTitle)
    {
        await MenuToggle(row).ClickAsync();
        await Menu.GetByTestId("folder-name").PressAsync("Tab");
        await page.Keyboard.TypeAsync(parentTitle);
        await page.Keyboard.PressAsync("Tab");
        await page.Keyboard.PressAsync("Enter");
    }

    // ⋯ → "Delete deck" or "Delete {n} decks", which opens the delete dialog. The part holds only that button.
    public async Task AskToDeleteAsync(ILocator row)
    {
        await MenuToggle(row).ClickAsync();
        await Menu.GetByTestId("row-delete").ClickAsync();
    }

    public ILocator DeleteDialog => page.GetByTestId("deck-delete-dialog");

    public ILocator DeleteConfirm => DeleteDialog.GetByTestId("deck-delete-confirm");

    public ILocator SharedNotice => page.GetByTestId("shared-notice");

    public ILocator Undo => SharedNotice.GetByTestId("shared-notice-undo");

    public ILocator FolderRail => page.GetByTestId("folder-rail");

    // A folder's button in the rail, by its name; the button also says how many decks it holds.
    public ILocator FolderOption(string name) =>
        FolderRail.GetByTestId("folder-option").Filter(new LocatorFilterOptions { HasText = name });

    public async Task CreateFolderAsync(string name)
    {
        await FolderRail.GetByTestId("folder-new").ClickAsync();
        var field = FolderRail.GetByTestId("folder-name");
        await field.FillAsync(name);
        await field.PressAsync("Enter");
    }

    // Drags a row onto a target with the mouse. The target is hovered twice: the browser sends dragover, which is what
    // makes it a drop target, only for a move made after the drag has begun.
    public async Task DragAsync(ILocator row, ILocator target)
    {
        await Grip(row).HoverAsync();
        await page.Mouse.DownAsync();
        await target.HoverAsync();
        await target.HoverAsync();
        await page.Mouse.UpAsync();
    }

    public async Task GotoAsync() => await page.GotoAsync(PATH);

    public ILocator NewDeck => page.GetByTestId("new-deck");

    // "+ New deck": opens the New deck dialog.
    public async Task<NewDeckDialog> OpenNewDeckAsync()
    {
        await NewDeck.ClickAsync();
        var dialog = new NewDeckDialog(page);
        await Expect(dialog.Root).ToBeVisibleAsync();
        return dialog;
    }

    // "+ New deck" with the default template and palette: types the title and creates the deck. The page then moves to
    // the new deck's page.
    public async Task CreateDeckAsync(string title)
    {
        var dialog = await OpenNewDeckAsync();
        await dialog.FillTitleAsync(title);
        await dialog.CreateAsync();
    }
}

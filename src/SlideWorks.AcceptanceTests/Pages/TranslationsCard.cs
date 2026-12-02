using System.Text.RegularExpressions;

namespace SlideWorks.AcceptanceTests.Pages;

// The deck page's Translations card (SW-886 K7), for a person who can edit the deck. One member for every id in
// src/SlideWorks.Client/src/translations/card/testIds.ts under TRANSLATIONS_CARD_TEST_IDS; add one there and here together.
public sealed class TranslationsCard(IPage page)
{
    public ILocator Root => page.GetByTestId("translations-card");

    // The switch, named "Translations".
    public ILocator Switch => Root.GetByTestId("translations-switch");

    // While off: "Off. Guests see the slides in {primary} only." and the hint to turn it on.
    public ILocator OffNote => Root.GetByTestId("translations-off-note");

    // "Primary language" and its select.
    public ILocator Primary => Root.GetByTestId("translations-primary");

    // One row per language.
    public ILocator Rows => Root.GetByTestId("translations-row");

    // A row's "{current} of {lines}".
    public ILocator RowCount => Root.GetByTestId("translations-row-count");

    // A row's pills: "complete", "{n} missing · slide 5", "{n} out of date · slides 3, 5".
    public ILocator RowStatus => Root.GetByTestId("translations-row-status");

    // A row's "Remove {englishName}".
    public ILocator RowRemove => Root.GetByTestId("translations-row-remove");

    // "Add a language".
    public ILocator Add => Root.GetByTestId("translations-add");

    // The "Preview in" menu button.
    public ILocator Preview => Root.GetByTestId("translations-preview");

    // One language in the Preview in menu.
    public ILocator PreviewItems => Root.GetByTestId("translations-preview-item");

    // A failed read's or save's message.
    public ILocator Error => Root.GetByTestId("translations-error");

    // "Retry" after a failed read.
    public ILocator Retry => Root.GetByTestId("translations-retry");

    // The row of one language, anchored on its own name followed by its English name, which is how a row's text begins.
    public ILocator RowOf(string ownName, string englishName) =>
        Rows.Filter(new LocatorFilterOptions { HasTextRegex = new Regex($"^{Regex.Escape(ownName)}{Regex.Escape(englishName)}(?![A-Za-z])") });

    // The Preview in item of one language, found by its exact own name.
    public ILocator PreviewItem(string name) =>
        PreviewItems.Filter(new LocatorFilterOptions { HasTextRegex = new Regex($"^{Regex.Escape(name)}$") });
}

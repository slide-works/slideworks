using System.Text.RegularExpressions;

namespace SlideWorks.AcceptanceTests.Pages;

// The admin translations page at /admin/translations (SW-943), inside the signed-in shell. One member for every test id
// in src/SlideWorks.Client/src/admin/translations/testIds.ts (ADMIN_TRANSLATIONS_TEST_IDS); add one there and here
// together. A repeated element (a card, a row, a cell, a result) has one id: filter it by text with HasTextRegex.
public sealed class AdminTranslationsPage(IPage page)
{
    public const string PATH = "/admin/translations";

    // The page's root, present from the first render whatever the API returns.
    public ILocator Page => page.GetByTestId("admin-translations-page");

    public ILocator Loading => page.GetByTestId("admin-translations-loading");

    public ILocator Failed => page.GetByTestId("admin-translations-failed");

    // What the page shows in place of a part that threw on data it couldn't draw.
    public ILocator PartError => page.GetByTestId("admin-translations-part-error");

    public ILocator NoModels => page.GetByTestId("admin-translations-no-models");

    public ILocator TabModels => page.GetByTestId("admin-translations-tab-models");

    public ILocator TabTry => page.GetByTestId("admin-translations-tab-try");

    public ILocator TabSpeech => page.GetByTestId("admin-translations-tab-speech");

    public ILocator SpeechPanel => page.GetByTestId("admin-translations-speech-panel");

    public ILocator TabLog => page.GetByTestId("admin-translations-tab-log");

    public ILocator LogPanel => page.GetByTestId("admin-translations-log-panel");

    // The Translation log tab (SW-1462, admin/translations/log/testIds.ts): the switch, the talks list (one logRow and
    // one logTalkLink per talk; tell them apart by text) and Clear all logs with its confirm.
    public ILocator LogSwitch => page.GetByTestId("translation-log-switch");

    public ILocator LogSwitchToggle => page.GetByTestId("translation-log-switch-toggle");

    public ILocator LogSwitchError => page.GetByTestId("translation-log-switch-error");

    public ILocator LogLoading => page.GetByTestId("translation-log-loading");

    public ILocator LogFailed => page.GetByTestId("translation-log-failed");

    public ILocator LogRetry => page.GetByTestId("translation-log-retry");

    public ILocator LogEmpty => page.GetByTestId("translation-log-empty");

    public ILocator LogTable => page.GetByTestId("translation-log-table");

    public ILocator LogRow => page.GetByTestId("translation-log-row");

    public ILocator LogTalkLink => page.GetByTestId("translation-log-talk-link");

    public ILocator LogClearAll => page.GetByTestId("translation-log-clear-all");

    public ILocator LogClearDialog => page.GetByTestId("translation-log-clear-dialog");

    public ILocator LogClearConfirm => page.GetByTestId("translation-log-clear-confirm");

    public ILocator LogClearCancel => page.GetByTestId("translation-log-clear-cancel");

    public ILocator LogClearError => page.GetByTestId("translation-log-clear-error");

    // The Speech to text tab's cleanup table (one cleanupRow per cleanup model; tell them apart by text) and what shows in
    // place of it when no line was cleaned.
    public ILocator SpeechCleanup => page.GetByTestId("admin-speech-cleanup");

    public ILocator SpeechCleanupRow => page.GetByTestId("admin-speech-cleanup-row");

    public ILocator SpeechCleanupEmpty => page.GetByTestId("admin-speech-cleanup-empty");

    // Model cards (one modelCard per configured model; tell them apart by text).
    public ILocator ModelCards => page.GetByTestId("admin-translations-model-cards");

    public ILocator ModelCard => page.GetByTestId("admin-translations-model-card");

    public ILocator ModelHealth => page.GetByTestId("admin-translations-model-health");

    public ILocator ModelLatency => page.GetByTestId("admin-translations-model-latency");

    public ILocator ModelCalls => page.GetByTestId("admin-translations-model-calls");

    public ILocator ModelSlots => page.GetByTestId("admin-translations-model-slots");

    public ILocator ModelGlossary => page.GetByTestId("admin-translations-model-glossary");

    public ILocator ModelEndpoint => page.GetByTestId("admin-translations-model-endpoint");

    public ILocator ModelLicence => page.GetByTestId("admin-translations-model-licence");

    public ILocator ModelDownNote => page.GetByTestId("admin-translations-model-down-note");

    // The default model.
    public ILocator DefaultPicker => page.GetByTestId("admin-translations-default-picker");

    public ILocator DefaultSelect => page.GetByTestId("admin-translations-default-select");

    public ILocator DefaultSaved => page.GetByTestId("admin-translations-default-saved");

    public ILocator DefaultWarning => page.GetByTestId("admin-translations-default-warning");

    public ILocator DefaultError => page.GetByTestId("admin-translations-default-error");

    // Caption debug: the switch and its error.
    public ILocator CaptionDebug => page.GetByTestId("admin-translations-caption-debug");

    public ILocator CaptionDebugToggle => page.GetByTestId("admin-translations-caption-debug-toggle");

    public ILocator CaptionDebugError => page.GetByTestId("admin-translations-caption-debug-error");

    // Language pair overrides (one pairRow per row).
    public ILocator PairsTable => page.GetByTestId("admin-translations-pairs-table");

    public ILocator PairRow => page.GetByTestId("admin-translations-pair-row");

    public ILocator PairModelSelect => page.GetByTestId("admin-translations-pair-model-select");

    public ILocator PairWarning => page.GetByTestId("admin-translations-pair-warning");

    public ILocator PairGlossary => page.GetByTestId("admin-translations-pair-glossary");

    public ILocator PairChanged => page.GetByTestId("admin-translations-pair-changed");

    public ILocator PairRemove => page.GetByTestId("admin-translations-pair-remove");

    public ILocator PairRowError => page.GetByTestId("admin-translations-pair-row-error");

    public ILocator PairAddFirst => page.GetByTestId("admin-translations-pair-add-first");

    public ILocator PairAddSecond => page.GetByTestId("admin-translations-pair-add-second");

    public ILocator PairAddModel => page.GetByTestId("admin-translations-pair-add-model");

    public ILocator PairAdd => page.GetByTestId("admin-translations-pair-add");

    public ILocator PairAddError => page.GetByTestId("admin-translations-pair-add-error");

    // Every pair at a glance (one pairMapCell per pair).
    public ILocator PairMap => page.GetByTestId("admin-translations-pair-map");

    public ILocator PairMapCell => page.GetByTestId("admin-translations-pair-map-cell");

    public ILocator PairMapLegend => page.GetByTestId("admin-translations-pair-map-legend");

    // Try it (one tryResult per model asked).
    public ILocator TryTab => page.GetByTestId("admin-translations-try-tab");

    public ILocator TryFrom => page.GetByTestId("admin-translations-try-from");

    public ILocator TryTo => page.GetByTestId("admin-translations-try-to");

    public ILocator TryText => page.GetByTestId("admin-translations-try-text");

    public ILocator TryMode => page.GetByTestId("admin-translations-try-mode");

    public ILocator TryTranslate => page.GetByTestId("admin-translations-try-translate");

    public ILocator TryResult => page.GetByTestId("admin-translations-try-result");

    public ILocator TryResultText => page.GetByTestId("admin-translations-try-result-text");

    public ILocator TryResultMeta => page.GetByTestId("admin-translations-try-result-meta");

    public ILocator TryOutcome => page.GetByTestId("admin-translations-try-outcome");

    public ILocator TryError => page.GetByTestId("admin-translations-try-error");

    public ILocator TryFooter => page.GetByTestId("admin-translations-try-footer");

    // OpenRouter models (SW-1261 C10): the add form, the card additions, Remove and Try it's chip. A card's members
    // repeat per card (filter by text); the form's language checkbox repeats per language.
    public ILocator OpenRouterAdd => page.GetByTestId("admin-translations-openrouter-add");

    public ILocator OpenRouterAddHint => page.GetByTestId("admin-translations-openrouter-add-hint");

    public ILocator OpenRouterDialog => page.GetByTestId("admin-translations-openrouter-dialog");

    public ILocator OpenRouterModel => page.GetByTestId("admin-translations-openrouter-model");

    public ILocator OpenRouterName => page.GetByTestId("admin-translations-openrouter-name");

    public ILocator OpenRouterTimeout => page.GetByTestId("admin-translations-openrouter-timeout");

    public ILocator OpenRouterParallel => page.GetByTestId("admin-translations-openrouter-parallel");

    public ILocator OpenRouterLanguage => page.GetByTestId("admin-translations-openrouter-language");

    public ILocator OpenRouterDenyData => page.GetByTestId("admin-translations-openrouter-deny-data");

    public ILocator OpenRouterReasoningOff => page.GetByTestId("admin-translations-openrouter-reasoning-off");

    public ILocator OpenRouterLeavesNote => page.GetByTestId("admin-translations-openrouter-leaves-note");

    public ILocator OpenRouterSave => page.GetByTestId("admin-translations-openrouter-save");

    public ILocator OpenRouterCancel => page.GetByTestId("admin-translations-openrouter-cancel");

    public ILocator OpenRouterError => page.GetByTestId("admin-translations-openrouter-error");

    public ILocator ModelOpenRouterChip => page.GetByTestId("admin-translations-model-openrouter-chip");

    public ILocator ModelCredit => page.GetByTestId("admin-translations-model-credit");

    public ILocator ModelLeavesServer => page.GetByTestId("admin-translations-model-leaves-server");

    public ILocator ModelRequest => page.GetByTestId("admin-translations-model-request");

    public ILocator ModelHealthHint => page.GetByTestId("admin-translations-model-health-hint");

    public ILocator ModelAdded => page.GetByTestId("admin-translations-model-added");

    public ILocator ModelRemove => page.GetByTestId("admin-translations-model-remove");

    public ILocator ModelRemoveConfirm => page.GetByTestId("admin-translations-model-remove-confirm");

    public ILocator ModelRemoveCancel => page.GetByTestId("admin-translations-model-remove-cancel");

    public ILocator ModelRemoveError => page.GetByTestId("admin-translations-model-remove-error");

    public ILocator TryResultOpenRouter => page.GetByTestId("admin-translations-try-result-openrouter");

    // The one override row for a pair of languages, named as the table names them (English names), in either order.
    public ILocator PairRowFor(string first, string second) => PairRow.Filter(new LocatorFilterOptions
    {
        HasTextRegex = new Regex($"{Regex.Escape(first)} ↔ {Regex.Escape(second)}|{Regex.Escape(second)} ↔ {Regex.Escape(first)}"),
    });

    // The controls inside one override row.
    public static ILocator Remove(ILocator row) => row.GetByTestId("admin-translations-pair-remove");

    public static ILocator Warning(ILocator row) => row.GetByTestId("admin-translations-pair-warning");

    public ILocator TryModeOption => page.GetByTestId("admin-translations-try-mode-option");

    // The label of one choice in Try it's model choice ("As live", which may go on to name the live model; a model's display name; "Both, side by side"); click it
    // to pick it.
    public ILocator TryModeChoice(string label) => TryModeOption.Filter(new LocatorFilterOptions
    {
        HasTextRegex = new Regex($"^\\s*{Regex.Escape(label)}(: .*)?\\s*$"),
    });

    public async Task GotoAsync() => await page.GotoAsync(PATH);
}

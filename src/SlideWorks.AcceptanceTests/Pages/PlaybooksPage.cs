using System.Text.RegularExpressions;

namespace SlideWorks.AcceptanceTests.Pages;

// The playbooks library at /playbooks: the person's own playbooks ("Yours"), "Shared with you" and "Public", or the empty
// state.
public sealed class PlaybooksPage(IPage page)
{
    public const string PATH = "/playbooks";

    public ILocator Root => page.GetByTestId("playbooks-page");

    public ILocator AgentBanner => page.GetByTestId("playbooks-agent-banner");

    // Shown when there is no playbook in any group.
    public ILocator Empty => page.GetByTestId("playbooks-empty");

    public ILocator EmptyNewPage => page.GetByTestId("playbooks-empty-new-page");

    public ILocator GroupMine => page.GetByTestId("playbooks-group-mine");

    public ILocator GroupShared => page.GetByTestId("playbooks-group-shared");

    public ILocator GroupPublic => page.GetByTestId("playbooks-group-public");

    // The one-time notice about playbooks moving to Private / Public, its lines, Got it and a failed dismiss's message.
    public ILocator Notice => page.GetByTestId("playbooks-notice");

    public ILocator NoticeLines => Notice.GetByTestId("playbooks-notice-line");

    public ILocator NoticeDismiss => Notice.GetByTestId("playbooks-notice-dismiss");

    public ILocator NoticeError => Notice.GetByTestId("playbooks-notice-error");

    public ILocator Rows => page.GetByTestId("playbook-row");

    public ILocator NewPlaybook => page.GetByTestId("playbooks-new");

    // The row in a group ("mine", "shared" or "public") whose name is exactly name.
    public ILocator Row(string kind, string name) =>
        (kind switch { "mine" => GroupMine, "shared" => GroupShared, _ => GroupPublic }).GetByTestId("playbook-row")
            .Filter(new() { Has = page.GetByTestId("playbook-row-name").Filter(new() { HasTextRegex = new Regex($"^{Regex.Escape(name)}$") }) });

    public static ILocator TemplateTagOf(ILocator row) => row.GetByTestId("playbook-template-tag");

    public static ILocator TemplateSwatchOf(ILocator row) => row.GetByTestId("playbook-template-swatch");

    // The number on a library tab, "playbooks" or "pages".
    public ILocator TabCount(string tab) => page.GetByTestId($"playbooks-tab-count-{tab}");

    public static ILocator OpenOf(ILocator row) => row.GetByTestId("playbook-row-open");

    // The Parts cell ("2 pages + own text"), its "{k} missing" mark, and the sharing and access pills of a row.
    public static ILocator PartsOf(ILocator row) => row.GetByTestId("playbook-row-parts");

    public static ILocator FilesOf(ILocator row) => row.GetByTestId("playbook-row-files");

    public static ILocator MissingOf(ILocator row) => row.GetByTestId("playbook-row-missing");

    // The same warning under the name, shown from 768 to 1023 px where the Parts column is hidden.
    public static ILocator MissingUnderNameOf(ILocator row) => row.GetByTestId("playbook-row-missing-narrow");

    public static ILocator VisibilityOf(ILocator row) => row.GetByTestId("playbook-row-visibility");

    public static ILocator AccessOf(ILocator row) => row.GetByTestId("playbook-row-access");

    public async Task GotoAsync() => await page.GotoAsync(PATH);
}

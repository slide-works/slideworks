using System.Text.RegularExpressions;

namespace SlideWorks.AcceptanceTests.Pages;

// The playbooks library at /playbooks: the person's own playbooks ("Yours") and "Shared with you", or the empty state.
public sealed class PlaybooksPage(IPage page)
{
    public const string PATH = "/playbooks";

    public ILocator Root => page.GetByTestId("playbooks-page");

    public ILocator AgentBanner => page.GetByTestId("playbooks-agent-banner");

    // Shown when the person has no playbooks of their own; it sits above "Shared with you" when some are shared.
    public ILocator Empty => page.GetByTestId("playbooks-empty");

    public ILocator GroupMine => page.GetByTestId("playbooks-group-mine");

    public ILocator GroupShared => page.GetByTestId("playbooks-group-shared");

    public ILocator Rows => page.GetByTestId("playbook-row");

    public ILocator NewPlaybook => page.GetByTestId("playbooks-new");

    // The row in a group ("mine" or "shared") whose name is exactly name.
    public ILocator Row(string kind, string name) =>
        (kind == "mine" ? GroupMine : GroupShared).GetByTestId("playbook-row")
            .Filter(new() { Has = page.GetByTestId("playbook-row-name").Filter(new() { HasTextRegex = new Regex($"^{Regex.Escape(name)}$") }) });

    public static ILocator TemplateTagOf(ILocator row) => row.GetByTestId("playbook-template-tag");

    public static ILocator OpenOf(ILocator row) => row.GetByTestId("playbook-row-open");

    public async Task GotoAsync() => await page.GotoAsync(PATH);
}

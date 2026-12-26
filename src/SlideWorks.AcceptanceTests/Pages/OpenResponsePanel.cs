using System.Text.RegularExpressions;

namespace SlideWorks.AcceptanceTests.Pages;

// The presenter's open-response panel (OPEN_PRESENTER_IDS in src/openResponses/presenter/testIds.ts).
public sealed class OpenResponsePanel(IPage page)
{
    private ILocator Root => page.GetByTestId("open-response-panel");

    public ILocator Phase => Root.GetByTestId("open-response-phase");

    public ILocator Guests => Root.GetByTestId("open-response-guests");

    public ILocator Entries => Root.GetByTestId(new Regex(@"^open-response-entry-\d+$"));

    public ILocator Entry(int number) => Root.GetByTestId($"open-response-entry-{number}");

    public ILocator Hide(int number) => Root.GetByTestId($"open-response-hide-{number}");

    public ILocator Restore(int number) => Root.GetByTestId($"open-response-restore-{number}");
}

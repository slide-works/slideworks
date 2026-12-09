namespace SlideWorks.AcceptanceTests.Pages;

// The share dialog opened from a playbook's editor.
public sealed class PlaybookShareDialog(IPage page)
{
    public ILocator Root => page.GetByTestId("playbook-share-dialog");
}

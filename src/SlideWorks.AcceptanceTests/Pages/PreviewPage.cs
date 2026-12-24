namespace SlideWorks.AcceptanceTests.Pages;

// /previews/<id>: a page preview, which only the person who made it can open.
public sealed class PreviewPage(IPage page)
{
    public const string PATH = "/previews";

    public ILocator Root => page.GetByTestId("preview-page");
}

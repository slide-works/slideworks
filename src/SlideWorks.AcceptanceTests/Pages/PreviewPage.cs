namespace SlideWorks.AcceptanceTests.Pages;

// /previews/<id>: a page preview, which only the person who made it can open.
public sealed class PreviewPage(IPage page)
{
    public const string PATH = "/previews";

    public ILocator Root => page.GetByTestId("preview-page");

    // The line under the title: the template and when it is deleted, or where the drawing stands.
    public ILocator Summary => page.GetByTestId("preview-summary");

    public ILocator OpenPageLink => page.GetByTestId("preview-open-page");

    public ILocator RefreshFailed => page.GetByTestId("preview-refresh-failed");

    public ILocator Gone => page.GetByTestId("preview-gone");

    public ILocator Slides => page.GetByTestId("preview-slide");

    // The button of each drawn slide.
    public ILocator OpenSlideButtons => page.GetByTestId("preview-open-slide");

    public ILocator Dialog => page.GetByTestId("preview-slide-dialog");

    public ILocator Notes => page.GetByTestId("preview-slide-notes");

    public ILocator PreviousButton => page.GetByTestId("preview-slide-previous");

    public ILocator NextButton => page.GetByTestId("preview-slide-next");

    public ILocator CloseButton => page.GetByTestId("preview-slide-close");
}

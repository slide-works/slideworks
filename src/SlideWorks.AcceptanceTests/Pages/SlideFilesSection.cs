namespace SlideWorks.AcceptanceTests.Pages;

// The open slide's files, under its speaker notes in the deck page's slide window.
public sealed class SlideFilesSection(IPage page)
{
    public ILocator Root => page.GetByTestId("slide-files");

    public ILocator Empty => Root.GetByTestId("slide-files-empty");

    public ILocator Rows => Root.GetByTestId("slide-file-row");

    public ILocator Open => Root.GetByTestId("slide-file-open");

    public ILocator Meta => Root.GetByTestId("slide-file-meta");

    public ILocator Download => Root.GetByTestId("slide-file-download");

    public ILocator Unlink => Root.GetByTestId("slide-file-unlink");

    public ILocator Add => Root.GetByTestId("slide-files-add");

    public ILocator Full => Root.GetByTestId("slide-files-full");

    public ILocator Input => Root.GetByTestId("slide-files-input");

    // "Use one from this deck", and the files it offers.
    public ILocator Use => Root.GetByTestId("slide-files-use");

    public ILocator Choices => Root.GetByTestId("slide-files-choice");

    // "Use one from this deck" has nothing to offer: every file already goes with this slide.
    public ILocator AllUsed => Root.GetByTestId("slide-files-all-used");

    public ILocator Error => Root.GetByTestId("slide-files-error");
}

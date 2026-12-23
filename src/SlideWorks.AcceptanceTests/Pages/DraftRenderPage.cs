namespace SlideWorks.AcceptanceTests.Pages;

// The draft render page at /render/draft, where an agent's preview script draws slides.json. The script opens the address
// try_page gave it, chooses the files through the two inputs and waits for data-settled.
public sealed class DraftRenderPage(IPage page)
{
    public ILocator Root => page.GetByTestId("draft-page");

    public ILocator SlidesInput => page.GetByTestId("draft-slides");

    public ILocator Slides => page.GetByTestId("draft-slide");

    public async Task ChooseSlidesAsync(string slidesJson) =>
        await SlidesInput.SetInputFilesAsync(new FilePayload
        {
            Name = "slides.json",
            MimeType = "application/json",
            Buffer = System.Text.Encoding.UTF8.GetBytes(slidesJson),
        });
}

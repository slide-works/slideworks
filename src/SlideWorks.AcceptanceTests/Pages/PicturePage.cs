using System.Text;

namespace SlideWorks.AcceptanceTests.Pages;

// The picture page at /render/picture#token=…, where an agent's draw.mjs draws a picture file at its slot's size. The script
// chooses the images and then the picture file through the two inputs and waits for data-settled; data-error says why a
// picture was refused.
public sealed class PicturePage(IPage page)
{
    public ILocator Root => page.GetByTestId("picture-page");

    public ILocator ImagesInput => page.GetByTestId("picture-images");

    public ILocator FileInput => page.GetByTestId("picture-file");

    // The drawn picture, at the slot's exact size.
    public ILocator Picture => page.GetByTestId("picture");

    public ILocator Error => page.GetByTestId("picture-error");

    public async Task ChooseFileAsync(string name, string json) =>
        await FileInput.SetInputFilesAsync(new FilePayload { Name = name, MimeType = "application/json", Buffer = Encoding.UTF8.GetBytes(json) });
}

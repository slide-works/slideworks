using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Infrastructure.Rendering;

namespace SlideWorks.WebApi.Tests.Render.Draft;

// The temporary copies the real draft engine makes of a drawing's files (SW-1720 C5). Each drawing here stops before the
// browser is needed; DraftEngineTests in the acceptance project draws for real.
public class DraftEngineFilesTests : ApiTestFixture
{
    private PlaywrightDraftEngine Engine => ActivatorUtilities.CreateInstance<PlaywrightDraftEngine>(Factory.Services);

    [Test]
    public async Task DrawSlide_WhenAFileNameIsOver255Bytes_ShouldRefuseWithoutTheName()
    {
        // 90 Thai letters are 270 bytes in UTF-8.
        var name = new string('ก', 90) + ".png";

        var error = await Should.ThrowAsync<RenderingFailedException>(() => DrawAsync(File(name), CancellationToken.None));

        error.Reason.ShouldBe("name: at most 255 bytes");
    }

    [Test]
    public async Task DrawSlide_WhenAFileNameHasAFolder_ShouldRefuse()
    {
        var error = await Should.ThrowAsync<RenderingFailedException>(() => DrawAsync(File("../chart.png"), CancellationToken.None));

        error.Reason.ShouldBe("name: must be a file name with no folder");
    }

    [Test]
    public async Task DrawSlide_WhenACopyCannotBeWritten_ShouldFailWithoutTheSystemsWords()
    {
        var file = new DrawFile("chart.png", "image/png", _ => Task.FromException<Stream>(new IOException("No space left for chart.png")));

        var error = await Should.ThrowAsync<RenderingFailedException>(() => DrawAsync(file, CancellationToken.None));

        error.Reason.ShouldBe("a file could not be written for the drawing");
        error.InnerException.ShouldBeNull();
    }

    [Test]
    public async Task DrawSlide_WhenCancelledWhileCopying_ShouldDeleteItsFolder()
    {
        using var cancel = new CancellationTokenSource();
        var source = new CancellingStream(cancel);
        var file = new DrawFile("chart.png", "image/png", _ => Task.FromResult<Stream>(source));

        await Should.ThrowAsync<OperationCanceledException>(() => DrawAsync(file, cancel.Token));

        var folder = Path.GetDirectoryName(source.Target).ShouldNotBeNull();
        Path.GetFileName(folder).ShouldStartWith("slideworks-draft-");
        Directory.Exists(folder).ShouldBeFalse();
    }

    private static DrawFile File(string name) => new(name, "image/png", _ => Task.FromResult<Stream>(new MemoryStream([1])));

    private Task<RenderedSlide> DrawAsync(DrawFile file, CancellationToken ct) =>
        Engine.DrawSlideAsync(new DraftSlideDrawing("talk", 0, "Release numbers", "[]", 1, [file.Name], [file]), ct);

    // Notes where it is copied to, and cancels the drawing instead of being copied.
    private sealed class CancellingStream(CancellationTokenSource cancel) : MemoryStream
    {
        public string? Target { get; private set; }

        public override Task CopyToAsync(Stream destination, int bufferSize, CancellationToken cancellationToken)
        {
            Target = ((FileStream)destination).Name;
            cancel.Cancel();
            return Task.FromCanceled(cancellationToken);
        }
    }
}

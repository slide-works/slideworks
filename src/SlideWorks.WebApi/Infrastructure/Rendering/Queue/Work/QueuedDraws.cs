using System.Globalization;
using System.Text.Json;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Features.Checks;
using SlideWorks.WebApi.Features.Templates.Layouts;

namespace SlideWorks.WebApi.Infrastructure.Rendering.Queue.Work;

// IServerDraws with server previews on: add a row, wait for a worker to draw it, read the result and delete the row and
// its blobs, however it ended. A failure to tidy up is only logged, and the row is left to the sweeper. A failure comes back as the exception and message the direct path throws. When the wait or
// ct ends first the row is cancelled, so the node drawing it can't write a result.
public sealed class QueuedDraws(
    IDrawJobs jobs,
    IBlobStore blobs,
    DrawTimes times,
    TimeProvider clock,
    IConfiguration configuration,
    ILogger<QueuedDraws> logger) : IServerDraws
{
    private const string FONT_TYPE = "font/woff2";

    private readonly TimeSpan _cardWait = RenderOptions.From(configuration).Timeout;

    public Task<byte[]> RenderCardAsync(string deckId, CancellationToken ct) =>
        DrawAsync(new CardWork(deckId), _cardWait, BytesAsync, ct);

    public Task<byte[]> RenderGenericCardAsync(CancellationToken ct) =>
        DrawAsync(new CardWork(null), _cardWait, BytesAsync, ct);

    public Task<RenderedSlide> RenderSlideAsync(string deckId, int slide, string? language, TimeSpan wait, CancellationToken ct) =>
        DrawAsync(new DeckSlideWork(deckId, slide, language), wait, SlideAsync, ct);

    public Task<byte[]> RenderPdfAsync(string deckId, CancellationToken ct) =>
        DrawAsync(new PdfWork(deckId), _cardWait * PlaywrightRenderEngine.PDF_DEADLINE_FACTOR, BytesAsync, ct);

    public async Task<double> MeasureFontAsync(byte[] woff2, CancellationToken ct)
    {
        var key = $"draws/fonts/{Guid.NewGuid():N}";
        try
        {
            using var content = new MemoryStream(woff2, writable: false);
            await blobs.PutAsync(key, content, FONT_TYPE, ct);
        }
        catch
        {
            await DeleteFontAsync(key);
            throw;
        }

        return await DrawAsync(
            new FontWork(key),
            PlaywrightRenderEngine.MEASURE_TIMEOUT,
            (done, _) => Task.FromResult(double.Parse(done.ResultJson!, CultureInfo.InvariantCulture)),
            ct);
    }

    public Task<RenderedSlide> RenderPageSlideAsync(PageSlideWork work, TimeSpan wait, CancellationToken ct) =>
        DrawAsync(work, wait, SlideAsync, ct);

    public Task<RenderedPicture> RenderPictureAsync(PictureWork work, TimeSpan wait, CancellationToken ct) =>
        DrawAsync(work, wait, PictureAsync, ct);

    public Task<RenderedLayout> RenderLayoutAsync(LayoutWork work, TimeSpan wait, CancellationToken ct) =>
        DrawAsync(work, wait, LayoutAsync, ct);

    private async Task<T> DrawAsync<T>(DrawWork work, TimeSpan wait, Func<DrawJobState, CancellationToken, Task<T>> read, CancellationToken ct)
    {
        long id;
        try
        {
            id = await jobs.AddAsync(work, wait, ct);
        }
        catch when (work is FontWork font)
        {
            await DeleteFontAsync(font.BlobKey);
            throw;
        }

        try
        {
            using var limit = new CancellationTokenSource(wait, clock);
            using var stop = CancellationTokenSource.CreateLinkedTokenSource(ct, limit.Token);
            try
            {
                return await read(await DoneAsync(id, work, stop.Token), stop.Token);
            }
            catch (OperationCanceledException) when (limit.IsCancellationRequested && !ct.IsCancellationRequested)
            {
                throw new TimeoutException(DirectFailures.TimedOut(work));
            }
        }
        finally
        {
            await ClearAsync(id, work);
        }
    }

    // Looks again after every change, and every DrawTimes.Look in case one was missed.
    private async Task<DrawJobState> DoneAsync(long id, DrawWork work, CancellationToken ct)
    {
        while (true)
        {
            ct.ThrowIfCancellationRequested();
            var state = await jobs.ReadAsync(id, ct);
            switch (state.State)
            {
                case DrawState.Done:
                    return state;
                case DrawState.Failed:
                    throw Failure(work, state);
                case DrawState.Cancelled:
                    throw new InvalidOperationException($"Drawing {id} was cancelled while its caller waited.");
                default:
                    await jobs.WaitForChangeAsync(id, null, times.Look, ct);
                    break;
            }
        }
    }

    private static Exception Failure(DrawWork work, DrawJobState state) => state.ErrorKind switch
    {
        DrawErrorKind.Rendering => new RenderingFailedException(state.Error!),
        DrawErrorKind.TimedOut => new TimeoutException(state.Error ?? DirectFailures.TimedOut(work)),
        DrawErrorKind.Unavailable => new RendererUnavailableException(state.Error!),
        DrawErrorKind.InvalidData => new InvalidDataException(state.Error),
        _ => new InvalidOperationException("A failed drawing has no error kind."),
    };

    // Cancelled first, so a node still drawing can't finish it after its result key was read. The row goes last: one whose
    // blob wouldn't go is how the sweeper finds that blob. Nothing here replaces what the caller is about to get.
    private async Task ClearAsync(long id, DrawWork work)
    {
        try
        {
            await jobs.CancelAsync(id);
            var state = await jobs.ReadAsync(id, CancellationToken.None);
            if (state.ResultKey != null)
            {
                await blobs.DeleteAsync(state.ResultKey, CancellationToken.None);
            }

            if (work is FontWork font)
            {
                await blobs.DeleteAsync(font.BlobKey, CancellationToken.None);
            }

            await jobs.RemoveAsync(id);
        }
        catch (Exception error)
        {
            LogClearFailure(id, error.GetType().Name);
        }
    }

    // A font that no row names yet, or ever will.
    private async Task DeleteFontAsync(string key)
    {
        try
        {
            await blobs.DeleteAsync(key, CancellationToken.None);
        }
        catch (Exception error)
        {
            LogFontLeft(error.GetType().Name);
        }
    }

    private void LogClearFailure(long jobId, string exceptionType) =>
        logger.LogWarning("Drawing {JobId}: not cleared away ({ExceptionType})", jobId, exceptionType);

    private void LogFontLeft(string exceptionType) =>
        logger.LogWarning("A font that was not queued was left in the blob store ({ExceptionType})", exceptionType);

    private async Task<byte[]> BytesAsync(DrawJobState done, CancellationToken ct)
    {
        var blob = await blobs.GetAsync(done.ResultKey!, ct) ?? throw new InvalidOperationException("A finished drawing has no bytes.");
        await using var content = blob.Content;
        using var bytes = new MemoryStream();
        await content.CopyToAsync(bytes, ct);
        return bytes.ToArray();
    }

    private async Task<RenderedSlide> SlideAsync(DrawJobState done, CancellationToken ct) =>
        new(await BytesAsync(done, ct), JsonSerializer.Deserialize<List<SlideFinding>>(done.ResultJson!, FindingJson.Options)!);

    private async Task<RenderedLayout> LayoutAsync(DrawJobState done, CancellationToken ct) =>
        new(await BytesAsync(done, ct), JsonSerializer.Deserialize<LayoutMeasurement>(done.ResultJson!, JsonSerializerOptions.Web)!);

    private async Task<RenderedPicture> PictureAsync(DrawJobState done, CancellationToken ct)
    {
        var size = JsonSerializer.Deserialize<PictureSize>(done.ResultJson!)!;
        return new RenderedPicture(await BytesAsync(done, ct), size.Width, size.Height);
    }
}

using SlideWorks.WebApi.Infrastructure.Rendering;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue.Work;

namespace SlideWorks.WebApi.Features.Previews.Mcp;

// Draws a started run's slides one at a time within what is left of the call, and always ends the run.
public sealed class PageSlidesRun(IPreviews previews, IServerDraws draws, PreviewRun run, CallClock clock)
{
    private const string TOO_SLOW = "Rendering failed: the slide took too long to draw.";

    // A timeout with less than this left is the call's time running out, not the slide's own limit.
    private static readonly TimeSpan SPENT = TimeSpan.FromSeconds(1);

    // How long ending the run may take, on a token of its own: the call's may be cancelled already.
    private static readonly TimeSpan END_LIMIT = TimeSpan.FromSeconds(10);

    private readonly List<int> _drawn = [];
    private readonly Dictionary<int, string> _failed = [];
    private PageSlidesStop _stop;
    private bool _current = true;

    public async Task<PageSlidesDrawn> DrawAsync(CancellationToken ct)
    {
        var finished = false;
        try
        {
            foreach (var number in run.ToDraw)
            {
                ct.ThrowIfCancellationRequested();
                await DrawSlideAsync(number, ct);
                if (!_current || _stop != PageSlidesStop.None)
                {
                    break;
                }
            }
            finished = _current && _stop == PageSlidesStop.None;
        }
        finally
        {
            using var own = new CancellationTokenSource(END_LIMIT);
            _current = await previews.EndAsync(run, finished, own.Token) && _current;
        }

        return new PageSlidesDrawn(_drawn, _failed, _stop, !_current);
    }

    private async Task DrawSlideAsync(int number, CancellationToken ct)
    {
        var left = clock.Left();
        if (left <= TimeSpan.Zero)
        {
            _stop = PageSlidesStop.OutOfTime;
            return;
        }
        _current = await previews.SlideDrawingAsync(run, number, ct);
        if (!_current)
        {
            return;
        }

        RenderedSlide slide;
        try
        {
            slide = await draws.RenderPageSlideAsync(new PageSlideWork(run.PreviewId, run.Run, number), left, ct);
        }
        catch (RenderingFailedException error) when (error.Reason == DrawSteps.REPLACED)
        {
            // Found by the node that drew: the whole call was taken over, so no slide of it failed.
            _current = false;
            return;
        }
        catch (RenderingFailedException error)
        {
            await FailAsync(number, error.Message, ct);
            return;
        }
        catch (TimeoutException) when (clock.Left() >= SPENT)
        {
            await FailAsync(number, TOO_SLOW, ct);
            return;
        }
        catch (TimeoutException)
        {
            _stop = PageSlidesStop.OutOfTime;
            return;
        }
        catch (DrawBusyException)
        {
            _stop = PageSlidesStop.Busy;
            return;
        }
        catch (RendererUnavailableException)
        {
            _stop = PageSlidesStop.Unavailable;
            return;
        }

        _current = await previews.SlideDrawnAsync(run, number, slide, ct);
        if (_current)
        {
            _drawn.Add(number);
        }
    }

    private async Task FailAsync(int number, string error, CancellationToken ct)
    {
        _failed[number] = error;
        _current = await previews.SlideFailedAsync(run, number, error, ct);
    }
}

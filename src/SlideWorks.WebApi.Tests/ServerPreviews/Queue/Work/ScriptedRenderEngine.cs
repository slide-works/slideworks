using SlideWorks.WebApi.Features.Checks;
using SlideWorks.WebApi.Infrastructure.Rendering;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Timing;

namespace SlideWorks.WebApi.Tests.ServerPreviews.Queue.Work;

// An engine that logs each drawing as "draw <name>", and can hold it, refuse it, or go on after it was told to stop.
public sealed class ScriptedRenderEngine(Inbox<string> log) : IRenderEngine
{
    private readonly Lock _lock = new();
    private readonly Dictionary<string, TaskCompletionSource> _releases = [];

    // Names whose drawing waits for Release.
    public Func<string, bool> Holds { get; set; } = _ => false;

    public Exception? Failure { get; set; }

    // A held drawing normally ends as soon as its token does; with this it waits for Release all the same.
    public bool IgnoresTheToken { get; set; }

    public static SlideFinding Finding { get; } = new(2, FindingRule.Overflow, FindingSeverity.Error, FindingSource.Measured, "title", "The title is too long.");

    public void Release(string name) => ReleaseOf(name).TrySetResult();

    public async Task<byte[]> RenderCardAsync(string deckId, CancellationToken ct) => await DrawAsync($"card {deckId}", ct);

    public async Task<byte[]> RenderGenericCardAsync(CancellationToken ct) => await DrawAsync("generic", ct);

    public async Task<RenderedSlide> RenderSlideAsync(string deckId, int slide, string? language, CancellationToken ct) =>
        new(await DrawAsync($"slide {deckId}:{slide}", ct), [Finding]);

    public async Task<byte[]> RenderPdfAsync(string deckId, CancellationToken ct)
    {
        await DrawAsync($"pdf {deckId}", ct);
        return FakeRenderEngine.PDF;
    }

    public async Task<double> MeasureFontAsync(byte[] woff2, CancellationToken ct)
    {
        await DrawAsync($"font {woff2.Length}", ct);
        return FakeRenderEngine.WIDTH / 3.0;
    }

    private async Task<byte[]> DrawAsync(string name, CancellationToken ct)
    {
        log.Add($"draw {name}");
        if (Holds(name))
        {
            await using var stopped = ct.Register(() =>
            {
                log.Add($"stopped {name}");
                if (!IgnoresTheToken)
                {
                    ReleaseOf(name).TrySetCanceled(ct);
                }
            });
            await ReleaseOf(name).Task;
            log.Add($"drawn {name}");
        }

        return Failure == null ? FakeRenderEngine.PNG : throw Failure;
    }

    private TaskCompletionSource ReleaseOf(string name)
    {
        lock (_lock)
        {
            if (!_releases.TryGetValue(name, out var release))
            {
                release = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
                _releases.Add(name, release);
            }

            return release;
        }
    }
}

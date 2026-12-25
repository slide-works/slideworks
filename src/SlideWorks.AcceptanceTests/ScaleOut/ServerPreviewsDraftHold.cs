using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;

namespace SlideWorks.AcceptanceTests.ScaleOut;

// Holds a pod's drawing open from outside the product: the pod answers its render browser's first request for the draft
// page, and every later one waits until Release, or until the browser gives the request up.
public sealed class ServerPreviewsDraftHold : IStartupFilter
{
    private readonly TaskCompletionSource _held = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private readonly TaskCompletionSource _released = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private int _asked;

    // Completes when a drawing is being held.
    public Task Held => _held.Task;

    public void Release() => _released.TrySetResult();

    public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
    {
        app.Use(async (context, rest) =>
        {
            if (context.Request.Path == "/render/draft" && Interlocked.Increment(ref _asked) > 1)
            {
                _held.TrySetResult();
                // The delay ends only when the browser gives up, which the second await then throws.
                await await Task.WhenAny(_released.Task, Task.Delay(Timeout.Infinite, context.RequestAborted));
            }
            await rest(context);
        });
        next(app);
    };
}

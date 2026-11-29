using SlideWorks.Core.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine;

namespace SlideWorks.WebApi.Tests.Support;

// ICaptionCleaner for tests of the caption pipeline. Unscripted it answers Cleaned with "{text}!". Reply(outcome, text) answers
// that outcome and text; Hold() makes every later call wait until Release(n) lets the n-th (from 0) go, or until its token is
// cancelled. With InlineRelease, Release(n) runs the call's continuations on the caller's thread, so what awaits the call has decided before Release returns. Requests and the tokens of the calls are kept in order.
public sealed class FakeCaptionCleaner : ICaptionCleaner
{
    private readonly Lock _gate = new();
    private readonly List<TaskCompletionSource> _gates = [];
    private bool _held;
    private CleanupOutcome? _outcome;
    private string _text = "";

    public bool Enabled { get; set; } = true;

    public bool InlineRelease { get; set; }

    public CollectedItems<CleanupRequest> Requests { get; } = new();

    public CollectedItems<CancellationToken> Tokens { get; } = new();

    public void Reply(CleanupOutcome outcome, string text)
    {
        lock (_gate)
        {
            _outcome = outcome;
            _text = text;
        }
    }

    public void Hold()
    {
        lock (_gate)
        {
            _held = true;
        }
    }

    public void Release(int index)
    {
        lock (_gate)
        {
            _gates[index].TrySetResult();
        }
    }

    public async Task<CleanupResult> CleanAsync(CleanupRequest request, CancellationToken cancellationToken)
    {
        TaskCompletionSource? gate = null;
        CleanupOutcome? outcome;
        string text;
        var inline = false;
        lock (_gate)
        {
            if (_held)
            {
                inline = InlineRelease;
                gate = new TaskCompletionSource(inline ? TaskCreationOptions.None : TaskCreationOptions.RunContinuationsAsynchronously);
                _gates.Add(gate);
            }
            outcome = _outcome;
            text = _text;
        }
        Requests.Add(request);
        Tokens.Add(cancellationToken);
        if (gate != null)
        {
            await using var _ = cancellationToken.Register(() => gate.TrySetCanceled(cancellationToken));
            await gate.Task;
        }
        return outcome is { } scripted
            ? new CleanupResult(scripted, text, "test-cleaner", 0)
            : new CleanupResult(CleanupOutcome.Cleaned, $"{request.Text}!", "test-cleaner", 0);
    }
}

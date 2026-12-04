using SlideWorks.Core.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine;

namespace SlideWorks.WebApi.Tests.Support;

// ITranslator for tests of the caption pipeline, scripted per target language. Unscripted it answers Translated with
// "{text} [{to}]". Hold(to) makes every later call for that language wait until ReleaseCall(to, n) lets the n-th (from 0)
// go; Fail(to, outcome) answers that outcome with no text until Recover(to); Throw(to) throws. Calls are kept in order, and WhenCalled
// completes once the language has had that many.
public sealed class GatedTranslator : ITranslator
{
    private readonly Lock _gate = new();
    private readonly HashSet<string> _held = new(StringComparer.Ordinal);
    private readonly Dictionary<string, List<TaskCompletionSource>> _gates = new(StringComparer.Ordinal);
    private readonly Dictionary<string, TranslationOutcome> _outcomes = new(StringComparer.Ordinal);
    private readonly HashSet<string> _throwing = new(StringComparer.Ordinal);

    public CollectedItems<TranslationRequest> Requests { get; } = new();

    public void Hold(string to)
    {
        lock (_gate)
        {
            _held.Add(to);
        }
    }

    public void ReleaseCall(string to, int index)
    {
        lock (_gate)
        {
            _gates[to][index].TrySetResult();
        }
    }

    public void Fail(string to, TranslationOutcome outcome)
    {
        lock (_gate)
        {
            _outcomes[to] = outcome;
        }
    }

    public void Recover(string to)
    {
        lock (_gate)
        {
            _outcomes.Remove(to);
        }
    }

    public void Throw(string to)
    {
        lock (_gate)
        {
            _throwing.Add(to);
        }
    }

    public Task WhenCalled(string to, int count) => Requests.WhenAsync(requests => requests.Count(request => request.To == to) >= count);

    public async Task<TranslationResult> TranslateAsync(TranslationRequest request, CancellationToken cancellationToken)
    {
        TaskCompletionSource? gate = null;
        TranslationOutcome? outcome;
        bool throws;
        lock (_gate)
        {
            if (_held.Contains(request.To))
            {
                gate = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
                if (!_gates.TryGetValue(request.To, out var gates))
                {
                    _gates[request.To] = gates = [];
                }
                gates.Add(gate);
            }
            outcome = _outcomes.TryGetValue(request.To, out var scripted) ? scripted : null;
            throws = _throwing.Contains(request.To);
        }
        Requests.Add(request);
        if (gate != null)
        {
            await using var _ = cancellationToken.Register(() => gate.TrySetCanceled(cancellationToken));
            await gate.Task;
        }
        if (throws)
        {
            throw new InvalidOperationException("The model is gone.");
        }
        return outcome is { } failed
            ? new TranslationResult(failed, null, "test-model", RouteKind.None, 0, 0, 0, false, 0, request.From)
            : new TranslationResult(TranslationOutcome.Translated, $"{request.Text} [{request.To}]", "test-model", RouteKind.None, 0, 0, 0, false, 0, request.From);
    }
}

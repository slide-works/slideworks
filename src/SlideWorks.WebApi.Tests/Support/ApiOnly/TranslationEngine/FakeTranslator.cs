using SlideWorks.Core.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine;

namespace SlideWorks.WebApi.Tests.Support.ApiOnly.TranslationEngine;

// ITranslator for tests of its callers (SW-943 K2): settable and recording. With no answer set it returns Translated
// with "{text} [{to}]", no model (Via None) and the request's From; Set fixes the result for every request, and SetAnswer
// computes it from each request. Every request is kept in Requests, in order. Add it with FakeTranslator.AddTo. The app
// is shared by a fixture's tests, so a test that sets an answer calls Reset when it is done.
public sealed class FakeTranslator : ITranslator
{
    private readonly Lock _gate = new();
    private readonly List<TranslationRequest> _requests = [];
    private Func<TranslationRequest, TranslationResult> _answer = Echo;

    public static void AddTo(IServiceCollection services)
        => services.AddSingleton<FakeTranslator>().AddSingleton<ITranslator>(provider => provider.GetRequiredService<FakeTranslator>());

    public IReadOnlyList<TranslationRequest> Requests
    {
        get
        {
            lock (_gate)
            {
                return [.. _requests];
            }
        }
    }

    public void Set(TranslationResult result) => SetAnswer(_ => result);

    public void SetAnswer(Func<TranslationRequest, TranslationResult> answer)
    {
        lock (_gate)
        {
            _answer = answer;
        }
    }

    public void Reset()
    {
        lock (_gate)
        {
            _answer = Echo;
            _requests.Clear();
        }
    }

    public Task<TranslationResult> TranslateAsync(TranslationRequest request, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        lock (_gate)
        {
            _requests.Add(request);
            return Task.FromResult(_answer(request));
        }
    }

    private static TranslationResult Echo(TranslationRequest request) =>
        new(TranslationOutcome.Translated, $"{request.Text} [{request.To}]", null, RouteKind.None, 0, 0, 0, false, 0, request.From);
}

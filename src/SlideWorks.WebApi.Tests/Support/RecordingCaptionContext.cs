using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Realtime.Captions;

namespace SlideWorks.WebApi.Tests.Support;

// ICaptionContextBuilder that keeps the recent finals each call was given, as (target language, finals), in call order. With Fails set every call throws.
public sealed class RecordingCaptionContext : ICaptionContextBuilder
{
    public bool Fails { get; set; }

    public CollectedItems<(string To, IReadOnlyList<string> Recent)> Calls { get; } = new();

    public Task<TranslationContext> BuildAsync(string deckId, int slide, string from, string to, IReadOnlyList<string> recentFinals, CancellationToken cancellationToken)
    {
        Calls.Add((to, recentFinals));
        if (Fails)
        {
            throw new InvalidOperationException("context unavailable");
        }
        return Task.FromResult(TranslationContext.None);
    }
}

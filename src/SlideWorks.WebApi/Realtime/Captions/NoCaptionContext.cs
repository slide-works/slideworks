using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.TranslationEngine;

namespace SlideWorks.WebApi.Realtime.Captions;

// TODO: build the context from the slide's lines, its stored translations and the recent finals
[RegisterSingleton(For = typeof(ICaptionContextBuilder))]
public sealed class NoCaptionContext : ICaptionContextBuilder
{
    public Task<TranslationContext> BuildAsync(string deckId, int slide, string from, string to, IReadOnlyList<string> recentFinals, CancellationToken cancellationToken)
        => Task.FromResult(TranslationContext.None);
}

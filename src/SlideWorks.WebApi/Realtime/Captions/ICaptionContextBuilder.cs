using SlideWorks.WebApi.Features.TranslationEngine;

namespace SlideWorks.WebApi.Realtime.Captions;

// What the translator may use besides the sentence (L9): the slide's lines, its glossary and the last finals.
public interface ICaptionContextBuilder
{
    Task<TranslationContext> BuildAsync(string deckId, int slide, string from, string to, IReadOnlyList<string> recentFinals, CancellationToken cancellationToken);
}

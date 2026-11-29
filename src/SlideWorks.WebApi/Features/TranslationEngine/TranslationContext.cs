namespace SlideWorks.WebApi.Features.TranslationEngine;

// What a model may use besides the sentence (SW-943 K2): the current slide's lines, its stored translations as a
// glossary and the last few sentences. An adapter that can't take them (TranslateGemma, D5) leaves them out.
public sealed record TranslationContext(
    IReadOnlyList<string> SlideLines,
    IReadOnlyList<GlossaryTerm> Glossary,
    IReadOnlyList<string> RecentLines)
{
    public static TranslationContext None { get; } = new([], [], []);
}

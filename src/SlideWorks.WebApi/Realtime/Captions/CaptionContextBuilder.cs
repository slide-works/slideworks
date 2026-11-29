using Agoda.IoC.Core;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Slides;
using SlideWorks.Core.Translations;
using SlideWorks.WebApi.Features.Slides;
using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Features.Translations;

namespace SlideWorks.WebApi.Realtime.Captions;

// Builds what the translator is told about a caption (SW-943 K2): the slide's lines in the spoken language, a glossary of
// those lines with the stored translation into the target (SW-883, through TranslationMerge), and the recent finals. Each line
// of a multi-line slot is its own term, keyed by its slot path; a line with no current stored translation has no term.
// It opens its own scope, so a singleton caller needs no ICurrentActor.
[RegisterSingleton(For = typeof(ICaptionContextBuilder))]
public sealed class CaptionContextBuilder(IServiceScopeFactory scopes) : ICaptionContextBuilder
{
    // Counted in text elements, as TextSlot.Length does, so Thai and emoji lines are not over-counted as UTF-16 units.
    public const int MAX_GLOSSARY_LINE = 80;
    public const int MAX_RECENT_FINALS = 3;

    public async Task<TranslationContext> BuildAsync(string deckId, int slide, string from, string to, IReadOnlyList<string> recentFinals, CancellationToken cancellationToken)
    {
        var recent = recentFinals.TakeLast(MAX_RECENT_FINALS).ToList();
        await using var scope = scopes.CreateAsyncScope();
        var merge = scope.ServiceProvider.GetRequiredService<TranslationMerge>();
        var snapshot = await merge.LoadAsync(deckId);
        if (slide < 1 || slide > snapshot.Slides.Count)
        {
            return TranslationContext.None with { RecentLines = recent };
        }

        var row = snapshot.Slides[slide - 1];
        var primary = snapshot.Settings.Primary;
        var sources = LinesIn(snapshot, row, primary, from);
        var targets = LinesIn(snapshot, row, primary, to).ToDictionary(l => l.Path, l => l.Text, StringComparer.Ordinal);
        var glossary = sources
            .Where(s => TextSlot.Length(s.Text) <= MAX_GLOSSARY_LINE && targets.TryGetValue(s.Path, out var target) && target.Length > 0)
            .Select(s => new GlossaryTerm(s.Text, targets[s.Path]))
            .DistinctBy(t => t.Source, StringComparer.Ordinal)
            .ToList();
        return new TranslationContext([.. sources.Select(s => s.Text)], glossary, recent);
    }

    // The slide's lines in a language: the primary text for the primary, else the current stored translations.
    private static List<(string Path, string Text)> LinesIn(DeckSnapshot snapshot, Slide slide, string primary, string language)
    {
        if (string.Equals(language, primary, StringComparison.Ordinal))
        {
            var layout = snapshot.Template.FindLayout(slide.Layout);
            return layout is null ? [] : [.. TranslatableLines.Of(layout, SlideJson.Slots(slide)).Select(l => (l.Path, l.Text))];
        }

        return [.. TranslationMerge.For(slide, snapshot.Template, snapshot.Settings, language).Lines
            .Where(l => l.State == LineState.Current && l.Translation is not null)
            .Select(l => (l.Path, l.Translation!))];
    }
}

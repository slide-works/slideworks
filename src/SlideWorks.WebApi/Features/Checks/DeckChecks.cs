using System.Text.Json;
using Agoda.IoC.Core;
using SlideWorks.Core.Translations;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.Translations;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Rendering;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue;

namespace SlideWorks.WebApi.Features.Checks;

// check_deck: the stored findings for the slides, plus (when measure is true) the findings each slide's render page measures.
// Editors only; anyone else gets "Deck not found". With translations on it checks the primary and then each language of the
// deck's list (or only the language asked for), stamping every finding with its language; stored checks run once, on the
// primary (D3), and a translation language renders only the slides with a current line in it (D4). A slide that fails to
// render is a renderFailed finding and the run goes on; no renderer, a render that times out, or a busy drawing queue stops
// the measuring and keeps what was collected.
[RegisterPerRequest]
public class DeckChecks(ICurrentActor actor, IDeckAccess access, IServerDraws draws, IStoredSlideChecks stored, TranslationMerge merge, ILogger<DeckChecks> logger)
{
    public async Task<DeckChecksResult> CheckAsync(string deckId, IReadOnlyList<int>? slides, bool measure, string? language = null)
    {
        var result = await RunAsync(deckId, slides, measure, language);

        // One line per call is the Measure (problems per deck, first call against last): counts only, never a token.
        var rules = string.Join(",", result.Findings.GroupBy(f => f.Rule).Select(g => $"{JsonNamingPolicy.CamelCase.ConvertName(g.Key.ToString())}={g.Count()}"));
        logger.LogInformation(
            "Checked deck {DeckId}: {Slides} slides, {Errors} errors, {Warnings} warnings, {Notes} notes, measured {Measured}; by rule {Rules}; languages {Languages}",
            deckId,
            result.Slides.Count,
            result.Findings.Count(f => f.Severity == FindingSeverity.Error),
            result.Findings.Count(f => f.Severity == FindingSeverity.Warning),
            result.Findings.Count(f => f.Severity == FindingSeverity.Note),
            result.Measured,
            rules,
            string.Join(",", result.Languages));
        return result;
    }

    private async Task<DeckChecksResult> RunAsync(string deckId, IReadOnlyList<int>? slides, bool measure, string? language)
    {
        if (!await access.CanEditAsync(deckId, actor))
        {
            throw new NotFoundException(DeckReader.NOT_FOUND);
        }

        // One snapshot for the whole call: the settings decide the languages, and its slides decide what each one renders.
        var snapshot = await merge.LoadAsync(deckId);
        var settings = snapshot.Settings;
        var requested = RequestedLanguage.For(settings, language);
        var languages = Languages(settings, language, requested);

        var count = snapshot.Slides.Count;
        var numbers = slides is { Count: > 0 } ? slides.Distinct().ToList() : Enumerable.Range(1, count).ToList();
        if (numbers.Any(n => n < 1 || n > count))
        {
            throw new BadRequestException($"slides: no slide {numbers.First(n => n < 1 || n > count)}");
        }

        var storedFindings = await stored.CheckAsync(deckId, numbers, CancellationToken.None);
        var findings = new List<SlideFinding>(settings.Enabled ? storedFindings.Select(f => f with { Language = settings.Primary }) : storedFindings);
        if (!measure)
        {
            return new DeckChecksResult(deckId, numbers, languages, SlideFinding.Sorted(findings), false, null);
        }

        // With translations off there is one pass, today's: the primary, unstamped, in the order asked. With them on, each
        // language renders its slides ascending.
        var ordered = settings.Enabled ? [.. numbers.Order()] : numbers;
        foreach (var code in settings.Enabled ? languages : [settings.Primary])
        {
            var primary = string.Equals(code, settings.Primary, StringComparison.Ordinal);
            var stamp = settings.Enabled ? code : null;
            var toRender = primary ? ordered : Translated(snapshot, code, ordered);
            var stoppedAt = await MeasureAsync(deckId, primary ? null : code, toRender, stamp, findings);
            if (stoppedAt is { } at)
            {
                var error = primary
                    ? $"Rendering stopped at slide {toRender[at]}, so {Unmeasured(toRender.Skip(at).ToList())} the stored checks."
                    : $"Rendering stopped at slide {toRender[at]} in {LanguageCatalogue.Find(code)!.EnglishName}, so that slide and everything after it were not measured.";
                return new DeckChecksResult(deckId, numbers, languages, SlideFinding.Sorted(findings), false, error);
            }
        }

        return new DeckChecksResult(deckId, numbers, languages, SlideFinding.Sorted(findings), true, null);
    }

    // The languages to check, in order: none while translations are off, else the one asked for (requested is null for the
    // primary), or the primary and then the deck's list.
    private static IReadOnlyList<string> Languages(TranslationSettings settings, string? language, string? requested)
    {
        if (!settings.Enabled)
        {
            return [];
        }

        return language is null ? [settings.Primary, .. settings.Languages] : [requested ?? settings.Primary];
    }

    // The requested slides that have at least one current line in the language: any other slide draws exactly as the primary does.
    private static List<int> Translated(DeckSnapshot snapshot, string code, IReadOnlyList<int> numbers)
    {
        var merged = TranslationMerge.Merge(snapshot, code).Slides;
        return [.. numbers.Where(n => merged[n - 1].Lines.Any(line => line.State == LineState.Current))];
    }

    // Renders the slides one at a time in the language (null for the primary), adding their findings stamped with stamp. It
    // answers the index of the slide where rendering stopped, or null when every slide was measured.
    private async Task<int?> MeasureAsync(string deckId, string? language, IReadOnlyList<int> numbers, string? stamp, List<SlideFinding> findings)
    {
        for (var i = 0; i < numbers.Count; i++)
        {
            var number = numbers[i];
            try
            {
                findings.AddRange((await draws.RenderSlideAsync(deckId, number, language, DrawLimits.CALL, CancellationToken.None)).Findings.Select(f => f with { Language = stamp }));
            }
            catch (RenderingFailedException error)
            {
                findings.Add(new SlideFinding(
                    number,
                    FindingRule.RenderFailed,
                    SlideFinding.SeverityOf(FindingRule.RenderFailed),
                    FindingSource.Measured,
                    "slide",
                    $"This slide didn't render: {error.Reason}. Fix what the reason names, then check again.",
                    stamp));
            }
            catch (Exception error) when (error is RendererUnavailableException or TimeoutException or DrawBusyException)
            {
                return i;
            }
        }

        return null;
    }

    // "slide 5 has only", "slides 4, 5 and 9 have only", or "slides 4–12 have only" for a run of three or more.
    private static string Unmeasured(IReadOnlyList<int> left)
    {
        if (left.Count == 1)
        {
            return $"slide {left[0]} has only";
        }

        var contiguous = left.Count >= 3 && left.Zip(left.Skip(1), (a, b) => b == a + 1).All(x => x);
        var names = contiguous ? $"{left[0]}–{left[^1]}" : $"{string.Join(", ", left.Take(left.Count - 1))} and {left[^1]}";
        return $"slides {names} have only";
    }
}

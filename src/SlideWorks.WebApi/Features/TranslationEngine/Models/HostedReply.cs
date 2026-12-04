using System.Text.Json;
using System.Text.RegularExpressions;
using SlideWorks.Core.Translations;

namespace SlideWorks.WebApi.Features.TranslationEngine.Models;

// Reads an OpenRouter model's reply (OpenRouterAdapter asks for {"translation": "..."}) and refuses one that is not a
// translation, so a chat model's answer to the speech ("I can only translate the caption text, so ...") never reaches a
// screen. A reply is refused when:
// - it is not that JSON (a ```json fence or text around the object is allowed), or the translation is empty;
// - the translation is far longer than the text (more than 4 times plus 40 characters, which leaves room for a short CJK
//   source read out in a Latin language);
// - the target is not written in Latin script and the translation has 3 or more Latin words that are not in the text, the
//   glossary or the slide: the model wrote English around the translation.
// The reason is a fixed word for the log; the text itself is never logged (D18).
public static partial class HostedReply
{
    public const int MAX_STRAY_LATIN_WORDS = 2;

    private const int LENGTH_FACTOR = 4;
    private const int LENGTH_SLACK = 40;

    public static Reading Read(string content, TranslationRequest request)
    {
        if (TranslationOf(content) is not { Length: > 0 } translation)
        {
            return Reading.Refused("not-json");
        }
        if (translation.Length > request.Text.Length * LENGTH_FACTOR + LENGTH_SLACK)
        {
            return Reading.Refused("too-long");
        }
        if (LanguageCatalogue.Find(request.To) is { } target && target.Script != "latin" && StrayLatinWords(translation, request) > MAX_STRAY_LATIN_WORDS)
        {
            return Reading.Refused("stray-latin");
        }
        return new Reading(translation, null);
    }

    private static string? TranslationOf(string content)
    {
        var start = content.IndexOf('{');
        var end = content.LastIndexOf('}');
        if (start < 0 || end <= start)
        {
            return null;
        }
        try
        {
            using var document = JsonDocument.Parse(content[start..(end + 1)]);
            return document.RootElement.ValueKind == JsonValueKind.Object
                && document.RootElement.TryGetProperty("translation", out var translation)
                && translation.ValueKind == JsonValueKind.String
                ? translation.GetString()!.Trim()
                : null;
        }
        catch (JsonException)
        {
            return null;
        }
    }

    private static int StrayLatinWords(string translation, TranslationRequest request)
    {
        var known = request.Context.Glossary.SelectMany(term => new[] { term.Source, term.Target })
            .Concat(request.Context.SlideLines)
            .Append(request.Text)
            .SelectMany(source => LatinWord().Matches(source).Select(word => word.Value))
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        return LatinWord().Matches(translation).Count(word => !known.Contains(word.Value));
    }

    [GeneratedRegex(@"[A-Za-z][A-Za-z']+")]
    private static partial Regex LatinWord();

    // The translation, or null with the reason it was refused.
    public sealed record Reading(string? Translation, string? Refusal)
    {
        public static Reading Refused(string reason) => new(null, reason);
    }
}

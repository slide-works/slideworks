using SlideWorks.Core.Translations;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.TranslationEngine.Settings;

// Sorting and checking the two language codes of a pair override (SW-943 K9). The pair is stored once with A < B by
// ordinal compare, so th/en and en/th name one row.
public static class PairCodes
{
    public const string SAME = "Pick two different languages.";

    // The two codes in ordinal order.
    public static (string A, string B) Sorted(string a, string b)
        => string.CompareOrdinal(a, b) <= 0 ? (a, b) : (b, a);

    // Refuses with BadRequestException (K9 wording) unless the two are different catalogue languages, and answers them sorted.
    public static (string A, string B) Validated(string? a, string? b)
    {
        if (string.Equals(a, b, StringComparison.Ordinal))
        {
            throw new BadRequestException(SAME);
        }
        var first = a is null ? null : LanguageCatalogue.Find(a);
        if (first is null)
        {
            throw new BadRequestException(Unsupported(a));
        }
        var second = b is null ? null : LanguageCatalogue.Find(b);
        if (second is null)
        {
            throw new BadRequestException(Unsupported(b));
        }
        return Sorted(first.Code, second.Code);
    }

    private static string Unsupported(string? code) => $"{code} isn't a supported language.";
}

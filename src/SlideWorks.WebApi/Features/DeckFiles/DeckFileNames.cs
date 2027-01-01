using System.Globalization;

namespace SlideWorks.WebApi.Features.DeckFiles;

// What a deck file may be called and how its name and size read. Pure.
public static class DeckFileNames
{
    private const int EXTENSION_MAX = 20;
    private const int KIND_MAX = 5;
    private const long KB = 1024;
    private const long MB = 1024 * 1024;

    // PageFileRules.CheckName's rule: a label, never a path.
    public static string Check(string? name)
        => name is { Length: > 0 and <= DeckFileLimits.NAME_MAX } and not "." and not ".."
            && !name.Any(c => c is '/' or '\\' || char.IsControl(c))
            ? name
            : throw DeckFileRefusals.NameInvalid();

    // Two names are the same name when their keys are equal.
    public static string KeyOf(string name) => name.ToLowerInvariant();

    // The extension in capitals when it has 1 to 5 letters or digits, else FILE.
    public static string KindOf(string name)
    {
        var dot = name.LastIndexOf('.');
        var extension = dot < 0 ? "" : name[(dot + 1)..];
        return extension.Length is > 0 and <= KIND_MAX && extension.All(char.IsLetterOrDigit)
            ? extension.ToUpperInvariant()
            : "FILE";
    }

    public static string SizeLabel(long bytes) => bytes switch
    {
        < KB => string.Create(CultureInfo.InvariantCulture, $"{bytes} B"),
        // Under a MB only while the KB shown stays under 1024.
        _ when Math.Round(bytes / (double)KB, 1, MidpointRounding.AwayFromZero) < KB => string.Create(CultureInfo.InvariantCulture, $"{bytes / (double)KB:0.#} KB"),
        _ => string.Create(CultureInfo.InvariantCulture, $"{bytes / (double)MB:0.#} MB"),
    };

    // name when no name in taken is the same, else the first free "stem (n).ext" that fits NAME_MAX. The stem loses whole
    // characters as a reader sees them. An extension of more than 20 characters counts as part of the name.
    public static string FirstFree(string name, IEnumerable<string> taken)
    {
        var keys = taken.Select(KeyOf).ToHashSet(StringComparer.Ordinal);
        if (!keys.Contains(KeyOf(name)))
        {
            return name;
        }

        var dot = name.LastIndexOf('.');
        var split = dot > 0 && name.Length - dot - 1 <= EXTENSION_MAX ? dot : name.Length;
        var stem = name[..split];
        var extension = name[split..];
        var number = 1;
        string candidate;
        do
        {
            number++;
            var suffix = string.Create(CultureInfo.InvariantCulture, $" ({number}){extension}");
            candidate = Cut(stem, DeckFileLimits.NAME_MAX - suffix.Length) + suffix;
        }
        while (keys.Contains(KeyOf(candidate)));

        return candidate;
    }

    private static string Cut(string text, int max)
        => text.Length <= max ? text : text[..StringInfo.ParseCombiningCharacters(text).Last(start => start <= max)];
}

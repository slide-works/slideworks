using System.Text.RegularExpressions;

namespace SlideWorks.WebApi.Features.TranslationEngine.Settings;

// The Id of an OpenRouter model an admin adds (SW-1261 C4, D17): "or-" and the part of the OpenRouter name after its last
// "/", lowercased, with each run of characters outside [a-z0-9.] as one "-", cut to 100 characters, and the first free
// "-2", "-3", … appended when that Id is taken. Pure.
public static partial class HostedModelIds
{
    private const int MAX_BASE_LENGTH = 100;

    public static string For(string remoteModel, IReadOnlySet<string> taken)
    {
        var name = remoteModel[(remoteModel.LastIndexOf('/') + 1)..].ToLowerInvariant();
        var slug = Unsafe().Replace(name, "-").Trim('-');
        var id = ("or-" + slug)[..Math.Min(MAX_BASE_LENGTH, 3 + slug.Length)];
        if (!taken.Contains(id))
        {
            return id;
        }
        var suffix = 2;
        while (taken.Contains($"{id}-{suffix}"))
        {
            suffix++;
        }
        return $"{id}-{suffix}";
    }

    [GeneratedRegex("[^a-z0-9.]+")]
    private static partial Regex Unsafe();
}

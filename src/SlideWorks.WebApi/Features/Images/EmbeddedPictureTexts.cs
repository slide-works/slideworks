using System.Reflection;
using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Features.Images;

// IPictureTexts over the contracts/pictures/*.md files embedded in this assembly. The kind is looked up by name, never
// used to build a resource name.
[RegisterSingleton(For = typeof(IPictureTexts))]
public sealed class EmbeddedPictureTexts : IPictureTexts
{
    private const string PREFIX = "SlideWorks.WebApi.Features.Images.Pictures.";

    private readonly Dictionary<string, Lazy<string>> _texts = Assembly.GetExecutingAssembly().GetManifestResourceNames()
        .Where(n => n.StartsWith(PREFIX, StringComparison.Ordinal) && n.EndsWith(".md", StringComparison.Ordinal))
        .ToDictionary(n => n[PREFIX.Length..^".md".Length], n => new Lazy<string>(() => Read(n)), StringComparer.Ordinal);

    public string? TextOf(string kind) => _texts.TryGetValue(kind, out var text) ? text.Value : null;

    private static string Read(string resource)
    {
        using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(resource)
            ?? throw new InvalidOperationException($"{resource} is not embedded in the WebApi assembly.");
        using var reader = new StreamReader(stream);
        return reader.ReadToEnd();
    }
}

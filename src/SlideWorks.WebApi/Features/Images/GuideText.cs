using System.Reflection;

namespace SlideWorks.WebApi.Features.Images;

// image_guide's general guide, read once per process. Off is contracts/image-guide.md as it is. On, for server previews,
// is the same text with sections 4 and 6, which tell an agent how to draw, replaced by those of image-guide-server.md.
public static class GuideText
{
    // Goes before a kind's guide when the server draws: the kinds speak of files beside the picture's JSON file.
    private const string SERVER_FILES = "Where this guide says a file beside the JSON file, send the image to the upload address and use its name.";

    private const string SECTION = "## ";

    private static readonly Lazy<string> OFF = new(() => Read("image-guide.md"));
    private static readonly Lazy<string> ON = new(() => Replace(Off, Read("image-guide-server.md")));

    public static string Off => OFF.Value;

    public static string On => ON.Value;

    public static string ServerKind(string kindGuide) => $"{SERVER_FILES}\n\n{kindGuide}";

    // Each of the server text's sections takes the place of the one with the same heading number.
    private static string Replace(string guide, string server)
    {
        var replacements = Sections(server).ToDictionary(Number, StringComparer.Ordinal);
        var sections = Sections(guide)
            .Select(section => replacements.Remove(Number(section), out var replacement) ? replacement : section)
            .ToList();
        return replacements.Count == 0
            ? $"{string.Join("\n\n", sections.Select(section => section.TrimEnd()))}\n"
            : throw new InvalidOperationException("image-guide-server.md has a section that image-guide.md lacks.");
    }

    // The text before the first "## " heading, then each heading with what follows it.
    private static List<string> Sections(string text)
    {
        var sections = new List<string>();
        var lines = new List<string>();
        foreach (var line in text.ReplaceLineEndings("\n").Split('\n'))
        {
            if (line.StartsWith(SECTION, StringComparison.Ordinal) && lines.Count > 0)
            {
                sections.Add(string.Join("\n", lines));
                lines.Clear();
            }
            lines.Add(line);
        }
        sections.Add(string.Join("\n", lines));
        return sections;
    }

    // "## 4." of "## 4. How".
    private static string Number(string section) => section[..(section.IndexOf('.', StringComparison.Ordinal) + 1)];

    private static string Read(string file)
    {
        using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream($"SlideWorks.WebApi.Features.Images.{file}")
            ?? throw new InvalidOperationException($"{file} is not embedded in the WebApi assembly.");
        using var reader = new StreamReader(stream);
        return reader.ReadToEnd();
    }
}

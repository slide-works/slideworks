using System.Reflection;
using System.Text.Json;
using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Look.Views;

namespace SlideWorks.WebApi.Features.Images;

// Fills in the embedded draw.mjs (C6). The value goes in as one JSON object, whose encoder escapes quotes, angle brackets and
// every character outside ASCII, so a name can't break out of the script.
[RegisterSingleton]
public class DrawScript
{
    public const string NAME = "draw.mjs";

    private const string PLACEHOLDER = "__PICTURE__";
    private static readonly JsonSerializerOptions JSON = new(JsonSerializerDefaults.Web);

    private readonly string _template = Read();

    public string Fill(string drawUrl, LookView look)
        => _template.Replace(PLACEHOLDER, JsonSerializer.Serialize(new { url = drawUrl, look }, JSON), StringComparison.Ordinal);

    private static string Read()
    {
        using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("SlideWorks.WebApi.Features.Images.draw.mjs")
            ?? throw new InvalidOperationException("draw.mjs is not embedded in the WebApi assembly.");
        using var reader = new StreamReader(stream);
        return reader.ReadToEnd();
    }
}

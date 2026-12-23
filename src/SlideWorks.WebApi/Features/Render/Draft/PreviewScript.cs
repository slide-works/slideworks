using System.Reflection;
using System.Text.Json;
using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Features.Render.Draft;

// Fills in the embedded preview.mjs. The values go in as one JSON object, whose encoder escapes quotes, angle brackets and
// every character outside ASCII, so a name can't break out of the script.
[RegisterSingleton]
public class PreviewScript
{
    private const string PLACEHOLDER = "__PREVIEW__";
    private static readonly JsonSerializerOptions JSON = new(JsonSerializerDefaults.Web);

    private readonly string _template = Read();

    public string Fill(string renderUrl, string pageName, string templateName)
        => _template.Replace(PLACEHOLDER, JsonSerializer.Serialize(new { url = renderUrl, page = pageName, template = templateName }, JSON), StringComparison.Ordinal);

    private static string Read()
    {
        using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("SlideWorks.WebApi.Features.Render.Draft.preview.mjs")
            ?? throw new InvalidOperationException("preview.mjs is not embedded in the WebApi assembly.");
        using var reader = new StreamReader(stream);
        return reader.ReadToEnd();
    }
}

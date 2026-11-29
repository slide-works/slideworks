using System.Reflection;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.TranslationEngine.Admin;

// The admin translations samples of src/contracts/screens, which SlideWorks.WebApi.csproj embeds for the stub services:
// a change to a sample file changes what its stub answers.
// TODO: goes, with its csproj lines, when the real services replace the stubs.
public static class TranslationEngineSamples
{
    public const string VIEW = "admin-translations.json";
    public const string TRY = "admin-translations-try.json";

    private static readonly JsonSerializerOptions JSON = new(JsonSerializerDefaults.Web)
    {
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase, allowIntegerValues: false) },
    };

    // A sample as its record, read the way the wire is written.
    public static T Read<T>(string file)
    {
        var resource = "SlideWorks.WebApi.Features.TranslationEngine.Samples." + file;
        using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(resource)
            ?? throw new InvalidOperationException($"{resource} is not embedded in the WebApi assembly.");
        return JsonSerializer.Deserialize<T>(stream, JSON) ?? throw new InvalidOperationException($"The JSON for {typeof(T).Name} is null.");
    }
}

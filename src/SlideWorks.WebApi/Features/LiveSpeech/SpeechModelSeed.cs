using System.Reflection;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.LiveSpeech;

// Reads src/contracts/speech-models.seed.json, embedded in the assembly. Pure: no database. The speech-model service seeds the
// SpeechModels table from it when the table is empty.
public static class SpeechModelSeed
{
    private const string RESOURCE = "SlideWorks.WebApi.Features.LiveSpeech.speech-models.seed.json";

    private static readonly JsonSerializerOptions JSON = new(JsonSerializerDefaults.Web)
    {
        UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow,
    };

    public static IReadOnlyList<SpeechModelSeedEntry> Load()
    {
        using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(RESOURCE)
            ?? throw new InvalidOperationException($"{RESOURCE} is not embedded in the WebApi assembly.");
        return JsonSerializer.Deserialize<List<SpeechModelSeedEntry>>(stream, JSON) ?? throw new InvalidOperationException("The speech model seed is null.");
    }
}

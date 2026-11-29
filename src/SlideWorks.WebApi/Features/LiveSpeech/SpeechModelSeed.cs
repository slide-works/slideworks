using System.Reflection;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.LiveSpeech;

// A file of a seeded model, as src/contracts/speech-models.seed.json writes it.
public sealed record SpeechModelSeedFile(string Role, string Name, string Url, long Bytes, string Sha256);

// One entry of the seed file: an admin model input plus whether the model starts active. Purpose is the wire word ("stt" or "vad").
public sealed record SpeechModelSeedEntry(
    string Id,
    string Purpose,
    string Engine,
    string ModelType,
    IReadOnlyList<string> Languages,
    IReadOnlyList<SpeechModelSeedFile> Files,
    string? Licence,
    bool Active);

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

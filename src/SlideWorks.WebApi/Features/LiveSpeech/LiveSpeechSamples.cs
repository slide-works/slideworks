using System.Reflection;
using System.Text.Json;

namespace SlideWorks.WebApi.Features.LiveSpeech;

// The live speech samples of src/contracts/screens, which SlideWorks.WebApi.csproj embeds for the stub services: a change
// to a sample file changes what its stub answers.
// TODO: goes, with its csproj lines, when the real services replace the stubs.
public static class LiveSpeechSamples
{
    public const string SPEECH_MODELS = "speech-models.json";
    public const string ADMIN_SPEECH = "admin-speech.json";
    public const string PAIRING = "pairing.json";
    public const string PAIR_EXCHANGE = "pair-exchange.json";
    public const string SPEAKER_VIEW_TOKEN = "speaker-view-token.json";

    // A sample as its record, read the way the wire is written.
    public static T Read<T>(string file)
    {
        var resource = "SlideWorks.WebApi.Features.LiveSpeech.Samples." + file;
        using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(resource)
            ?? throw new InvalidOperationException($"{resource} is not embedded in the WebApi assembly.");
        return JsonSerializer.Deserialize<T>(stream, JsonSerializerOptions.Web) ?? throw new InvalidOperationException($"The JSON for {typeof(T).Name} is null.");
    }
}

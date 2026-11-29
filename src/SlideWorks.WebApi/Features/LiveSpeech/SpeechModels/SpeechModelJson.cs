using System.Text.Json;

namespace SlideWorks.WebApi.Features.LiveSpeech.SpeechModels;

// The JSON a SpeechModels row keeps its languages and files in (L8), and the reading back of it.
public static class SpeechModelJson
{
    private static readonly JsonSerializerOptions OPTIONS = new(JsonSerializerDefaults.Web);

    public static string Write<T>(T value) => JsonSerializer.Serialize(value, OPTIONS);

    public static IReadOnlyList<string> Languages(string json)
        => JsonSerializer.Deserialize<List<string>>(json, OPTIONS) ?? throw new InvalidOperationException("A speech model has no languages list.");

    public static IReadOnlyList<SpeechModelFile> Files(string json)
        => JsonSerializer.Deserialize<List<SpeechModelFile>>(json, OPTIONS) ?? throw new InvalidOperationException("A speech model has no files list.");

    // The wire word of a purpose, as the row's check constraint holds it.
    public static string Word(SpeechModelPurpose purpose) => purpose == SpeechModelPurpose.Stt ? "stt" : "vad";

    public static SpeechModelPurpose Purpose(string word) => word switch
    {
        "stt" => SpeechModelPurpose.Stt,
        "vad" => SpeechModelPurpose.Vad,
        _ => throw new InvalidOperationException($"'{word}' is not a speech model purpose."),
    };
}

namespace SlideWorks.WebApi.Features.LiveSpeech;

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

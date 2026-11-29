namespace SlideWorks.WebApi.Features.LiveSpeech.SpeechModels;

// One active model in the manifest (L4). Engine is "sherpa-onnx"; ModelType is the sherpa-onnx model type; Bytes is the
// sum of the files. A vad model has no languages.
public sealed record SpeechModelView(
    string Id,
    SpeechModelPurpose Purpose,
    string Engine,
    string ModelType,
    IReadOnlyList<string> Languages,
    IReadOnlyList<SpeechModelFile> Files,
    long Bytes,
    string? Licence);

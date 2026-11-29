namespace SlideWorks.WebApi.Features.LiveSpeech.SpeechModels;

// One row of the admin list (L5). AddedLabel is a server-made date label.
public sealed record AdminSpeechModel(
    string Id,
    SpeechModelPurpose Purpose,
    IReadOnlyList<string> Languages,
    long Bytes,
    bool Active,
    string? Licence,
    string AddedLabel);

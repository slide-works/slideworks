using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.LiveSpeech.SpeechModels;

// POST /api/admin/speech/models (L5): a model to add to the list, inactive until an admin makes it active.
public sealed record AdminSpeechModelInput(
    string? Id,
    [property: JsonRequired] SpeechModelPurpose Purpose,
    string Engine,
    string ModelType,
    IReadOnlyList<string>? Languages,
    IReadOnlyList<SpeechModelFile>? Files,
    string? Licence);

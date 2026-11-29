namespace SlideWorks.WebApi.Features.LiveSpeech.SpeechModels;

// GET /api/speech/models (src/contracts/screens/speech-models.json, L4): the active models only, at most one stt per
// language and exactly one vad.
public sealed record SpeechModelsView(IReadOnlyList<SpeechModelView> Models);

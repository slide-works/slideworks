namespace SlideWorks.WebApi.Features.LiveSpeech;

// A file of a seeded model, as src/contracts/speech-models.seed.json writes it.
public sealed record SpeechModelSeedFile(string Role, string Name, string Url, long Bytes, string Sha256);

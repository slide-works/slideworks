namespace SlideWorks.WebApi.Features.LiveSpeech.SpeechModels;

// One file of a speech model (L4). Role is encoder, decoder, joiner, tokens or vad; Url is a full https URL pinned to a
// revision; Sha256 is lower-case hex.
public sealed record SpeechModelFile(string? Role, string? Name, string? Url, long Bytes, string? Sha256);

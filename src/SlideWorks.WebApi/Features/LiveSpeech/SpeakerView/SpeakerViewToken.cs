namespace SlideWorks.WebApi.Features.LiveSpeech.SpeakerView;

// POST /api/decks/{id}/speaker-view (src/contracts/screens/speaker-view-token.json, L7): the render URL with the token in
// its fragment, and how long the token lives.
public sealed record SpeakerViewToken(string Url, int ExpiresInSeconds);

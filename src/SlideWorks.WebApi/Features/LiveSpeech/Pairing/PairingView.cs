namespace SlideWorks.WebApi.Features.LiveSpeech.Pairing;

// POST /api/auth/device-sessions/pairings (src/contracts/screens/pairing.json, L6 as amended): the URL the QR shows,
// "<public origin>/app/pair#code=<code>", and how long the code lives.
public sealed record PairingView(string PairUrl, int ExpiresInSeconds);

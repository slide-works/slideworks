namespace SlideWorks.WebApi.Features.LiveSpeech.Pairing;

// POST /api/auth/device-sessions/pair (L6). Nullable so a missing field is the service's pair_expired or invalid_request,
// never the framework's 400.
public sealed record PairRequest(string? Code, string? DeviceName);

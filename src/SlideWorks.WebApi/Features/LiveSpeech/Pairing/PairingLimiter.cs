using Agoda.IoC.Core;
using SlideWorks.WebApi.Infrastructure.RateLimits;

namespace SlideWorks.WebApi.Features.LiveSpeech.Pairing;

// POST /api/auth/device-sessions/pair is anonymous and every attempt with a known code takes SQLite's write lock, so a
// flood from one caller is capped here, apart from the sign-in exchange's budget (K4) so neither starves the other.
[RegisterSingleton(Concrete = true)]
public class PairingLimiter(TimeProvider clock) : FixedWindowLimiter(clock, PER_MINUTE)
{
    public const int PER_MINUTE = 10;
}

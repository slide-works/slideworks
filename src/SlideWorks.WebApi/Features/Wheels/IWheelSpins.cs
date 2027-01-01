using SlideWorks.WebApi.Features.Wheels.Contracts;
using SlideWorks.WebApi.Realtime.Presenting;

namespace SlideWorks.WebApi.Features.Wheels;

public interface IWheelSpins
{
    // Spins the deck's wheel from where the caller says it is, and stores nothing. A wheel that can't spin comes back
    // unspun. A key that is no live wheel slide of the deck is not found.
    Task<PresentationWheel> SpinAsync(string deckId, string key, WheelSoFar soFar);
}

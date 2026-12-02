using Agoda.IoC.Core;
using SlideWorks.WebApi.Realtime.LiveState;

namespace SlideWorks.WebApi.Realtime.Captions;

// One lock per deck for the captions room and the control rules that touch it (D41): the control check, the room change and
// the hand-over on TakeControl run under it, so a call from a phone that has just lost control can't change the room after
// the take. It is the ILiveLocks lock captions:<deck id>, so it holds across pods. Held for the length of one hub call or one
// sweep. A holder may be inside an outbound SendAsync to a joiner, so a slow write can stall this deck's gate for its length;
// it never waits for a client to process a message or call back in, and other decks have their own locks. Waiting longer than
// the lock's wait limit throws LiveUnavailableException. (Callers also check the role first, so an anonymous caller naming
// arbitrary decks never gets here.)
[RegisterSingleton(For = typeof(ICaptionsDeckGate))]
public sealed class CaptionsDeckGate(ILiveLocks locks) : ICaptionsDeckGate
{
    public Task<IAsyncDisposable> LockAsync(string deckId) => locks.AcquireAsync(LiveKeys.CaptionsLock(deckId));
}

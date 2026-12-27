using System.Net;
using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Join;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.RateLimits;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Features.Quiz;

// The guest name routes' checks over IQuizPlayers (C8), in the poll's order (GuestPolls): a caller whose join-code misses are
// used up is 429 too_many_attempts; no sw_guest cookie is 400 no_guest; a code with no session, or a guest without a seat
// in it, is 404 no_session and a miss; a deck that isn't live is 404 no_session without one, because its code is known.
// Nothing before the seam writes anything.
[RegisterPerRequest]
public class GuestQuizNames(GuestPollViews views, IQuizPlayers players, IJoinLookupLimiter limiter)
{
    public async Task<QuizNameResult> SetNameAsync(string code, string? guestId, string? name, IPAddress? caller)
    {
        var (deckId, sessionId, guest) = await SeatAsync(code, guestId, caller);
        return await players.SetNameAsync(deckId, sessionId, guest, name);
    }

    public async Task<string> SuggestAsync(string code, string? guestId, IPAddress? caller)
    {
        var (_, sessionId, guest) = await SeatAsync(code, guestId, caller);
        return await players.SuggestAsync(sessionId, guest);
    }

    private async Task<(string DeckId, Guid SessionId, string GuestId)> SeatAsync(string code, string? guestId, IPAddress? caller)
    {
        var key = CallerKey.For(caller);
        if (limiter.OverMissLimit(key))
        {
            throw new TooManyRequestsException(GuestViews.TOO_MANY_ATTEMPTS);
        }
        var guest = guestId ?? throw new BadRequestException(GuestPolls.NO_GUEST);
        var seat = await views.SeatAsync(code, guest);
        if (seat is null)
        {
            limiter.RecordMiss(key);
        }
        return seat?.SessionId is { } sessionId
            ? (seat.DeckId, sessionId, guest)
            : throw new NotFoundException(GuestViews.NO_SESSION);
    }
}

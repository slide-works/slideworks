using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Features.DeviceSessions.Views;
using SlideWorks.WebApi.Features.OAuth.Token;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.LiveSpeech.Pairing;

// Signing a phone in with a QR on the laptop (L6, D39). Showing a code is for an approved cookie session; scanning it is
// anonymous, rate-limited and never cached, like the sign-in exchange.
[Route("api/auth/device-sessions")]
public class PairingController(IDevicePairing pairing, PairingLimiter limiter) : ApiControllerBase
{
    [HttpPost("pairings")]
    [CookieOnly]
    [ProducesResponseType<PairingView>(StatusCodes.Status200OK)]
    [ProducesResponseType<RefusalResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<RefusalResponse>(StatusCodes.Status403Forbidden)]
    public Task<PairingView> Mint() => pairing.MintAsync();

    [HttpPost("pair")]
    [AllowAnonymous]
    [NoStore]
    [ProducesResponseType<DeviceSessionExchangeView>(StatusCodes.Status201Created)]
    [ProducesResponseType<RefusalResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<RefusalResponse>(StatusCodes.Status429TooManyRequests)]
    public async Task<ObjectResult> Pair(PairRequest request)
    {
        if (!limiter.TryAcquire(HttpContext.Connection.RemoteIpAddress, out var retryAfter))
        {
            Response.Headers.RetryAfter = ((long)Math.Ceiling(retryAfter.TotalSeconds)).ToString(System.Globalization.CultureInfo.InvariantCulture);
            return StatusCode(StatusCodes.Status429TooManyRequests, new RefusalResponse("too_many_attempts", "Too many tries. Wait a minute, then scan again."));
        }
        return StatusCode(StatusCodes.Status201Created, await pairing.PairAsync(request));
    }
}

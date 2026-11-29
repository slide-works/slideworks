using System.Net;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Features.DeviceSessions;
using SlideWorks.WebApi.Features.DeviceSessions.Views;
using SlideWorks.WebApi.Features.LiveSpeech.Data;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.LiveSpeech.Pairing;

// Signing a phone in with the QR on the laptop (L6, D39). A code is SecretTokens.New(), kept only as its hash, lives two
// minutes and works once: any attempt with a known code marks it used, and a refused pair creates no session. The code is
// never logged.
[RegisterPerRequest(For = typeof(IDevicePairing))]
public class DevicePairing(
    AppDbContext db,
    TimeProvider clock,
    ICurrentActor actor,
    IPublicUrls urls,
    DeviceSignIn signIn,
    ExchangeLimiter limiter,
    IConfiguration configuration) : IDevicePairing
{
    public static readonly TimeSpan CODE_LIFETIME = TimeSpan.FromMinutes(2);

    public async Task<PairingView> MintAsync()
    {
        if (configuration.GetValue<bool>(DeviceSignIn.IDENTITY_PROXY_SETTING))
        {
            throw new RefusalException(
                StatusCodes.Status400BadRequest,
                "identity_proxy",
                "The SlideWorks app can't sign in to this server, because it sits behind an identity proxy.");
        }
        var code = SecretTokens.New();
        await using var transaction = await db.Database.BeginTransactionAsync();
        db.DevicePairingCodes.Add(new DevicePairingCodeRow
        {
            Id = Guid.NewGuid(),
            CodeHash = SecretTokens.Hash(code),
            UserId = actor.PresenterId!.Value,
            CreatedAt = clock.GetUtcNow(),
        });
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
        return new PairingView($"{urls.Base}/app/pair#code={code}", (int)CODE_LIFETIME.TotalSeconds);
    }

    public async Task<DeviceSessionExchangeView> PairAsync(PairRequest request, IPAddress? remoteAddress)
    {
        if (!limiter.TryAcquire(remoteAddress, out var retryAfter))
        {
            throw new TooManyRequestsException("too_many_attempts", retryAfter);
        }
        var deviceName = request.DeviceName?.Trim();
        if (string.IsNullOrEmpty(deviceName) || deviceName.Length > DeviceSignIn.DEVICE_NAME_MAX)
        {
            throw new RefusalException(
                StatusCodes.Status400BadRequest,
                "invalid_request",
                $"deviceName must be 1 to {DeviceSignIn.DEVICE_NAME_MAX} characters.");
        }
        var userId = request.Code == null ? null : await RedeemAsync(request.Code);
        if (userId is not { } person)
        {
            throw new RefusalException(
                StatusCodes.Status400BadRequest,
                "pair_expired",
                "This code has expired or was already used. Show a new one on your laptop.");
        }
        return await signIn.CreateSessionAsync(person, deviceName);
    }

    // The person the code was shown by, or null for an unknown, used or expired code, or a person who is no longer approved.
    // Marking the code used is the first write, so a racing second pair finds it used.
    private async Task<Guid?> RedeemAsync(string code)
    {
        var now = clock.GetUtcNow();
        var hash = SecretTokens.Hash(code);
        DevicePairingCodeRow? row;
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            var marked = await db.DevicePairingCodes
                .Where(c => c.CodeHash == hash && c.UsedAt == null)
                .ExecuteUpdateAsync(set => set.SetProperty(c => c.UsedAt, now));
            row = marked == 0 ? null : await db.DevicePairingCodes.AsNoTracking().SingleAsync(c => c.CodeHash == hash);
            await transaction.CommitAsync();
        }
        if (row == null || now - row.CreatedAt > CODE_LIFETIME)
        {
            return null;
        }
        var approved = await db.Users.AsNoTracking().AnyAsync(u => u.Id == row.UserId && u.Access == UserAccess.Approved);
        return approved ? row.UserId : null;
    }
}

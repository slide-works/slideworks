using System.Text.Json;
using Agoda.IoC.Core;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

namespace SlideWorks.WebApi.Infrastructure.Identity.Proxy;

// Token mode: a proxy JWT becomes an identity only when its signature checks out against the supplied JWKS, its iss
// matches the configured issuer, its aud contains the configured audience when one is set, its exp has not passed
// (2 minutes of skew at most), its email_verified claim (if sent) is true, and its email claim is usable. Anything else
// is no identity, logged at Warning with the reason and never the token.
[RegisterSingleton(For = typeof(IProxyTokenVerifier))]
public sealed class ProxyTokenVerifier(ProxySignInSettings settings, ILogger<ProxyTokenVerifier> logger) : IProxyTokenVerifier
{
    private const string EmailVerifiedClaim = "email_verified";

    public static readonly TimeSpan ClockSkew = TimeSpan.FromMinutes(2);

    private static readonly string[] Algorithms =
    [
        SecurityAlgorithms.RsaSha256, SecurityAlgorithms.RsaSha384, SecurityAlgorithms.RsaSha512,
        SecurityAlgorithms.RsaSsaPssSha256, SecurityAlgorithms.RsaSsaPssSha384, SecurityAlgorithms.RsaSsaPssSha512,
        SecurityAlgorithms.EcdsaSha256, SecurityAlgorithms.EcdsaSha384, SecurityAlgorithms.EcdsaSha512,
    ];

    private readonly JsonWebTokenHandler _handler = new() { MapInboundClaims = false };

    public async Task<ProxyIdentity?> VerifyAsync(string token, ProxyKeySet keys, CancellationToken cancellationToken)
    {
        if (!TrySigningKeys(keys, out var signingKeys, out var keysFailure))
        {
            logger.LogWarning("Proxy sign-in refused a token: {Reason}.", keysFailure);
            return null;
        }

        var parameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = settings.Issuer,
            ValidateAudience = settings.Audience is not null,
            ValidAudience = settings.Audience,
            ValidateLifetime = true,
            RequireExpirationTime = true,
            ClockSkew = ClockSkew,
            RequireSignedTokens = true,
            ValidateIssuerSigningKey = true,
            ValidAlgorithms = Algorithms,
            IssuerSigningKeys = signingKeys,
        };

        var result = await _handler.ValidateTokenAsync(token, parameters);
        if (!result.IsValid)
        {
            logger.LogWarning(
                "Proxy sign-in refused a token: it failed verification ({ErrorType}: {Error}).",
                result.Exception?.GetType().Name ?? "unknown", result.Exception?.Message ?? "no reason given");
            return null;
        }

        if (!EmailVerifiedOrUnstated(result))
        {
            logger.LogWarning("Proxy sign-in refused a token: email not verified ({Claim}).", EmailVerifiedClaim);
            return null;
        }

        var email = ProxyEmail.Normalise(StringClaim(result, settings.EmailClaim));
        if (email is null)
        {
            logger.LogWarning("Proxy sign-in refused a token: no usable email claim ({EmailClaim}).", settings.EmailClaim);
            return null;
        }

        return new ProxyIdentity(email, NameClaim(result, settings.NameClaim));
    }

    private static bool TrySigningKeys(ProxyKeySet keys, out ICollection<SecurityKey> signingKeys, out string failure)
    {
        try
        {
            signingKeys = new JsonWebKeySet(keys.Json).GetSigningKeys();
            if (signingKeys.Count == 0)
            {
                failure = "the signing keys JSON contains no keys";
                signingKeys = [];
                return false;
            }

            failure = "";
            return true;
        }
        catch (Exception ex) when (ex is JsonException or ArgumentException or InvalidOperationException)
        {
            signingKeys = [];
            failure = $"the signing keys could not be parsed ({ex.GetType().Name})";
            return false;
        }
    }

    private static bool EmailVerifiedOrUnstated(TokenValidationResult result)
        => PayloadValue(result, EmailVerifiedClaim) is not { } value
           || value is true
           || (value is string text && string.Equals(text, "true", StringComparison.OrdinalIgnoreCase));

    private static string? StringClaim(TokenValidationResult result, string name) => PayloadValue(result, name) as string;

    private static string? NameClaim(TokenValidationResult result, string name)
    {
        if (StringClaim(result, name) is not { } raw)
        {
            return null;
        }

        var trimmed = raw.Trim();
        return trimmed.Length == 0 ? null : trimmed;
    }

    private static object? PayloadValue(TokenValidationResult result, string name)
        => result.SecurityToken is JsonWebToken token && token.TryGetPayloadValue<object>(name, out var value) ? value : null;
}
using System.Security.Cryptography;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using SlideWorks.WebApi.Infrastructure.Identity.Proxy;

namespace SlideWorks.WebApi.Tests.Identity.Proxy;

// Signs proxy JWTs and exposes the matching JWKS JSON for ProxyTokenVerifier tests.
public sealed class TestProxyIdentity : IDisposable
{
    public const string Issuer = "https://127.0.0.1/identity";

    public const string DefaultKid = "verify-key";

    public const string DefaultAudience = "slide-works-tests";

    private readonly RSA _key = RSA.Create(2048);

    public ProxyKeySet KeySet => new(JwksJson(DefaultKid));

    public string JwksJson(string kid)
    {
        var parameters = _key.ExportParameters(includePrivateParameters: false);
        return $$"""
                 {"keys":[{"kty":"RSA","use":"sig","alg":"RS256","kid":"{{kid}}","n":"{{Base64UrlEncoder.Encode(parameters.Modulus)}}","e":"{{Base64UrlEncoder.Encode(parameters.Exponent)}}"}]}
                 """;
    }

    public string MintToken(
        DateTimeOffset issuedAt,
        string email,
        string? name = null,
        bool? emailVerified = null,
        string kid = DefaultKid,
        RSA? signingKey = null)
    {
        var claims = new Dictionary<string, object> { [ProxySignInSettings.DefaultEmailClaim] = email };
        if (name is not null)
        {
            claims[ProxySignInSettings.DefaultNameClaim] = name;
        }

        if (emailVerified is { } verified)
        {
            claims["email_verified"] = verified;
        }

        var signWith = signingKey ?? _key;
        var descriptor = new SecurityTokenDescriptor
        {
            Issuer = Issuer,
            Audience = DefaultAudience,
            IssuedAt = issuedAt.UtcDateTime,
            NotBefore = issuedAt.UtcDateTime,
            Expires = issuedAt.AddHours(1).UtcDateTime,
            Claims = claims,
            SigningCredentials = new SigningCredentials(new RsaSecurityKey(signWith) { KeyId = kid }, SecurityAlgorithms.RsaSha256),
        };
        return new JsonWebTokenHandler { SetDefaultTimesOnTokenCreation = false }.CreateToken(descriptor);
    }

    public void Dispose() => _key.Dispose();
}
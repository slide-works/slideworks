using Agoda.IoC.Core;
using SlideWorks.WebApi.Infrastructure.Identity.Google;

namespace SlideWorks.WebApi.Infrastructure.Identity.Proxy;

// Sign-in through an identity proxy, from the SLIDEWORKS_AUTH_PROXY_* settings. Proxy sign-in is on when one of the two
// identity settings is present, the token header (a signed JWT, recommended) or the email header (plain-header mode). With
// neither, Mode is Off and every other setting is ignored. The constructor throws InvalidOperationException naming the
// setting at fault, which fails startup when Program.cs resolves this singleton before migrations.
[RegisterSingleton]
public sealed class ProxySignInSettings
{
    public const string TokenHeaderKey = "SLIDEWORKS_AUTH_PROXY_TOKEN_HEADER";

    public const string IssuerKey = "SLIDEWORKS_AUTH_PROXY_TOKEN_ISSUER";

    public const string JwksUrlKey = "SLIDEWORKS_AUTH_PROXY_TOKEN_JWKS_URL";

    public const string AudienceKey = "SLIDEWORKS_AUTH_PROXY_TOKEN_AUDIENCE";

    public const string EmailClaimKey = "SLIDEWORKS_AUTH_PROXY_EMAIL_CLAIM";

    public const string NameClaimKey = "SLIDEWORKS_AUTH_PROXY_NAME_CLAIM";

    public const string EmailHeaderKey = "SLIDEWORKS_AUTH_PROXY_EMAIL_HEADER";

    public const string NameHeaderKey = "SLIDEWORKS_AUTH_PROXY_NAME_HEADER";

    public const string SignOutUrlKey = "SLIDEWORKS_AUTH_PROXY_SIGN_OUT_URL";

    public const string DefaultEmailClaim = "email";

    public const string DefaultNameClaim = "name";

    private static readonly string[] LoopbackHosts = ["127.0.0.1", "[::1]", "localhost"];

    public ProxySignInSettings(IConfiguration configuration)
    {
        var parsed = Parse(configuration);
        Mode = parsed.Mode;
        TokenHeader = parsed.TokenHeader;
        Issuer = parsed.Issuer;
        JwksUrl = parsed.JwksUrl;
        Audience = parsed.Audience;
        EmailClaim = parsed.EmailClaim;
        NameClaim = parsed.NameClaim;
        EmailHeader = parsed.EmailHeader;
        NameHeader = parsed.NameHeader;
        SignOutUrl = parsed.SignOutUrl;
    }

    private ProxySignInSettings(
        ProxySignInMode mode,
        string? tokenHeader,
        string? issuer,
        string? jwksUrl,
        string? audience,
        string emailClaim,
        string nameClaim,
        string? emailHeader,
        string? nameHeader,
        string? signOutUrl)
    {
        Mode = mode;
        TokenHeader = tokenHeader;
        Issuer = issuer;
        JwksUrl = jwksUrl;
        Audience = audience;
        EmailClaim = emailClaim;
        NameClaim = nameClaim;
        EmailHeader = emailHeader;
        NameHeader = nameHeader;
        SignOutUrl = signOutUrl;
    }

    public ProxySignInMode Mode { get; }

    public string? TokenHeader { get; }

    public string? Issuer { get; }

    public string? JwksUrl { get; }

    public string? Audience { get; }

    public string EmailClaim { get; }

    public string NameClaim { get; }

    public string? EmailHeader { get; }

    public string? NameHeader { get; }

    public string? SignOutUrl { get; }

    public bool IsConfigured => Mode != ProxySignInMode.Off;

    public static ProxySignInSettings Parse(IConfiguration configuration)
    {
        var tokenHeader = Read(configuration, TokenHeaderKey);
        var emailHeader = Read(configuration, EmailHeaderKey);
        if (tokenHeader is not null && emailHeader is not null)
        {
            throw new InvalidOperationException(
                $"{TokenHeaderKey} and {EmailHeaderKey} are both set: say who the user is one way, so set only one of them.");
        }
        if (tokenHeader is null && emailHeader is null)
        {
            return Off();
        }
        var googleClientId = Read(configuration, GoogleSignInSettings.CLIENT_ID_KEY);
        var googleClientSecret = Read(configuration, GoogleSignInSettings.CLIENT_SECRET_KEY);
        if (googleClientId is not null || googleClientSecret is not null)
        {
            var proxyKey = tokenHeader is not null ? TokenHeaderKey : EmailHeaderKey;
            throw new InvalidOperationException(
                $"{proxyKey} is set while sign-in with Google is configured ({GoogleSignInSettings.CLIENT_ID_KEY} or {GoogleSignInSettings.CLIENT_SECRET_KEY}): use one or the other.");
        }
        var signOutUrl = Read(configuration, SignOutUrlKey);
        if (signOutUrl is not null && !IsSignOutUrl(signOutUrl))
        {
            throw new InvalidOperationException(
                $"{SignOutUrlKey} is neither a path starting with a single / nor an absolute http(s) URL without credentials.");
        }
        if (tokenHeader is not null)
        {
            var issuer = Read(configuration, IssuerKey)
                         ?? throw new InvalidOperationException($"{IssuerKey} is required when {TokenHeaderKey} is set.");
            RequireKeyUrl(IssuerKey, issuer);
            var jwksUrl = Read(configuration, JwksUrlKey);
            if (jwksUrl is not null)
            {
                RequireKeyUrl(JwksUrlKey, jwksUrl);
            }
            return new ProxySignInSettings(
                ProxySignInMode.Token, tokenHeader, issuer, jwksUrl, Read(configuration, AudienceKey),
                Read(configuration, EmailClaimKey) ?? DefaultEmailClaim, Read(configuration, NameClaimKey) ?? DefaultNameClaim,
                null, null, signOutUrl);
        }
        return new ProxySignInSettings(
            ProxySignInMode.Header, null, null, null, null, DefaultEmailClaim, DefaultNameClaim,
            emailHeader, Read(configuration, NameHeaderKey), signOutUrl);
    }

    private static ProxySignInSettings Off() =>
        new(ProxySignInMode.Off, null, null, null, null, DefaultEmailClaim, DefaultNameClaim, null, null, null);

    // The issuer and the JWKS URL (configured or discovered): absolute https, or http to the loopback host only, and
    // never with user:password@ in it, which the startup log would otherwise print.
    public static bool IsKeyUrl(string value)
        => Uri.TryCreate(value, UriKind.Absolute, out var uri)
           && uri.UserInfo.Length == 0
           && (uri.Scheme == Uri.UriSchemeHttps
               || (uri.Scheme == Uri.UriSchemeHttp && LoopbackHosts.Contains(uri.Host, StringComparer.OrdinalIgnoreCase)));

    private static void RequireKeyUrl(string key, string value)
    {
        if (!IsKeyUrl(value))
        {
            throw new InvalidOperationException(
                $"{key} is not an absolute https URL without credentials (plain http is allowed only to 127.0.0.1, [::1] or localhost).");
        }
    }

    // A path on this host (a single leading /, never //host, nor a backslash), or an absolute http(s) URL without
    // credentials. The messages never echo the value, which could carry credentials.
    private static bool IsSignOutUrl(string value)
        => value.StartsWith('/') && !value.StartsWith("//", StringComparison.Ordinal) && !value.Contains('\\')
           || Uri.TryCreate(value, UriKind.Absolute, out var uri) && uri.UserInfo.Length == 0
              && (uri.Scheme == Uri.UriSchemeHttps || uri.Scheme == Uri.UriSchemeHttp);

    private static string? Read(IConfiguration configuration, string key)
        => configuration[key]?.Trim() is { Length: > 0 } value ? value : null;
}
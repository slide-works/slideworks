using System.Globalization;
using System.Net;
using System.Text;
using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.OAuth.Stores;

namespace SlideWorks.WebApi.Features.OAuth.Registration;

// Dynamic client registration (RFC 7591), the only way a client comes to exist (D20). Client metadata documents are not
// fetched: that would make the server request URLs a stranger chose.
[RegisterPerRequest(Concrete = true)]
public class ClientRegistrar(IOAuthClients clients, RegistrationLimiter limiter)
{
    public const int MAX_NAME_LENGTH = 60;

    public async Task<ClientRegistrationView> RegisterAsync(ClientRegistrationRequest request, IPAddress? caller)
    {
        if (!limiter.TryAcquire(caller, out var retryAfter))
        {
            throw new OAuthRegistrationException(StatusCodes.Status429TooManyRequests, "too_many_requests", $"At most {RegistrationLimiter.PER_MINUTE} registrations a minute from one address or IPv6 /64. Try again shortly.", retryAfter);
        }
        // Format characters include the direction controls, which would turn the consent page's question backwards.
        var name = string.Concat((request.ClientName ?? "").EnumerateRunes().Where(r => Rune.GetUnicodeCategory(r) != UnicodeCategory.Format)).Trim();
        if (name.Length == 0 || name.Any(char.IsControl))
        {
            throw new OAuthRegistrationException(StatusCodes.Status400BadRequest, "invalid_client_metadata", "client_name is required, with no control characters.");
        }
        if (request.RedirectUris is not { Count: > 0 and <= RedirectUriRules.MAX_REDIRECTS })
        {
            throw new OAuthRegistrationException(StatusCodes.Status400BadRequest, "invalid_redirect_uri", $"Give between 1 and {RedirectUriRules.MAX_REDIRECTS} redirect_uris.");
        }
        if (!request.RedirectUris.All(RedirectUriRules.IsAcceptable))
        {
            throw new OAuthRegistrationException(StatusCodes.Status400BadRequest, "invalid_redirect_uri", "Each redirect URI must be https, http on localhost, 127.0.0.1 or [::1], or an app's own scheme (reverse-DNS such as com.example.app:/callback), with no fragment.");
        }
        // A longer name is cut, not refused (RFC 7591 lets the server replace metadata): Claude Code names itself
        // "Claude Code (<server name>)", which a long server name takes past the limit.
        return ClientRegistrationView.From(await clients.RegisterAsync(new ClientRegistration(Truncate(name), [.. request.RedirectUris])));
    }

    private static string Truncate(string name)
    {
        if (name.Length <= MAX_NAME_LENGTH)
        {
            return name;
        }
        // Don't cut a surrogate pair in half.
        var length = char.IsHighSurrogate(name[MAX_NAME_LENGTH - 1]) ? MAX_NAME_LENGTH - 1 : MAX_NAME_LENGTH;
        return name[..length].TrimEnd();
    }
}

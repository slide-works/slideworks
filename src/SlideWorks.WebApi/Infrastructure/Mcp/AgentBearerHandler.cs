using System.Security.Claims;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.Extensions.Options;
using Microsoft.Net.Http.Headers;
using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Features.OAuth.Stores;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Identity.Device;
using SlideWorks.WebApi.Infrastructure.Identity.Proxy;

namespace SlideWorks.WebApi.Infrastructure.Mcp;

// The AgentBearer scheme: an OAuth access token in the Authorization header, issued for the resource {public}/mcp. The
// token is checked on every request and never logged. A missing or bad token gets 401 with the resource metadata URL,
// so a client can discover the authorization server and connect with only the /mcp URL. A phone's swd_ device secret is
// refused without a lookup (K5): it is never an access token.
//
// When SLIDEWORKS_MCP_GATEWAY_EMAIL_HEADER is set, the raw request target's path is exactly /mcp, and the request carries
// that header, it is the person and any bearer is ignored: found or created by email (no name, so a new user's name is the
// part before @ and a later call does not rename them). A blank, repeated or unusable header counts as no header, and the
// request falls back to the bearer check; a non-exact path ignores the header the same way.
public class AgentBearerHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder,
    IAgentTokens tokens,
    IPublicUrls urls,
    McpGatewaySettings gateway,
    IUserDirectory directory)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    private const string BEARER_PREFIX = "Bearer ";

    private bool _tokenRefused;

    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        if (gateway.EmailHeader is { } headerName && EmailFrom(headerName) is { } email)
        {
            if (IsExactMcpRequestPath())
            {
                return await AuthenticateGatewayAsync(email);
            }

            Logger.LogWarning(
                "MCP gateway ignored the {Header} header: the request path was not exactly {McpPath}.",
                headerName,
                McpGatewaySettings.ExactRequestPath);
        }

        var header = Request.Headers.Authorization.ToString();
        if (!header.StartsWith(BEARER_PREFIX, StringComparison.OrdinalIgnoreCase) || header[BEARER_PREFIX.Length..].Trim() is not { Length: > 0 } token)
        {
            return AuthenticateResult.NoResult();
        }
        var agent = DeviceBearer.IsDeviceSecret(token) ? null : await tokens.ValidateAsync(token, urls.Mcp);
        if (agent == null)
        {
            _tokenRefused = true;
            return AuthenticateResult.Fail("The access token is unknown, expired, revoked or for another resource.");
        }
        var identity = new ClaimsIdentity(
            [
                new Claim(SlideWorksClaims.PRESENTER_ID, agent.PresenterId.ToString()),
                new Claim(SlideWorksClaims.EMAIL, agent.Email),
                new Claim(SlideWorksClaims.NAME, agent.ClientName),
                new Claim(SlideWorksClaims.AGENT_CLIENT_NAME, agent.ClientName),
                new Claim(SlideWorksClaims.ACTOR_KIND, nameof(ActorKind.Agent)),
            ],
            Scheme.Name,
            SlideWorksClaims.NAME,
            null);
        return AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), Scheme.Name));
    }

    private async Task<AuthenticateResult> AuthenticateGatewayAsync(string email)
    {
        var account = await directory.AdoptByEmailAsync(email, null);
        if (!account.MaySignIn)
        {
            Logger.LogInformation("MCP gateway refused user {UserId}: the account cannot sign in", account.User.Id);
            return AuthenticateResult.Fail("The account cannot sign in.");
        }

        if (account.User.Access != UserAccess.Approved)
        {
            Logger.LogInformation("MCP gateway refused user {UserId}: access is not approved", account.User.Id);
            return AuthenticateResult.Fail("The account is not approved.");
        }

        var user = account.User;
        var identity = new ClaimsIdentity(
            [
                new Claim(SlideWorksClaims.PRESENTER_ID, user.Id.ToString()),
                new Claim(SlideWorksClaims.EMAIL, user.Email),
                new Claim(SlideWorksClaims.AGENT_CLIENT_NAME, user.Name),
                new Claim(SlideWorksClaims.ACTOR_KIND, nameof(ActorKind.Agent)),
            ],
            Scheme.Name,
            SlideWorksClaims.AGENT_CLIENT_NAME,
            null);
        return AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), Scheme.Name));
    }

    private bool IsExactMcpRequestPath()
    {
        var rawTarget = Context.Features.Get<IHttpRequestFeature>()?.RawTarget;
        if (string.IsNullOrEmpty(rawTarget))
        {
            return false;
        }

        var path = rawTarget;
        var queryIndex = rawTarget.IndexOf('?', StringComparison.Ordinal);
        if (queryIndex >= 0)
        {
            path = rawTarget[..queryIndex];
        }

        return string.Equals(path, McpGatewaySettings.ExactRequestPath, StringComparison.Ordinal);
    }

    // The header's one usable email, or null when it is absent, blank, repeated or not an email. The value is never logged.
    private string? EmailFrom(string headerName)
    {
        var values = Request.Headers[headerName];
        if (values.Count == 0)
        {
            return null;
        }
        if (values.Count != 1 || values[0]?.Trim() is not { Length: > 0 } raw)
        {
            Logger.LogWarning("MCP gateway ignored the {Header} header: it was blank or sent more than once.", headerName);
            return null;
        }
        if (ProxyEmail.Normalise(raw) is not { } email)
        {
            Logger.LogWarning("MCP gateway ignored the {Header} header: it is not a usable email.", headerName);
            return null;
        }
        return email;
    }

    // Never a redirect: 401 with the challenge RFC 9728 describes, plus error="invalid_token" when a token was refused.
    protected override Task HandleChallengeAsync(AuthenticationProperties properties)
    {
        var challenge = $"Bearer resource_metadata=\"{urls.Base}/.well-known/oauth-protected-resource\"";
        if (_tokenRefused)
        {
            challenge += ", error=\"invalid_token\"";
        }
        Response.StatusCode = StatusCodes.Status401Unauthorized;
        Response.Headers.Append(HeaderNames.WWWAuthenticate, challenge);
        return Task.CompletedTask;
    }
}
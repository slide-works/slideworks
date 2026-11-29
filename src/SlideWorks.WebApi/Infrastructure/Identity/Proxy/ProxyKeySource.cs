using Agoda.IoC.Core;
using Microsoft.IdentityModel.Protocols;
using Microsoft.IdentityModel.Protocols.OpenIdConnect;
using Microsoft.IdentityModel.Tokens;

namespace SlideWorks.WebApi.Infrastructure.Identity.Proxy;

// Token mode's signing keys: one ConfigurationManager for the process, so keys are cached, refreshed in the background,
// and refetched when a token names an unknown kid. The keys come from the JWKS URL when it is set, or else from the
// issuer's discovery document (<issuer>/.well-known/openid-configuration), whose own issuer must be the configured one and
// whose jwks_uri must pass IsDiscoveredJwksUrl. Every fetch goes through the proxy-sign-in-keys client, which follows no
// redirects, so each address fetched is one that was checked.
[RegisterSingleton(For = typeof(IProxyKeySource))]
public sealed class ProxyKeySource : IProxyKeySource
{
    public const string HttpClientName = "proxy-sign-in-keys";

    private readonly ILogger<ProxyKeySource> _logger;
    private readonly ConfigurationManager<OpenIdConnectConfiguration>? _manager;
    private readonly KeyDocumentRetriever? _documents;
    private readonly string? _jwksAddress;
    private string? _lastJwksJson;

    public ProxyKeySource(ProxySignInSettings settings, IHttpClientFactory httpClients, ILogger<ProxyKeySource> logger)
    {
        _logger = logger;
        if (settings.Mode != ProxySignInMode.Token)
        {
            return;
        }
        _documents = new KeyDocumentRetriever(httpClients);
        _jwksAddress = settings.JwksUrl;
        _manager = settings.JwksUrl is { } jwksUrl
            ? new ConfigurationManager<OpenIdConnectConfiguration>(jwksUrl, new JwksRetriever(this), _documents)
            : new ConfigurationManager<OpenIdConnectConfiguration>(
                $"{settings.Issuer!.TrimEnd('/')}/.well-known/openid-configuration", new DiscoveryRetriever(settings.Issuer, this), _documents);
    }

    public async Task<ProxyKeySet?> GetAsync(string? keyId, CancellationToken cancellationToken)
    {
        if (_manager is not { } manager)
        {
            return null;
        }
        var json = await JwksJsonAsync(manager, cancellationToken);
        if (json is null)
        {
            return null;
        }
        if (keyId is not null && !KeyIdInSet(json, keyId))
        {
            json = await RefetchJwksAsync(manager, cancellationToken);
            if (json is null)
            {
                return null;
            }
        }
        return new ProxyKeySet(json);
    }

    // A jwks_uri a discovery document may name: a key URL (https, or loopback http, no credentials), and loopback only
    // when the issuer itself is, so a remote document can't make this host probe its own local ports.
    public static bool IsDiscoveredJwksUrl(string issuer, string jwksUri)
        => ProxySignInSettings.IsKeyUrl(jwksUri)
           && (!new Uri(jwksUri).IsLoopback || (Uri.TryCreate(issuer, UriKind.Absolute, out var issuerUri) && issuerUri.IsLoopback));

    private async Task<string?> RefetchJwksAsync(ConfigurationManager<OpenIdConnectConfiguration> manager, CancellationToken cancellationToken)
    {
        if (_documents is null)
        {
            return null;
        }
        try
        {
            var jwksUri = _jwksAddress ?? (await manager.GetConfigurationAsync(cancellationToken)).JwksUri;
            if (string.IsNullOrEmpty(jwksUri))
            {
                return null;
            }
            AddKeys(new OpenIdConnectConfiguration(), await _documents.GetDocumentAsync(jwksUri, cancellationToken));
            manager.RequestRefresh();
            return _lastJwksJson;
        }
        catch (Exception e)
        {
            var reason = ReasonFromException(e);
            _logger.LogWarning(e, "Proxy sign-in could not load signing keys: {Reason}.", reason);
            return null;
        }
    }

    private async Task<string?> JwksJsonAsync(ConfigurationManager<OpenIdConnectConfiguration> manager, CancellationToken cancellationToken)
    {
        try
        {
            await manager.GetConfigurationAsync(cancellationToken);
            return _lastJwksJson;
        }
        catch (Exception e)
        {
            var reason = ReasonFromException(e);
            _logger.LogWarning(e, "Proxy sign-in could not load signing keys: {Reason}.", reason);
            return null;
        }
    }

    private static string ReasonFromException(Exception e)
    {
        for (var current = e; current is not null; current = current.InnerException)
        {
            if (current is IOException or InvalidOperationException)
            {
                return current.Message;
            }
        }
        return e.GetType().Name;
    }

    private static bool KeyIdInSet(string jwksJson, string keyId)
        => new JsonWebKeySet(jwksJson).GetSigningKeys().Any(key => string.Equals(key.KeyId, keyId, StringComparison.Ordinal));

    private void AddKeys(OpenIdConnectConfiguration configuration, string jwks)
    {
        _lastJwksJson = jwks;
        var keys = new JsonWebKeySet(jwks);
        configuration.JsonWebKeySet = keys;
        foreach (var key in keys.GetSigningKeys())
        {
            configuration.SigningKeys.Add(key);
        }
    }

    private sealed class KeyDocumentRetriever(IHttpClientFactory httpClients) : IDocumentRetriever
    {
        public async Task<string> GetDocumentAsync(string address, CancellationToken cancel)
        {
            if (!ProxySignInSettings.IsKeyUrl(address))
            {
                throw new InvalidOperationException(
                    "A signing-key address is neither https nor loopback http without credentials, so it was not fetched.");
            }
            var uri = new Uri(address);
            using var client = httpClients.CreateClient(HttpClientName);
            try
            {
                using var response = await client.GetAsync(uri, cancel);
                if (!response.IsSuccessStatusCode)
                {
                    throw new IOException($"The signing-key endpoint {Where(uri)} answered {(int)response.StatusCode}.");
                }
                return await response.Content.ReadAsStringAsync(cancel);
            }
            catch (HttpRequestException e)
            {
                throw new IOException($"The signing-key endpoint {Where(uri)} could not be reached ({e.HttpRequestError}).");
            }
            catch (TaskCanceledException) when (!cancel.IsCancellationRequested)
            {
                throw new IOException($"The signing-key endpoint {Where(uri)} did not answer within {client.Timeout.TotalSeconds} s.");
            }
        }

        private static string Where(Uri uri) => uri.IsDefaultPort ? $"{uri.Host}{uri.AbsolutePath}" : $"{uri.Host}:{uri.Port}{uri.AbsolutePath}";
    }

    private sealed class JwksRetriever(ProxyKeySource owner) : IConfigurationRetriever<OpenIdConnectConfiguration>
    {
        public async Task<OpenIdConnectConfiguration> GetConfigurationAsync(string address, IDocumentRetriever retriever, CancellationToken cancel)
        {
            var configuration = new OpenIdConnectConfiguration { JwksUri = address };
            owner.AddKeys(configuration, await retriever.GetDocumentAsync(address, cancel));
            return configuration;
        }
    }

    private sealed class DiscoveryRetriever(string issuer, ProxyKeySource owner) : IConfigurationRetriever<OpenIdConnectConfiguration>
    {
        public async Task<OpenIdConnectConfiguration> GetConfigurationAsync(string address, IDocumentRetriever retriever, CancellationToken cancel)
        {
            var configuration = OpenIdConnectConfiguration.Create(await retriever.GetDocumentAsync(address, cancel));
            if (!string.Equals(configuration.Issuer, issuer, StringComparison.Ordinal))
            {
                throw new InvalidOperationException(
                    $"The discovery document names an issuer other than {ProxySignInSettings.IssuerKey}, so its keys are not trusted.");
            }
            if (string.IsNullOrEmpty(configuration.JwksUri) || !IsDiscoveredJwksUrl(issuer, configuration.JwksUri))
            {
                throw new InvalidOperationException(
                    "The discovery document's jwks_uri is missing, not https, or loopback for a remote issuer, so it was not fetched.");
            }
            owner.AddKeys(configuration, await retriever.GetDocumentAsync(configuration.JwksUri, cancel));
            return configuration;
        }
    }
}
using System.Collections.Concurrent;
using System.Net;
using Agoda.IoC.Core;
using SlideWorks.WebApi.Infrastructure.Setup;
using IPNetwork = System.Net.IPNetwork;

namespace SlideWorks.WebApi.Infrastructure.Identity.Proxy;

// Plain-header mode: EmailHeader (and NameHeader) count only when the raw TCP peer (IProxyPeer) is loopback or one of
// SLIDEWORKS_TRUSTED_PROXIES. Forwarded headers never make a peer trusted. No log line carries a header value.
[RegisterSingleton(For = typeof(IProxyHeaderReader))]
public sealed class ProxyHeaderReader(
    ProxySignInSettings settings,
    IConfiguration configuration,
    TimeProvider time,
    ILogger<ProxyHeaderReader> logger) : IProxyHeaderReader
{
    private static readonly TimeSpan UntrustedWarningInterval = TimeSpan.FromMinutes(1);

    private const int MaxWarnedPeers = 1024;

    private readonly IReadOnlyList<IPNetwork> _trustedNetworks =
        TrustedProxiesSetup.Parse(configuration[TrustedProxiesSetup.CONFIG_KEY]);

    private readonly ConcurrentDictionary<IPAddress, DateTimeOffset> _warnedPeers = new();

    public Task<ProxyIdentity?> ReadAsync(HttpRequest request, CancellationToken cancellationToken)
    {
        var emailHeader = settings.EmailHeader!;
        if (request.Headers[emailHeader].Count == 0)
        {
            return Task.FromResult<ProxyIdentity?>(null);
        }

        var peer = request.HttpContext.Features.Get<IProxyPeer>()?.RemoteAddress;
        if (!IsTrusted(peer))
        {
            logger.Log(
                FirstInInterval(peer) ? LogLevel.Warning : LogLevel.Debug,
                "Proxy sign-in ignored the {Header} header from {Peer}: not loopback or a trusted proxy.",
                emailHeader,
                peer);
            return Task.FromResult<ProxyIdentity?>(null);
        }

        if (SingleValue(request, emailHeader) is not { } emailRaw)
        {
            return Task.FromResult<ProxyIdentity?>(null);
        }

        if (ProxyEmail.Normalise(emailRaw) is not { } email)
        {
            logger.LogWarning("Proxy sign-in ignored the {Header} header: it is not a usable email.", emailHeader);
            return Task.FromResult<ProxyIdentity?>(null);
        }

        string? name = null;
        if (settings.NameHeader is { } nameHeader
            && request.Headers[nameHeader] is { Count: 1 }
            && request.Headers[nameHeader][0]?.Trim() is { Length: > 0 } nameValue)
        {
            name = nameValue;
        }

        return Task.FromResult<ProxyIdentity?>(new ProxyIdentity(email, name));
    }

    private string? SingleValue(HttpRequest request, string header)
    {
        var values = request.Headers[header];
        if (values.Count == 0)
        {
            return null;
        }

        if (values.Count == 1 && values[0]?.Trim() is { Length: > 0 } value)
        {
            return value;
        }

        logger.LogWarning("Proxy sign-in ignored the {Header} header: it was blank or sent more than once.", header);
        return null;
    }

    private bool FirstInInterval(IPAddress? peer)
    {
        var key = peer ?? IPAddress.None;
        var now = time.GetUtcNow();
        if (_warnedPeers.TryGetValue(key, out var last) && now - last < UntrustedWarningInterval)
        {
            return false;
        }

        if (_warnedPeers.Count >= MaxWarnedPeers)
        {
            _warnedPeers.Clear();
        }

        _warnedPeers[key] = now;
        return true;
    }

    private bool IsTrusted(IPAddress? peer)
    {
        if (peer is null)
        {
            return false;
        }

        IPAddress[] forms = peer.IsIPv4MappedToIPv6 ? [peer, peer.MapToIPv4()] : [peer];
        return forms.Any(address =>
            IPAddress.IsLoopback(address)
            || _trustedNetworks.Any(network => network.Contains(address)));
    }
}
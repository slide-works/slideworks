using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Infrastructure.Identity.Proxy;

// TODO: fetch and cache the signing keys.
[RegisterSingleton(For = typeof(IProxyKeySource))]
public sealed class ProxyKeySource : IProxyKeySource
{
    public const string HttpClientName = "proxy-sign-in-keys";

    public Task<ProxyKeySet?> GetAsync(string? keyId, CancellationToken cancellationToken)
        => Task.FromResult<ProxyKeySet?>(null);
}
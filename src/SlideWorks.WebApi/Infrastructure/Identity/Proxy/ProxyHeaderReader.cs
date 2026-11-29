using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Infrastructure.Identity.Proxy;

// TODO: read the email header from the captured peer.
[RegisterSingleton(For = typeof(IProxyHeaderReader))]
public sealed class ProxyHeaderReader : IProxyHeaderReader
{
    public Task<ProxyIdentity?> ReadAsync(HttpRequest request, CancellationToken cancellationToken)
        => Task.FromResult<ProxyIdentity?>(null);
}
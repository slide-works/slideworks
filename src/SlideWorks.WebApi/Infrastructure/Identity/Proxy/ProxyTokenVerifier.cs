using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Infrastructure.Identity.Proxy;

// TODO: verify the signed token.
[RegisterSingleton(For = typeof(IProxyTokenVerifier))]
public sealed class ProxyTokenVerifier : IProxyTokenVerifier
{
    public Task<ProxyIdentity?> VerifyAsync(string token, ProxyKeySet keys, CancellationToken cancellationToken)
        => Task.FromResult<ProxyIdentity?>(null);
}
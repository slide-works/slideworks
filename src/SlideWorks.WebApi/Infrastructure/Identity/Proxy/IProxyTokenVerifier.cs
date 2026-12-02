namespace SlideWorks.WebApi.Infrastructure.Identity.Proxy;

public interface IProxyTokenVerifier
{
    Task<ProxyIdentity?> VerifyAsync(string token, ProxyKeySet keys, CancellationToken cancellationToken);
}
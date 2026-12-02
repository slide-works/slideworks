namespace SlideWorks.WebApi.Infrastructure.Identity.Proxy;

public interface IProxyKeySource
{
    Task<ProxyKeySet?> GetAsync(string? keyId, CancellationToken cancellationToken);
}
namespace SlideWorks.WebApi.Infrastructure.Identity.Proxy;

public interface IProxyIdentityReader
{
    Task<ProxyIdentity?> ReadAsync(HttpRequest request, CancellationToken cancellationToken);
}
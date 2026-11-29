namespace SlideWorks.WebApi.Infrastructure.Identity.Proxy;

public interface IProxyHeaderReader
{
    Task<ProxyIdentity?> ReadAsync(HttpRequest request, CancellationToken cancellationToken);
}
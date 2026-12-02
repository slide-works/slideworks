using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Infrastructure.Identity.Proxy;

namespace SlideWorks.WebApi.Tests.Identity.Proxy;

[TestFixture]
public class ProxySignInMountTests : ApiTestFixture
{
    [Test]
    public void Mount_WhenProxyServicesResolve_ShouldResolveTheThreeStubs()
    {
        using var scope = Factory.Services.CreateScope();
        var services = scope.ServiceProvider;
        services.GetRequiredService<IProxyTokenVerifier>().ShouldBeOfType<ProxyTokenVerifier>();
        services.GetRequiredService<IProxyKeySource>().ShouldBeOfType<ProxyKeySource>();
        services.GetRequiredService<IProxyHeaderReader>().ShouldBeOfType<ProxyHeaderReader>();
    }
}
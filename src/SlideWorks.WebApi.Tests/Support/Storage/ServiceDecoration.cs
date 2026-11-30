using Microsoft.Extensions.DependencyInjection;

namespace SlideWorks.WebApi.Tests.Support.Storage;

// Wraps a registered singleton in a test decorator, keeping the registration (so the in-memory or the Redis primitive is still
// the one underneath; a registration by type is built from its constructor). For ConfigureTestServices, which runs after the app's own registrations.
public static class ServiceDecoration
{
    public static IServiceCollection Decorate<T>(this IServiceCollection services, Func<IServiceProvider, T, T> wrap)
        where T : class
    {
        var registered = services.Last(d => d.ServiceType == typeof(T));
        services.Remove(registered);
        return services.AddSingleton(sp => wrap(sp, (T)(registered.ImplementationFactory?.Invoke(sp) ?? ActivatorUtilities.CreateInstance(sp, registered.ImplementationType!))));
    }
}

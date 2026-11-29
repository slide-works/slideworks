using SlideWorks.WebApi.Infrastructure.Identity.Proxy;

namespace SlideWorks.WebApi.Tests.Identity.Proxy;

public sealed class RecordingProxyTokenVerifier : IProxyTokenVerifier
{
    public const string ExpectedKid = "journey-key";

    public ProxyKeySet? LastKeys { get; private set; }

    public ProxyIdentity FixedIdentity { get; } = new("journey@example.test", "Journey User");

    public Task<ProxyIdentity?> VerifyAsync(string token, ProxyKeySet keys, CancellationToken cancellationToken)
    {
        LastKeys = keys;
        return Task.FromResult<ProxyIdentity?>(FixedIdentity);
    }
}
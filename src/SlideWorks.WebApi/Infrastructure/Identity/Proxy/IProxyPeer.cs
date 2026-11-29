using System.Net;

namespace SlideWorks.WebApi.Infrastructure.Identity.Proxy;

// The TCP peer that connected to this host, captured before forwarded headers run.
public interface IProxyPeer
{
    IPAddress? RemoteAddress { get; }
}
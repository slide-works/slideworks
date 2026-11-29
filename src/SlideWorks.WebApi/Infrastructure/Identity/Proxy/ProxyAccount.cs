using SlideWorks.WebApi.Features.Accounts;

namespace SlideWorks.WebApi.Infrastructure.Identity.Proxy;

public readonly record struct ProxyAccount(User User, bool MaySignIn);
namespace SlideWorks.WebApi.Infrastructure.Identity.Google;

// GET /api/signin/options: what the sign-in page offers. Google is false when sign-in isn't set up on this server. Proxy is
// false when identity-proxy sign-in isn't on; signOutUrl is the configured proxy sign-out URL or null.
public sealed record SignInOptionsView(bool Google, bool Proxy, string? SignOutUrl);

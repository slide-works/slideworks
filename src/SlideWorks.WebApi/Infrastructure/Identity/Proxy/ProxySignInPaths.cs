namespace SlideWorks.WebApi.Infrastructure.Identity.Proxy;

// Paths where proxy identity is never read: their own auth or no session sign-in, so a proxy token cannot replace it.
public static class ProxySignInPaths
{
    public static IReadOnlyList<PathString> Skipped { get; } =
    [
        new("/api"),
        new("/hubs"),
        new("/health"),
        new("/.well-known"),
        new("/oauth/token"),
        new("/oauth/register"),
        new("/oauth/revoke"),
        new("/mcp"),
        new("/j"),
        new("/d"),
    ];

    public static bool IsSkipped(PathString path) => Skipped.Any(p => path.StartsWithSegments(p));
}
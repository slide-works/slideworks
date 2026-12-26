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
        new("/join"),
        new("/d"),
    ];

    // A /{catalogue language}/api path is an API path like /api (D28, C10), so it is skipped the same way: an anonymous guest
    // read under /th/api must not redirect to sign-in or adopt an account.
    public static bool IsSkipped(PathString path)
    {
        var unprefixed = ApiPaths.WithoutLanguage(path);
        return Skipped.Any(p => unprefixed.StartsWithSegments(p));
    }
}
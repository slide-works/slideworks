namespace SlideWorks.WebApi.Infrastructure.Identity.Proxy;

public static class ProxyEmail
{
    public static string? Normalise(string? value)
    {
        if (value is null)
        {
            return null;
        }

        var trimmed = value.Trim();
        if (trimmed.Length == 0)
        {
            return null;
        }

        if (trimmed.Any(char.IsWhiteSpace))
        {
            return null;
        }

        var at = trimmed.IndexOf('@');
        if (at <= 0 || at != trimmed.LastIndexOf('@'))
        {
            return null;
        }

        var local = trimmed[..at];
        var domain = trimmed[(at + 1)..];
        if (local.Length == 0 || domain.Length == 0)
        {
            return null;
        }

        return trimmed.ToLowerInvariant();
    }
}
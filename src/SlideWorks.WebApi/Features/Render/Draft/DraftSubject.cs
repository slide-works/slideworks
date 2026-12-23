namespace SlideWorks.WebApi.Features.Render.Draft;

// What a Draft render token is issued for: one template at one version, never a deck. A built-in has no versions, so its
// version is 0. The "draft:" prefix keeps it apart from every deck id.
public static class DraftSubject
{
    private const string PREFIX = "draft:";

    public static string Of(string templateRef, int version) => $"{PREFIX}{templateRef}@{version}";

    public static bool Is(string subject) => subject.StartsWith(PREFIX, StringComparison.Ordinal);
}

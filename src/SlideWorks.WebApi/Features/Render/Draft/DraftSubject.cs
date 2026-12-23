namespace SlideWorks.WebApi.Features.Render.Draft;

// What a Draft render token is issued for: one template at one version, never a deck. A built-in has no versions, so its
// version is 0. The "draft:" prefix keeps it apart from every deck id.
public static class DraftSubject
{
    public static string Of(string templateRef, int version) => $"draft:{templateRef}@{version}";
}

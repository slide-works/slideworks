namespace SlideWorks.WebApi.Features.Playbooks;

// The private_pages refusal's text (SW-1430 C8): a Public playbook can only use public pages. Pure; saving a playbook and
// sharing it both word it here.
public static class PrivatePagesMessage
{
    public static string From(IReadOnlyList<string> names)
    {
        var uses = names.Count == 1 ? $"It uses 1 private page, {names[0]}." : $"It uses {names.Count} private pages: {string.Join(", ", names)}.";
        return $"{uses} A public playbook can only use public pages, or people who run it would get text they can't see.";
    }
}

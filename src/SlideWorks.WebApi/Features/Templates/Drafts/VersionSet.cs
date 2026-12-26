using SlideWorks.Core.Look.Manifest;
using SlideWorks.WebApi.Features.Templates.Data;

namespace SlideWorks.WebApi.Features.Templates.Drafts;

// The version rows of one template, lowest first. Current is what the editor shows: the draft, or the latest published
// version when no draft row exists. Published is the highest published number, 0 while there is none.
public sealed class VersionSet(IReadOnlyList<TemplateVersion> all)
{
    public IReadOnlyList<TemplateVersion> All => all;

    public TemplateVersion Current => all.FirstOrDefault(v => v.Version == TemplateVersion.DRAFT) ?? all[^1];

    public int Published => all.Count == 0 ? TemplateVersion.DRAFT : all[^1].Version;

    public TemplateVersion? LatestPublished => Published > TemplateVersion.DRAFT ? all[^1] : null;

    // Whether the draft differs from the latest published version. False while there is no published version.
    public bool DraftWaiting => LatestPublished is { } published && !Same(Current.ManifestJson, published.ManifestJson);

    // Two manifests are the same when they say the same things: the order of the layouts, fonts and custom layouts
    // means nothing, so taking one out and putting it back is no change.
    private static bool Same(string left, string right) => Canonical(left) == Canonical(right);

    private static string Canonical(string json)
        => ManifestJson.Parse(json).Manifest is { } manifest
            ? ManifestJson.Write(manifest with
            {
                Layouts = [.. manifest.Layouts.Order(StringComparer.Ordinal)],
                Fonts = [.. manifest.Fonts.OrderBy(f => f.Role, StringComparer.Ordinal).ThenBy(f => f.Weight).ThenBy(f => f.Style, StringComparer.Ordinal).ThenBy(f => f.File, StringComparer.Ordinal)],
                CustomLayouts = [.. manifest.CustomLayouts.OrderBy(l => l.Name, StringComparer.Ordinal)],
            })
            : json;
}

using System.Text;
using SlideWorks.WebApi.Features.Playbooks.Data;

namespace SlideWorks.WebApi.Features.Playbooks;

// The one place a playbook's parts become the prompt an agent reads (SW-1430 C4). Pure: get_playbook and the joined route
// both call it.
public static class PromptJoin
{
    // The parts that are joined: every page part, and the own text unless it is empty.
    public static IReadOnlyList<ResolvedPart> Included(IReadOnlyList<ResolvedPart> parts)
        => [.. parts.Where(p => p.Kind == PlaybookPartKind.Page || !string.IsNullOrWhiteSpace(p.Text))];

    // folders names, by page id, the folder a page's files are saved in; only a brief that lists those files passes it.
    public static string From(IReadOnlyList<ResolvedPart> parts, IReadOnlyDictionary<string, string>? folders = null)
    {
        if (parts.All(p => p.Kind != PlaybookPartKind.Page))
        {
            return parts.FirstOrDefault(p => p.Kind == PlaybookPartKind.Prompt)?.Text ?? "";
        }
        var included = Included(parts);
        var text = new StringBuilder($"This prompt is joined from {included.Count} parts. Follow all of them; where they disagree, the later part wins.\n\n");
        for (var i = 0; i < included.Count; i++)
        {
            text.Append(Part(i + 1, included[i], folders)).Append("\n\n");
        }
        return text.ToString();
    }

    private static string Part(int number, ResolvedPart part, IReadOnlyDictionary<string, string>? folders)
    {
        if (part.Kind == PlaybookPartKind.Prompt)
        {
            return $"<!-- part {number} · this playbook's own text -->\n{part.Text}";
        }
        if (part.Missing is { Why: "notShared" })
        {
            // Nothing about the page: not its name, short name or owner (C10).
            return $"<!-- part {number} -->\nThis part is a page you can't open. Build without it, and tell the person at the end that part {number} was skipped.";
        }
        var by = part.OwnerName is null ? "yours" : $"by {part.OwnerName}";
        if (part.Missing is { } missing)
        {
            var verb = missing.Why == "deleted" ? "deleted the page" : "made the page private";
            // A page made private has no short name to show (C10).
            var page = part.ShortName is null ? "" : $" · page {part.ShortName}";
            return $"<!-- part {number}{page} · {by} -->\nThis part is missing: its owner {verb} on {missing.Since}. Build without it, and tell the person at the end that part {number} ({part.Name}) was skipped.";
        }
        var files = folders is not null && folders.TryGetValue(part.PageId!, out var folder) ? $" · files in {folder}/" : "";
        return $"<!-- part {number} · page {part.ShortName} · {by} · revision {part.Revision}{files} -->\n{part.Text}";
    }
}

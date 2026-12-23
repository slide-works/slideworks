using SlideWorks.WebApi.Features.Pages.Mcp;
using SlideWorks.WebApi.Features.Pages.Views;
using SlideWorks.WebApi.Features.Playbooks.Data;

namespace SlideWorks.WebApi.Features.Playbooks.Mcp;

// Where each page part's files are saved: a folder named after the page's short name, then -2, -3 when another page of the
// playbook already has it. A page used twice keeps one folder, and a missing part or a page without files has none.
public static class PlaybookFolders
{
    public static IReadOnlyDictionary<string, PageFolder> From(IReadOnlyList<ResolvedPart> parts, IReadOnlyDictionary<string, IReadOnlyList<PageFileView>> files)
    {
        var folders = new OrderedDictionary<string, PageFolder>();
        var taken = new HashSet<string>();
        foreach (var part in parts)
        {
            if (part is not { Kind: PlaybookPartKind.Page, Missing: null } || folders.ContainsKey(part.PageId!) || files[part.PageId!] is not { Count: > 0 } held)
            {
                continue;
            }
            var folder = part.ShortName!;
            var number = 1;
            while (!taken.Add(folder))
            {
                folder = $"{part.ShortName}-{++number}";
            }
            folders.Add(part.PageId!, new PageFolder(folder, part.OwnerName, held));
        }
        return folders;
    }
}

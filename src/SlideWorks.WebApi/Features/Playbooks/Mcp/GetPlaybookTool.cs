using System.ComponentModel;
using Microsoft.Extensions.Logging;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Features.Pages.Files;
using SlideWorks.WebApi.Features.Pages.Views;
using SlideWorks.WebApi.Features.Playbooks.Data;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Playbooks.Mcp;

// get_playbook: resolves an id or short name. One match answers the Markdown brief as text (it holds the prompt) and the
// playbook without its prompt as structured content; several matches answer the candidates and tell the agent to ask.
[McpServerToolType]
public sealed partial class GetPlaybookTool
{
    [McpServerTool(Name = "get_playbook", ReadOnly = true)]
    [Description("Read a playbook and how to run it. The text is a brief: the steps to follow, the inputs to ask the person for, the template to build on and the playbook's prompt, which may be joined from pages and its own text. If it lists Files, read each one with get_page_file and save it at its path. If a part is marked missing, build without it and tell the person at the end which part was skipped. The structured result has the playbook's details and its parts: each page's name and one-line purpose, without the prompt text. A short name that matches more than one playbook (yours, one shared with you or a public one) answers the candidates: ask the person which one.")]
    public Task<CallToolResult> GetPlaybook(
        IPlaybooks playbooks,
        IPlaybookParts parts,
        IPlaybookAccess access,
        IPageFiles files,
        ICurrentActor actor,
        IPublicUrls urls,
        ILogger<GetPlaybookTool> logger,
        [Description("The playbook's `pbk_…` id, or its short name as list_playbooks gives it.")] string playbook)
        => McpToolErrors.RunWithText(async () =>
        {
            var resolution = await playbooks.ResolveAsync(actor, playbook);
            if (resolution.Playbook is not { } view)
            {
                var found = resolution.Candidates
                    ?? throw new InvalidOperationException("IPlaybooks.ResolveAsync answered neither a Playbook nor Candidates; exactly one of them must be set.");
                var candidates = found.Select(c => new PlaybookCandidate(c.Id, c.ShortName, c.Name, c.Owner)).ToList();
                var names = string.Join("\n", candidates.Select(c => $"- {c.Id}: {c.Name}" + (c.Owner == null ? " (yours)" : $" (shared by {c.Owner})")));
                return ($"More than one playbook is called '{playbook}'. Ask the person which one they mean, then call get_playbook with its id.\n\n{names}",
                    new GetPlaybookResult(null, null, null, candidates));
            }

            var source = view.Source;
            var resolved = await parts.ResolveAsync(actor, view.Id);
            var record = await access.FindVisibleAsync(actor, view.Id)
                ?? throw new InvalidOperationException($"IPlaybooks.ResolveAsync found {view.Id} for the caller but IPlaybookAccess.FindVisibleAsync did not.");
            LogRead(logger, view.Id, source, OthersPages(record.OwnerId, resolved));
            var (markdown, steps) = PlaybookBrief.From(new PlaybookBriefInput(view, source, resolved)
            {
                Files = PlaybookFolders.From(resolved, await FilesOfAsync(files, resolved)),
            });
            var detail = new PlaybookDetail(view.Id, view.ShortName, view.Name, view.Purpose, view.Revision, source, view.Owner, view.Visibility, view.Template, view.Inputs, view.Parts);
            return (markdown, new GetPlaybookResult(detail, steps, PlaybookUrls.Editor(urls, view.Id), null));
        });

    // The files of every page part the reader can see, by page id.
    private static async Task<IReadOnlyDictionary<string, IReadOnlyList<PageFileView>>> FilesOfAsync(IPageFiles files, IReadOnlyList<ResolvedPart> resolved)
    {
        var byPage = new Dictionary<string, IReadOnlyList<PageFileView>>();
        foreach (var id in resolved.Where(p => p is { Kind: PlaybookPartKind.Page, Missing: null }).Select(p => p.PageId!).Distinct())
        {
            byPage[id] = await files.ListAsync(id);
        }
        return byPage;
    }

    // The joined, not missing, page parts whose page isn't the playbook owner's, compared by user id.
    private static int OthersPages(Guid playbookOwnerId, IReadOnlyList<ResolvedPart> resolved)
        => resolved.Count(p => p is { Kind: PlaybookPartKind.Page, Missing: null } && p.OwnerId != playbookOwnerId);

    // The Measure's event (C7, D21, D26): one per read of a single playbook, counted in Seq by Source and OthersPages.
    // Candidates are not reads.
    [LoggerMessage(Level = LogLevel.Information, EventName = "PlaybookRead", Message = "PlaybookRead {PlaybookId} {Source} {OthersPages}")]
    private static partial void LogRead(ILogger logger, string playbookId, string source, int othersPages);
}

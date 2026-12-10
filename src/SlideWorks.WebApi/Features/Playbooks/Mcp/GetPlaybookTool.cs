using System.ComponentModel;
using Microsoft.Extensions.Logging;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Playbooks.Mcp;

// get_playbook: resolves an id or short name. One match answers the Markdown brief as text (it holds the prompt) and the
// playbook without its prompt as structured content; several matches answer the candidates and tell the agent to ask.
[McpServerToolType]
public sealed partial class GetPlaybookTool
{
    [McpServerTool(Name = "get_playbook", ReadOnly = true)]
    [Description("Read a playbook and how to run it. The text is a brief: the steps to follow, the inputs to ask the person for, the template to build on and the playbook's prompt. The structured result has the playbook's details without the prompt. A short name that matches more than one playbook (yours and a shared one) answers the candidates: ask the person which one.")]
    public Task<CallToolResult> GetPlaybook(
        IPlaybooks playbooks,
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

            var source = view.Owner == null ? "yours" : "shared";
            LogRead(logger, view.Id, source);
            var (markdown, steps) = PlaybookBrief.From(new PlaybookBriefInput(view, source));
            var detail = new PlaybookDetail(view.Id, view.ShortName, view.Name, view.Purpose, view.Revision, source, view.Owner, view.Template, view.Inputs);
            return (markdown, new GetPlaybookResult(detail, steps, PlaybookUrls.Editor(urls, view.Id), null));
        });

    // The Measure's event (C7, D21): one per read of a single playbook, counted in Seq by Source. Candidates are not reads.
    [LoggerMessage(Level = LogLevel.Information, EventName = "PlaybookRead", Message = "PlaybookRead {PlaybookId} {Source}")]
    private static partial void LogRead(ILogger logger, string playbookId, string source);
}

using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Playbooks.Mcp;

// list_playbooks: the caller's playbooks, those shared with them and other people's public ones, each with the names of its inputs.
[McpServerToolType]
public sealed class ListPlaybooksTool
{
    [McpServerTool(Name = "list_playbooks", ReadOnly = true)]
    [Description("List the playbooks you can use: your own, those shared with you (by email or through a team) and other people's public ones. A playbook pulls pages together and points at a template, to build one kind of deck. Each entry has its id, short name, name, what it is for, the names of its inputs and whether each is required, its template, and whether it is yours, shared with you or public. The list has no prompts: pick by purpose, then call get_playbook with its id or short name to read it.")]
    public Task<CallToolResult> ListPlaybooks(IPlaybooks playbooks, ICurrentActor actor)
        => McpToolErrors.Run(async () =>
        {
            var view = await playbooks.ListAsync(actor);
            var entries = new List<PlaybookListEntry>();
            foreach (var row in view.Mine.Concat(view.SharedWithMe).Concat(view.Public))
            {
                // The list rows carry only counts of inputs, so the names come from the playbook itself.
                var playbook = await playbooks.GetAsync(actor, row.Id);
                entries.Add(new PlaybookListEntry(
                    row.Id,
                    row.ShortName,
                    row.Name,
                    row.Purpose,
                    [.. playbook.Inputs.Select(i => new PlaybookInputSummary(i.Name, i.Required))],
                    row.Template?.Ref,
                    row.Source,
                    row.Owner,
                    row.Parts.Files));
            }

            return new ListPlaybooksResult(entries);
        });
}

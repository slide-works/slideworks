using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Playbooks.Mcp;

// list_playbooks: the caller's playbooks and those shared with them, each with the names of its inputs.
[McpServerToolType]
public sealed class ListPlaybooksTool
{
    [McpServerTool(Name = "list_playbooks", ReadOnly = true)]
    [Description("List the playbooks you can use: your own and those shared with you. A playbook is a saved procedure for building one kind of deck. Each entry has its id, short name, name, what it is for, the names of its inputs and whether each is required, its template, and whether it is yours or shared. The list has no prompts: pick by purpose, then call get_playbook with its id or short name to read it.")]
    public Task<CallToolResult> ListPlaybooks(IPlaybooks playbooks, ICurrentActor actor)
        => McpToolErrors.Run(async () =>
        {
            var view = await playbooks.ListAsync(actor);
            var entries = new List<PlaybookListEntry>();
            foreach (var row in view.Mine.Concat(view.Shared))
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
                    row.Owner == null ? "yours" : "shared",
                    row.Owner));
            }

            return new ListPlaybooksResult(entries);
        });
}

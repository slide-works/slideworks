using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Playbooks.Mcp;

// delete_playbook: the owner removes a playbook (a soft delete).
[McpServerToolType]
public sealed class DeletePlaybookTool
{
    [McpServerTool(Name = "delete_playbook", Destructive = true)]
    [Description("Delete a playbook you own (a soft delete): agents can no longer find it, and everyone it is public or shared with loses it too. Only the owner can delete, even when others can edit it; ask the person before you do.")]
    public Task<CallToolResult> DeletePlaybook(
        IPlaybooks playbooks,
        ICurrentActor actor,
        [Description("The playbook's `pbk_…` id, or its short name as list_playbooks gives it. A short name that matches more than one playbook is refused with the candidates: ask the person which one.")] string playbook)
        => McpToolErrors.Run(async () =>
        {
            var id = await PlaybookTarget.IdAsync(playbooks, actor, playbook);
            await playbooks.DeleteAsync(actor, id);
            return new DeletePlaybookResult(true);
        });
}

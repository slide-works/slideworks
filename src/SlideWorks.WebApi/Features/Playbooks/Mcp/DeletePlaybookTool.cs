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
    [Description("Delete a playbook you own. People it was shared with lose it too. Only the owner can delete; ask the person before you do.")]
    public Task<CallToolResult> DeletePlaybook(
        IPlaybooks playbooks,
        ICurrentActor actor,
        [Description("The playbook's `pbk_…` id, as create_playbook or list_playbooks gives it.")] string playbook)
        => McpToolErrors.Run(async () =>
        {
            await playbooks.DeleteAsync(actor, playbook);
            return new DeletePlaybookResult(true);
        });
}

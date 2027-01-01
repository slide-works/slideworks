using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Backups.Mcp;

[McpServerToolType]
public sealed class BackupStatusTool
{
    public const string TOOL = "backup_status";

    [McpServerTool(Name = TOOL, ReadOnly = true)]
    [Description("See whether this server's backups work: the state in one sentence, where backups go, the schedule, what happens to uploaded files and the last 5 runs. Only for an admin's agent. It changes nothing; the settings are changed on the admin Backups page.")]
    public Task<CallToolResult> BackupStatus(AdminBackupViews views, ICurrentActor actor, IUserAccounts accounts)
        => McpToolErrors.Run(async () =>
        {
            await BackupToolAccess.RequireAdminAsync(actor, accounts);
            return BackupStatusResult.From(await views.BuildAsync(CancellationToken.None));
        });
}

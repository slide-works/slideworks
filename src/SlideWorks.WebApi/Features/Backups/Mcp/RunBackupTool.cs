using System.ComponentModel;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Mcp;

namespace SlideWorks.WebApi.Features.Backups.Mcp;

[McpServerToolType]
public sealed class RunBackupTool
{
    public const string TOOL = "run_backup";

    [McpServerTool(Name = TOOL)]
    [Description("Start a backup of this server now, in the name of the admin you act for. Only for an admin's agent, and only once backups are set up. It returns while the backup is still running, so call backup_status again to see how it ended. A backup deletes the oldest ones beyond the number the settings keep.")]
    public Task<CallToolResult> RunBackup(BackupSettingsCommands commands, ICurrentActor actor, IUserAccounts accounts)
        => McpToolErrors.Run(async () =>
        {
            await BackupToolAccess.RequireAdminAsync(actor, accounts);
            return BackupStatusResult.From(await commands.RunAsync(CancellationToken.None));
        });
}

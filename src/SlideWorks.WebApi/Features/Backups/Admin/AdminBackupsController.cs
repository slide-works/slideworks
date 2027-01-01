using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity.Gate;

namespace SlideWorks.WebApi.Features.Backups;

// The admin's backups page. A body may be empty: the command then words what is missing, as for a member left out.
[Route("api/admin/backups")]
[Authorize(Policy = AdminPolicy.NAME)]
public class AdminBackupsController(AdminBackupViews views, BackupSettingsCommands commands) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<AdminBackupsView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<AdminBackupsView> Get(CancellationToken cancellationToken) => views.BuildAsync(cancellationToken);

    [HttpPut]
    [BackupBodyErrors]
    [ProducesResponseType<AdminBackupsView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<AdminBackupsView> Put([FromBody] BackupSettingsInput? input, CancellationToken cancellationToken) =>
        commands.SaveAsync(input, cancellationToken);

    [HttpPost("test")]
    [BackupBodyErrors]
    [ProducesResponseType<BackupTestView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<BackupTestView> Test([FromBody] BackupDestinationInput? input, CancellationToken cancellationToken) =>
        commands.TestAsync(input, cancellationToken);

    [HttpPost("schedule")]
    [BackupBodyErrors]
    [ProducesResponseType<BackupScheduleView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public BackupScheduleView Schedule([FromBody] BackupScheduleInput? input) => views.Schedule(input?.Cron);

    [HttpPost("run")]
    [ProducesResponseType<AdminBackupsView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<AdminBackupsView> Run(CancellationToken cancellationToken) => commands.RunAsync(cancellationToken);
}

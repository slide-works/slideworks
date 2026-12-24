using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity.Gate;

namespace SlideWorks.WebApi.Features.TeamDirectory.Admin;

// What an admin sees of the team directory and its syncs. Nothing here changes anything.
[Route("api/admin/directory")]
[Authorize(Policy = AdminPolicy.NAME)]
public class AdminDirectoryController(AdminDirectoryViews views) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<AdminDirectoryView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<AdminDirectoryView> Get() => views.BuildAsync();
}

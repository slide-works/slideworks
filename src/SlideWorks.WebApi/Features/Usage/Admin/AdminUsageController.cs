using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity.Gate;

namespace SlideWorks.WebApi.Features.Usage.Admin;

// The admin's switch for the feature counts this server sends.
[Route("api/admin/usage")]
[Authorize(Policy = AdminPolicy.NAME)]
public class AdminUsageController(AdminUsage usage) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<AdminUsageView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<AdminUsageView> Get(CancellationToken cancellationToken) => usage.GetAsync(cancellationToken);

    [HttpPut]
    [ProducesResponseType<AdminUsageView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<AdminUsageView> Put(SetUsageRequest request, CancellationToken cancellationToken) => usage.SetAsync(request, cancellationToken);

    // OK on the notice. It never changes an answer an admin has already given.
    [HttpPost("notice")]
    [ProducesResponseType<AdminUsageView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<AdminUsageView> AcknowledgeNotice(CancellationToken cancellationToken) => usage.AcknowledgeAsync(cancellationToken);
}

using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Features.TeamDirectory.Views;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.RequestLimits;

namespace SlideWorks.WebApi.Features.TeamDirectory.Teams;

// The teams a person sharing can pick (C7). Any approved person may call these (D14): the default policy gives a signed-out
// caller 401 and a pending one 403.
[Route("api/teams")]
public class TeamsController(TeamLookup teams) : ApiControllerBase
{
    // Two lists of up to 50 entries each.
    public const int MAX_BODY_BYTES = 32 * 1024;

    [HttpGet]
    [ProducesResponseType<TeamSearchView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    public Task<TeamSearchView> Search([FromQuery] string? query) => teams.SearchAsync(query);

    [HttpGet("{id}/people")]
    [ProducesResponseType<TeamPeopleView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<TeamPeopleView> People(string id) => teams.PeopleAsync(id);

    [HttpPost("overlap")]
    [RequestBodyLimit(MAX_BODY_BYTES)]
    [ProducesResponseType<TeamOverlapView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    public Task<TeamOverlapView> Overlap(TeamOverlapRequest request) => teams.OverlapAsync(request);
}

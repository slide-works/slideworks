using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Features.TranslationEngine.Settings;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity.Gate;

namespace SlideWorks.WebApi.Features.TranslationEngine.Admin;

// Admins choose which model translates which languages (K9). Every write answers with the whole refreshed view; Try it
// answers one result. A pair's {a}/{b} may come in either order.
[Route("api/admin/translations")]
[Authorize(Policy = AdminPolicy.NAME)]
public class AdminTranslationsController(IAdminTranslationViews views, IAdminTranslationCommands commands, IHostedModelCommands hosted, ITryTranslation tries) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<AdminTranslationsView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<AdminTranslationsView> Get(CancellationToken cancellationToken) => views.BuildAsync(cancellationToken);

    [HttpPut("default")]
    [ProducesResponseType<AdminTranslationsView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<AdminTranslationsView> SetDefault(SetDefaultModelRequest request, CancellationToken cancellationToken)
        => commands.SetDefaultAsync(request, cancellationToken);

    [HttpPut("debug")]
    [ProducesResponseType<AdminTranslationsView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<AdminTranslationsView> SetCaptionDebug(SetCaptionDebugRequest request, CancellationToken cancellationToken)
        => commands.SetCaptionDebugAsync(request, cancellationToken);

    [HttpPost("pairs")]
    [ProducesResponseType<AdminTranslationsView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<AdminTranslationsView> AddPair(AddPairRequest request, CancellationToken cancellationToken)
        => commands.AddPairAsync(request, cancellationToken);

    [HttpPut("pairs/{a}/{b}")]
    [ProducesResponseType<AdminTranslationsView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<AdminTranslationsView> SetPairModel(string a, string b, SetPairModelRequest request, CancellationToken cancellationToken)
        => commands.SetPairModelAsync(a, b, request, cancellationToken);

    [HttpDelete("pairs/{a}/{b}")]
    [ProducesResponseType<AdminTranslationsView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<AdminTranslationsView> RemovePair(string a, string b, CancellationToken cancellationToken)
        => commands.RemovePairAsync(a, b, cancellationToken);

    [HttpPost("models")]
    [ProducesResponseType<AdminTranslationsView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status503ServiceUnavailable)]
    public Task<AdminTranslationsView> AddModel(AddOpenRouterModelRequest request, CancellationToken cancellationToken)
        => hosted.AddAsync(request, cancellationToken);

    [HttpDelete("models/{id}")]
    [ProducesResponseType<AdminTranslationsView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status503ServiceUnavailable)]
    public Task<AdminTranslationsView> RemoveModel(string id, CancellationToken cancellationToken)
        => hosted.RemoveAsync(id, cancellationToken);

    [HttpPost("try")]
    [ProducesResponseType<TranslationTryResult>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<TranslationTryResult> Try(TryTranslationRequest request, CancellationToken cancellationToken)
        => tries.TryAsync(request, cancellationToken);
}

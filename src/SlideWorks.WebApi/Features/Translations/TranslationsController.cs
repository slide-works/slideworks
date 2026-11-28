using Microsoft.AspNetCore.Mvc;
using SlideWorks.WebApi.Features.Translations.Mcp;
using SlideWorks.WebApi.Features.Translations.Views;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Translations;

// The deck page's Translations card (SW-886 K7 translations.json): for a person who can edit the deck. Anyone else gets
// 404 "Deck not found". A PUT changes only what its body gives; a refusal is 400 with the server's own message.
[Route("api/decks/{id}/translations")]
public class TranslationsController(TranslationsCard card) : ApiControllerBase
{
    [HttpGet]
    [ProducesResponseType<TranslationsView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<TranslationsView> Get(string id) => card.GetAsync(id);

    [HttpPut]
    [ProducesResponseType<TranslationsView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<TranslationsView> Put(string id, SetTranslationsChange change) => card.ChangeAsync(id, change);
}

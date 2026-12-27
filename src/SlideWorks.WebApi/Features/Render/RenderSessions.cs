using Agoda.IoC.Core;
using SlideWorks.Core.Rendering;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Render.Draft;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Render;

// Render tokens on a request (L9). A headless page sends its token in the X-Render-Token header. An <img> can't send a
// header, so the page first trades the header for the sw_render cookie (Start), which only /api/images and /api/templates ever receive.
// Either way the token opens only what it was issued for: a deck token its one deck, a Draft token one template
// version's files and nothing else. A token for another subject, an expired one or a forged one opens nothing, and the
// caller sees the same 404 as for an unknown deck, image or preview.
[RegisterPerRequest]
public class RenderSessions
{
    public const string HEADER = "X-Render-Token";
    public const string COOKIE = "sw_render";
    // Images, and the files of a template (fonts, logos, art). Two narrow paths rather than /api, so the token reaches
    // no other route.
    public static readonly string[] COOKIE_PATHS = ["/api/images", "/api/templates"];

    private static readonly RenderPurpose[] DECK_PURPOSES = [RenderPurpose.Preview, RenderPurpose.Card, RenderPurpose.Print, RenderPurpose.Speaker];
    private static readonly RenderPurpose[] DRAFT_PURPOSES = [RenderPurpose.Draft];

    private readonly IRenderTokens _tokens;
    private readonly TimeProvider _clock;
    private readonly string? _headerToken;
    private readonly string? _cookieToken;

    // AG0009 is about passing the whole HttpContext into helpers. The accessor is how a per-request service reaches the
    // request, and only the two token values are kept.
#pragma warning disable AG0009
    public RenderSessions(IRenderTokens tokens, TimeProvider clock, IHttpContextAccessor httpContextAccessor)
#pragma warning restore AG0009
    {
        _tokens = tokens;
        _clock = clock;
        var request = httpContextAccessor.HttpContext?.Request;
        _headerToken = request?.Headers[HEADER].ToString();
        _cookieToken = request?.Cookies[COOKIE];
    }

    // The cookie lasts as long as a token of its purpose lives from now. A token issued a little earlier expires first,
    // and every image read checks the token itself again, so an expired token in a live cookie opens nothing.
    public RenderSessionResult Start(string deckId, string? token)
    {
        var draft = DraftSubject.Is(deckId);
        var purpose = PurposeOf(token, deckId, draft ? DRAFT_PURPOSES : DECK_PURPOSES)
            ?? throw new NotFoundException(draft ? DraftRenders.NOT_FOUND : DeckReader.NOT_FOUND);
        return new RenderSessionResult(token!, _clock.GetUtcNow().Add(RenderTokens.LifetimeOf(purpose)));
    }

    // Whether this request carries any token at all, so a caller can skip reading what it would check one against.
    public bool CarriesToken => !string.IsNullOrEmpty(_headerToken) || !string.IsNullOrEmpty(_cookieToken);

    // True when this request carries a live render token, in the header or the cookie, for this deck.
    public bool AllowsImagesOf(string deckId) => Carries(deckId, DECK_PURPOSES);

    // True when this request carries a live Draft token for this template version.
    public bool AllowsDraftOf(string templateRef, int version) => Carries(DraftSubject.Of(templateRef, version), DRAFT_PURPOSES);

    private bool Carries(string subject, RenderPurpose[] purposes) =>
        PurposeOf(_headerToken, subject, purposes) != null || PurposeOf(_cookieToken, subject, purposes) != null;

    private RenderPurpose? PurposeOf(string? token, string subject, RenderPurpose[] purposes) =>
        purposes.Where(purpose => _tokens.Validate(token, subject, purpose)).Cast<RenderPurpose?>().FirstOrDefault();
}

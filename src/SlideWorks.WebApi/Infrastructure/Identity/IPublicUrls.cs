namespace SlideWorks.WebApi.Infrastructure.Identity;

// The absolute URLs SlideWorks hands out: links to decks, the MCP endpoint and the OAuth metadata. They come from
// SLIDEWORKS_PUBLIC_URL, never from a request's Host header, so a forged Host can't reach a link or OAuth metadata.
// The connect card can copy a different address (SLIDEWORKS_MCP_URL); that does not move the endpoint or the resource.
public interface IPublicUrls
{
    // The origin people and agents reach SlideWorks at, with no trailing slash, such as https://slideworks.example.
    string Base { get; }

    // {Base}/mcp, the MCP endpoint and the one OAuth resource.
    string Mcp { get; }

    // The address the library's connect card copies. SLIDEWORKS_MCP_URL when set, otherwise Mcp.
    string AdvertisedMcp { get; }

    // {Base}/d/{id}/{slug}, plus #{slide} or #{slide}.{step} when given. A step without a slide throws ArgumentException.
    string Deck(string id, string slug, int? slide = null, int? step = null);
}

using SlideWorks.WebApi.Features.Join;

namespace SlideWorks.WebApi.Features.DeckFiles.Room;

// A guest's files, during and after the talk (SW-569 C11). The implementation reads sw_guest and the caller's address from
// the request, reads and sets the sw_files_<code> cookie, applies the join-code lookup limit and sets the caching headers of
// what it answers. A refused file is DeckFileRefusals.FileNotFound(); an unknown code is no_session.
public interface IGuestFiles
{
    // language is the page's, for the words of until; null is English.
    Task<GuestFilesView> ListAsync(string code, string? language, HttpRequest request, HttpResponse response, CancellationToken cancellationToken);

    Task<GuestFileContent> OpenAsync(string code, string fileId, HttpRequest request, HttpResponse response, CancellationToken cancellationToken);

    Task<GuestFileLink> LinkAsync(string code, string fileId, HttpRequest request, HttpResponse response, CancellationToken cancellationToken);

    // The bytes behind a link's token.
    Task<GuestFileContent> OpenLinkAsync(string token, CancellationToken cancellationToken);

    // Called by GET /api/join/{code} when the deck offers a file: keeps who this phone is for the deck. deckId is the
    // code's deck, which never goes on the wire.
    Task RememberAsync(string code, string deckId, HttpRequest request, HttpResponse response, CancellationToken cancellationToken);
}

using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Join;

namespace SlideWorks.WebApi.Features.DeckFiles.Room;

// TODO: a stub until guest downloads are built: no code lists a file, no file downloads and nothing is remembered. The
// real one asks RoomFiles for the guest's session, sets the cookie and reads the bytes from the instance's copy.
[RegisterPerRequest]
public class GuestFiles : IGuestFiles
{
    public Task<GuestFilesView> ListAsync(string code, string? language, HttpRequest request, HttpResponse response, CancellationToken cancellationToken)
        => Task.FromResult(new GuestFilesView([], null));

    public Task<GuestFileContent> OpenAsync(string code, string fileId, HttpRequest request, HttpResponse response, CancellationToken cancellationToken)
        => Task.FromException<GuestFileContent>(DeckFileRefusals.FileNotFound());

    public Task<GuestFileLink> LinkAsync(string code, string fileId, HttpRequest request, HttpResponse response, CancellationToken cancellationToken)
        => Task.FromException<GuestFileLink>(DeckFileRefusals.FileNotFound());

    public Task<GuestFileContent> OpenLinkAsync(string token, CancellationToken cancellationToken)
        => Task.FromException<GuestFileContent>(DeckFileRefusals.FileNotFound());

    public Task RememberAsync(string code, string deckId, HttpRequest request, HttpResponse response, CancellationToken cancellationToken) => Task.CompletedTask;
}

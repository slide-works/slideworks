using SlideWorks.WebApi.Features.DeckFiles.Contracts;
using SlideWorks.WebApi.Features.DeckFiles.Mcp;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.DeckFiles;

// A deck's files for agents: the four tools and the one-time addresses they hand out. Slides are 1-based numbers. A deck the
// actor's person can't edit is NotFoundException "Deck not found"; a file of such a deck is DeckFileRefusals.FileNotFound().
public interface IDeckFileLinks
{
    // Replaces is the id of the file the upload is a new version of; name, slides and note then apply when given.
    Task<DeckFileUploadLink> StartUploadAsync(string deckId, string name, IReadOnlyList<int>? slides, string? note, string? replaces, ICurrentActor actor, CancellationToken cancellationToken);

    // Anonymous: the token is the credential. A malformed, expired, used or refused one is DeckFileRefusals.AddressGone().
    Task<DeckFileUploaded> CompleteUploadAsync(string token, Stream body, long? declaredBytes, CancellationToken cancellationToken);

    Task<ListDeckFilesResult> ListAsync(string deckId, ICurrentActor actor, CancellationToken cancellationToken);

    // Each of name, slides and note stays when null.
    Task<UpdateDeckFileResult> UpdateAsync(string fileId, string? name, IReadOnlyList<int>? slides, string? note, ICurrentActor actor, CancellationToken cancellationToken);

    Task<RemoveDeckFileResult> RemoveAsync(string fileId, ICurrentActor actor, CancellationToken cancellationToken);

    // Anonymous, as CompleteUploadAsync.
    Task<DeckFileContent> OpenDownloadAsync(string token, CancellationToken cancellationToken);
}

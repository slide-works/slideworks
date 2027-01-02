namespace SlideWorks.WebApi.Features.DeckFiles.Copies;

// Deck files from a copy on this instance's own disk, so that no database connection, and no whole file in memory, is
// held while a phone downloads (SW-569 C12).
public interface IDeckFileCopies
{
    // The version's whole content as a read-only, seekable file stream, which the caller disposes. The first caller copies
    // it from the blob store and the rest wait for that one copy; cancelling one caller leaves the copy running for the
    // others. It never returns null: a version with no blob, and a copy that fails, throw to every caller waiting, and the
    // next call tries again. Who may read the file is the caller's to check first.
    Task<Stream> OpenAsync(string deckId, Guid versionId, CancellationToken cancellationToken);
}

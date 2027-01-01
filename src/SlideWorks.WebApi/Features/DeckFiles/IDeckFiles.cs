using SlideWorks.WebApi.Features.DeckFiles.Contracts;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.DeckFiles;

// A deck's files for the people who edit it. Every method checks access itself: a deck the actor can't view is
// NotFoundException, one they can view but not edit is DeckFileRefusals.NotEditor(). Refusals are DeckFileRefusedException.
// Tool is the MCP tool's name for the activity entry, null from the web. DeclaredBytes is the request's Content-Length,
// null when the body has none.
public interface IDeckFiles
{
    Task<DeckFileView> AddAsync(string deckId, string? name, Guid? slideId, bool keepBoth, Stream body, long? declaredBytes, ICurrentActor actor, string? tool, CancellationToken cancellationToken);

    Task<DeckFileDetail> GetAsync(string deckId, string fileId, ICurrentActor actor, CancellationToken cancellationToken);

    // One change in one transaction with one activity entry. Each of name, note and slideIds stays when null; an empty note
    // clears it; slideIds is the whole list.
    Task<DeckFileView> ChangeAsync(string deckId, string fileId, string? name, string? note, IReadOnlyList<Guid>? slideIds, ICurrentActor actor, string? tool, CancellationToken cancellationToken);

    Task<DeckFileView> LinkSlideAsync(string deckId, string fileId, Guid slideId, ICurrentActor actor, string? tool, CancellationToken cancellationToken);

    Task<DeckFileView> UnlinkSlideAsync(string deckId, string fileId, Guid slideId, ICurrentActor actor, string? tool, CancellationToken cancellationToken);

    Task<DeckFileView> ReplaceAsync(string deckId, string fileId, Stream body, long? declaredBytes, ICurrentActor actor, string? tool, CancellationToken cancellationToken);

    Task<DeckFileView> UseVersionAsync(string deckId, string fileId, int number, ICurrentActor actor, string? tool, CancellationToken cancellationToken);

    Task<DeckFileContent> OpenVersionAsync(string deckId, string fileId, int number, ICurrentActor actor, CancellationToken cancellationToken);

    Task RemoveAsync(string deckId, string fileId, ICurrentActor actor, string? tool, CancellationToken cancellationToken);

    Task<DeckFileView> RestoreAsync(string deckId, string fileId, ICurrentActor actor, string? tool, CancellationToken cancellationToken);
}

using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.DeckFiles.Contracts;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.DeckFiles;

// TODO: answers the sample after the access check and stores nothing. Replaced by the store-backed service.
[RegisterPerRequest]
public class StubDeckFiles(IDeckAccess access) : IDeckFiles
{
    public Task<DeckFileView> AddAsync(string deckId, string? name, Guid? slideId, bool keepBoth, Stream body, long? declaredBytes, ICurrentActor actor, string? tool, CancellationToken cancellationToken)
        => AnswerAsync(deckId, actor, DeckFileSamples.Worksheet);

    public Task<DeckFileDetail> GetAsync(string deckId, string fileId, ICurrentActor actor, CancellationToken cancellationToken)
        => AnswerAsync(deckId, actor, DeckFileSamples.Detail);

    public Task<DeckFileView> ChangeAsync(string deckId, string fileId, string? name, string? note, IReadOnlyList<Guid>? slideIds, ICurrentActor actor, string? tool, CancellationToken cancellationToken)
        => AnswerAsync(deckId, actor, DeckFileSamples.Worksheet);

    public Task<DeckFileView> LinkSlideAsync(string deckId, string fileId, Guid slideId, ICurrentActor actor, string? tool, CancellationToken cancellationToken)
        => AnswerAsync(deckId, actor, DeckFileSamples.Worksheet);

    public Task<DeckFileView> UnlinkSlideAsync(string deckId, string fileId, Guid slideId, ICurrentActor actor, string? tool, CancellationToken cancellationToken)
        => AnswerAsync(deckId, actor, DeckFileSamples.Worksheet);

    public Task<DeckFileView> ReplaceAsync(string deckId, string fileId, Stream body, long? declaredBytes, ICurrentActor actor, string? tool, CancellationToken cancellationToken)
        => AnswerAsync(deckId, actor, DeckFileSamples.Worksheet);

    public Task<DeckFileView> UseVersionAsync(string deckId, string fileId, int number, ICurrentActor actor, string? tool, CancellationToken cancellationToken)
        => AnswerAsync(deckId, actor, DeckFileSamples.Worksheet);

    public Task<DeckFileContent> OpenVersionAsync(string deckId, string fileId, int number, ICurrentActor actor, CancellationToken cancellationToken)
        => AnswerAsync(deckId, actor, DeckFileSamples.Content());

    public Task RemoveAsync(string deckId, string fileId, ICurrentActor actor, string? tool, CancellationToken cancellationToken)
        => AnswerAsync(deckId, actor, true);

    public Task<DeckFileView> RestoreAsync(string deckId, string fileId, ICurrentActor actor, string? tool, CancellationToken cancellationToken)
        => AnswerAsync(deckId, actor, DeckFileSamples.Worksheet);

    private async Task<T> AnswerAsync<T>(string deckId, ICurrentActor actor, T answer)
    {
        if (!await access.CanViewAsync(deckId, actor))
        {
            throw new NotFoundException(DeckReader.NOT_FOUND);
        }
        if (!await access.CanEditAsync(deckId, actor))
        {
            throw DeckFileRefusals.NotEditor();
        }
        return answer;
    }
}

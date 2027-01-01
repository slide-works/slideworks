using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.DeckFiles.Contracts;
using SlideWorks.WebApi.Features.DeckFiles.Mcp;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.DeckFiles;

// TODO: answers samples and keeps no address. Replaced by the store-backed service.
[RegisterPerRequest]
public class StubDeckFileLinks(IDeckAccess access) : IDeckFileLinks
{
    private static readonly string BASE_URL = $"{Uri.UriSchemeHttps}://slideworks.example/api/deck-files/";
    private const string EXPIRES = "in 10 minutes";

    public async Task<DeckFileUploadLink> StartUploadAsync(string deckId, string name, IReadOnlyList<int>? slides, string? note, string? replaces, ICurrentActor actor, CancellationToken cancellationToken)
    {
        await RequireEditorAsync(deckId, actor);
        return new DeckFileUploadLink(DeckFileSamples.FILE_ID, BASE_URL + "uploads/sample-upload", EXPIRES);
    }

    public Task<DeckFileUploaded> CompleteUploadAsync(string token, Stream body, long? declaredBytes, CancellationToken cancellationToken)
        => Task.FromResult(new DeckFileUploaded(DeckFileSamples.FILE_ID, "worksheet.pdf", 2, "1.2 MB"));

    public async Task<ListDeckFilesResult> ListAsync(string deckId, ICurrentActor actor, CancellationToken cancellationToken)
    {
        await RequireEditorAsync(deckId, actor);
        return new ListDeckFilesResult(
            [new ListedDeckFile(DeckFileSamples.FILE_ID, "worksheet.pdf", "1.2 MB", 2, [3], "One copy for each table.", BASE_URL + "downloads/sample-download")],
            EXPIRES);
    }

    public Task<UpdateDeckFileResult> UpdateAsync(string fileId, string? name, IReadOnlyList<int>? slides, string? note, ICurrentActor actor, CancellationToken cancellationToken)
        => Task.FromResult(new UpdateDeckFileResult(DeckFileSamples.FILE_ID, "worksheet.pdf", [3], "One copy for each table."));

    public Task<RemoveDeckFileResult> RemoveAsync(string fileId, ICurrentActor actor, CancellationToken cancellationToken)
        => Task.FromResult(new RemoveDeckFileResult(DeckFileSamples.FILE_ID, true));

    public Task<DeckFileContent> OpenDownloadAsync(string token, CancellationToken cancellationToken)
        => Task.FromResult(DeckFileSamples.Content());

    private async Task RequireEditorAsync(string deckId, ICurrentActor actor)
    {
        if (!await access.CanEditAsync(deckId, actor))
        {
            throw new NotFoundException(DeckReader.NOT_FOUND);
        }
    }
}

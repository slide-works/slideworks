using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.DeckFiles.Contracts;

namespace SlideWorks.WebApi.Features.DeckFiles;

// TODO: no deck has a file yet. Replaced by the reads of the stored files.
[RegisterPerRequest]
public class StubDeckFileViews : IDeckFileViews
{
    public Task<DeckFilesView> ForDeckAsync(string deckId)
        => Task.FromResult(new DeckFilesView([], DeckFileLimits.FILES_MAX, DeckFileLimits.BYTES_MAX));

    public Task<IReadOnlyDictionary<Guid, IReadOnlyList<DeckSlideFile>>> BySlideAsync(string deckId)
        => Task.FromResult<IReadOnlyDictionary<Guid, IReadOnlyList<DeckSlideFile>>>(new Dictionary<Guid, IReadOnlyList<DeckSlideFile>>());
}

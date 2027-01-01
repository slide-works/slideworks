using SlideWorks.WebApi.Features.DeckFiles.Contracts;

namespace SlideWorks.WebApi.Features.DeckFiles;

// The reads of a deck's files that other screens and tools include. Neither checks access: the caller has already required an
// editor.
public interface IDeckFileViews
{
    Task<DeckFilesView> ForDeckAsync(string deckId);

    // The live files of each live slide, keyed by the slide's id. A slide with none has no entry.
    Task<IReadOnlyDictionary<Guid, IReadOnlyList<DeckSlideFile>>> BySlideAsync(string deckId);
}

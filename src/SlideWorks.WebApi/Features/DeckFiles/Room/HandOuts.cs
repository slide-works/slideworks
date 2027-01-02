using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Presenting.Views;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.DeckFiles.Room;

// TODO: a stub until Hand out is built: it refuses every press and gives the presenter no files. The real one writes a
// DeckFileHandout, records the activity, refreshes the audience and reads the deck's files.
[RegisterPerRequest]
public class HandOuts : IHandOuts
{
    public Task HandOutAsync(string deckId, string fileId, ICurrentActor actor, CancellationToken cancellationToken)
        => Task.FromException(DeckFileRefusals.FileNotFound());

    public Task<IReadOnlyList<PresenterFile>> ForPresenterAsync(string deckId, CancellationToken cancellationToken)
        => Task.FromResult<IReadOnlyList<PresenterFile>>([]);
}

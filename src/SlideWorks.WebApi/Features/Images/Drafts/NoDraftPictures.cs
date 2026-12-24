using System.Text.Json;

namespace SlideWorks.WebApi.Features.Images.Drafts;

// IDraftPictures with server previews off: there are no drafts.
public sealed class NoDraftPictures : IDraftPictures
{
    public IDeckImages Over(IDeckImages images) => images;

    public Task<IReadOnlyList<string>> AdoptAsync(string deckId, string layout, JsonElement slots, CancellationToken ct)
        => Task.FromResult<IReadOnlyList<string>>([]);

    public Task DiscardAsync(string deckId, IReadOnlyList<string> ids) => Task.CompletedTask;
}

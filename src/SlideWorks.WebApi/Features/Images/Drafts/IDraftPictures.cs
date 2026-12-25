using System.Text.Json;

namespace SlideWorks.WebApi.Features.Images.Drafts;

// Pictures image_guide drew, used in a deck's slides.
public interface IDraftPictures
{
    // images, also knowing the caller's own unexpired drafts.
    IDeckImages Over(IDeckImages images);

    // Copies each draft the slide's image slots name into the deck, and returns the ids it copied. It runs inside the
    // caller's transaction, under the deck's lock, after every other check of the slide.
    Task<IReadOnlyList<string>> AdoptAsync(string deckId, string layout, JsonElement slots, CancellationToken ct);

    // Deletes the copies when that transaction did not commit.
    Task DiscardAsync(string deckId, IReadOnlyList<string> ids);
}

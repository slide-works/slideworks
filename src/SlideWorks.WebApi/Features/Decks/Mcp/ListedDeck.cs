using System.Text.Json.Serialization;
using SlideWorks.WebApi.Features.Decks.Views;

namespace SlideWorks.WebApi.Features.Decks.Mcp;

// One deck in list_decks. Id is what every other tool takes as deck; Url is the absolute player link; UpdatedLabel says
// when it last changed ("2 min ago"). Access is "owner", "write" or "read" (D22). Parent is the deck it is inside, when
// that one is listed too; Folder and Pinned are the caller's own; HiddenParent is true when the caller's own deck is
// inside a parent they can't open (SW-1922 C3).
public sealed record ListedDeck(
    string Id,
    string Slug,
    string Title,
    string? Subtitle,
    int SlideCount,
    DeckSharing Sharing,
    string Url,
    string UpdatedLabel,
    string Access,
    string? Parent,
    string? Folder,
    bool Pinned,
    [property: JsonPropertyName("hidden_parent")] bool HiddenParent)
{
    public static ListedDeck From(DeckRow row, string url)
        => new(row.Id, row.Slug, row.Title, row.Subtitle, row.SlideCount, row.Sharing, url, row.UpdatedLabel, "owner",
            row.ParentId, row.FolderId, row.Pinned, row.HiddenParentId != null);

    // Only a deck's owner is told of a hidden parent.
    public static ListedDeck From(SharedDeckRow row, string url)
        => new(row.Id, row.Slug, row.Title, row.Subtitle, row.SlideCount, row.Sharing, url, row.UpdatedLabel, row.Access,
            row.ParentId, row.FolderId, row.Pinned, HiddenParent: false);
}

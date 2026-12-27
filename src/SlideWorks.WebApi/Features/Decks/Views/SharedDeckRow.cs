using SlideWorks.WebApi.Features.Accounts.Avatars;

namespace SlideWorks.WebApi.Features.Decks.Views;

// A deck someone else shared with the caller by name: a DeckRow plus the owner's name and the caller's access, "read" or "write" (C4).
// ParentId, FolderId, Pinned and UpdatedAt are as on a DeckRow; CanTakeOut says the caller owns the parent (C3). There is
// no HiddenParentId: only a deck's owner is told of a hidden parent.
public sealed record SharedDeckRow(
    string Id,
    string Slug,
    string Title,
    string? Subtitle,
    int SlideCount,
    LastChange? LastChange,
    DeckSharing Sharing,
    int ViewerCount,
    string UpdatedLabel,
    string PlayUrl,
    string OwnerName,
    AvatarView OwnerAvatar,
    string Access,
    int TeamCount,
    string? Through,
    string? ParentId,
    string? FolderId,
    bool Pinned,
    DateTimeOffset UpdatedAt,
    bool CanTakeOut)
{
    public static SharedDeckRow From(DeckRow row, string ownerName, AvatarView ownerAvatar, string access, string? through, bool canTakeOut) => new(
        row.Id,
        row.Slug,
        row.Title,
        row.Subtitle,
        row.SlideCount,
        row.LastChange,
        row.Sharing,
        row.ViewerCount,
        row.UpdatedLabel,
        row.PlayUrl,
        ownerName,
        ownerAvatar,
        access,
        row.TeamCount,
        through,
        row.ParentId,
        row.FolderId,
        row.Pinned,
        row.UpdatedAt,
        canTakeOut);
}

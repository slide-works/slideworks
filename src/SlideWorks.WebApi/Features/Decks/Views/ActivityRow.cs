using SlideWorks.WebApi.Features.Accounts.Avatars;
using SlideWorks.WebApi.Features.Activity;
using SlideWorks.WebApi.Features.DeckFiles;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Decks.Views;

// One entry of the deck page's change log. ActorKind goes on the wire as "agent" or "person" and Via as "mcp" or "web"
// (every enum is camelCase on the wire); the activity log stores both by their C# names. Tool is the MCP tool, null for
// a change made in the browser. AtLabel is formatted on the server ("2 min ago"). IsMe is true for a person's entry made by the viewer (the entry's actor user id is the viewer's id).
// Avatar is that user's; null for an agent (no screen shows one), and when the entry has no user or the user is gone.
public sealed record ActivityRow(string Actor, ActorKind ActorKind, ActorVia Via, string? Tool, string Summary, string AtLabel, bool IsMe, AvatarView? Avatar = null)
{
    public static ActivityRow From(ActivityEntryRow entry, string atLabel, bool isOwner, Guid? viewerId, AvatarView? avatar = null) => new(
        entry.ActorName,
        Enum.Parse<ActorKind>(entry.ActorKind),
        Enum.Parse<ActorVia>(entry.Via),
        entry.Tool,
        Visible(entry.Summary, isOwner),
        atLabel,
        entry.ActorKind == nameof(ActorKind.Person) && entry.ActorUserId is not null && entry.ActorUserId == viewerId,
        entry.ActorKind == nameof(ActorKind.Person) ? avatar : null);

    // A stored summary as a person reads it: without the mark of a files entry, and without who was shared with unless they own the deck.
    public static string Visible(string summary, bool isOwner)
        => summary.StartsWith(DeckFileWrites.ACTIVITY_PREFIX, StringComparison.Ordinal)
            ? summary[DeckFileWrites.ACTIVITY_PREFIX.Length..]
            : SharingActivity.Visible(summary, isOwner);
}

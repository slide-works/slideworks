using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Sharing.Sources;
using SlideWorks.WebApi.Features.TeamDirectory;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Sharing;

// K8, C5. The owner may view, edit and present; an agent acts as the presenter it works for. A deck shared by link may be
// viewed by anyone, signed in or not. A person on the deck's list (read or write, compared after ViewerEmails.Normalize)
// may view it at level named or link, and edit it with write at those levels, as a person or through their own agent. A
// live team on the deck's list counts as a name on it for each of its members while a team directory is set up, and the
// higher of the two accesses wins (C9). At level private only the owner gets in, people and teams with write included;
// their rows are kept (D12). A pending person counts
// (SW-54 D2): approval gates making decks, not opening one shared with you. Only IsOwnerAsync gates sharing, the title,
// deleting and transferring (D7). An unknown deck is false for all, so callers answer it exactly as a forbidden one.
//
// Viewing, editing and presenting apply those rules to each of the deck's sources (IDeckSources: the deck and its live
// parent) and take the highest, so a parent's owner gets in to every deck inside and may edit it (SW-1922 C2, D16). The
// owner-only answers look at the deck alone.
[RegisterPerRequest(For = typeof(IDeckAccess))]
public class DeckAccess(AppDbContext db, IDeckSources sources, IGroupMembership membership) : IDeckAccess
{
    public Task<bool> CanViewAsync(string deckId, ICurrentActor actor)
    {
        var presenterId = actor.PresenterId;
        var email = SignedInEmail(actor);
        var teams = membership.GroupIdsOf(email);
        return sources.Of(deckId).AnyAsync(source => source.OwnerId == presenterId
            || source.Sharing == DeckSharing.Link
            || (source.Sharing == DeckSharing.Named
                && (db.DeckViewers.Any(v => v.DeckId == source.Id && v.Email == email)
                    || db.DeckGroupGrants.Any(g => g.DeckId == source.Id && g.RemovedAt == null && teams.Contains(g.GroupId)))));
    }

    public Task<bool> CanEditAsync(string deckId, ICurrentActor actor)
    {
        var presenterId = actor.PresenterId;
        var email = SignedInEmail(actor);
        var teams = membership.GroupIdsOf(email);
        return sources.Of(deckId).AnyAsync(source => source.OwnerId == presenterId
            || (source.Sharing != DeckSharing.Private
                && (db.DeckViewers.Any(v => v.DeckId == source.Id && v.Email == email && v.Access == DeckViewerAccess.Write)
                    || db.DeckGroupGrants.Any(g => g.DeckId == source.Id && g.RemovedAt == null && teams.Contains(g.GroupId)
                        && g.Access == DeckViewerAccess.Write))));
    }

    public Task<bool> IsOwnerAsync(string deckId, ICurrentActor actor)
        => OwnsAsync(deckId, actor, deleted: false);

    public Task<bool> IsDeletedOwnerAsync(string deckId, ICurrentActor actor)
        => OwnsAsync(deckId, actor, deleted: true);

    private async Task<bool> OwnsAsync(string deckId, ICurrentActor actor, bool deleted)
    {
        var presenterId = actor.PresenterId;
        var decks = deleted ? db.Decks.IgnoreQueryFilters().Where(d => d.DeletedAt != null) : db.Decks;
        return presenterId != null && await decks.AnyAsync(d => d.Id == deckId && d.OwnerId == presenterId);
    }

    public async Task<bool> CanPresentAsync(string deckId, ICurrentActor actor)
        => actor.Kind == ActorKind.Person && await CanEditAsync(deckId, actor);

    // Null for a caller no list can name, which matches no row.
    private static string? SignedInEmail(ICurrentActor actor)
        => actor.IsSignedIn && !string.IsNullOrWhiteSpace(actor.Email) ? ViewerEmails.Normalize(actor.Email) : null;
}

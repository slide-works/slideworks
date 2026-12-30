using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Accounts;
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
        => Editable(sources.Of(deckId), actor).AnyAsync();

    // SW-2070: the owner, or a named person/team on the deck's viewer list (read or write, unlike CanEditAsync which
    // needs write) while Sharing isn't Private. False for a deck shared only by Link with no named entries, and false
    // for an agent actor. A person still waiting for approval may watch a deck they are named on, but the feedback API
    // refuses them and the client then leaves the player for /pending, so they can't comment either.
    public Task<bool> CanCommentAsync(string deckId, ICurrentActor actor)
    {
        if (actor.Kind != ActorKind.Person || actor.Access != UserAccess.Approved)
        {
            return Task.FromResult(false);
        }
        var presenterId = actor.PresenterId;
        var email = SignedInEmail(actor);
        var teams = membership.GroupIdsOf(email);
        return sources.Of(deckId).AnyAsync(source => source.OwnerId == presenterId
            || (source.Sharing != DeckSharing.Private
                && (db.DeckViewers.Any(v => v.DeckId == source.Id && v.Email == email)
                    || db.DeckGroupGrants.Any(g => g.DeckId == source.Id && g.RemovedAt == null && teams.Contains(g.GroupId)))));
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

    // CanEditAsync's rule over the sources of many decks: each deck itself, and its live parent. Two joins, as in
    // DeckSources.Of: Postgres answers one join on either by scanning every deck.
    public async Task<IReadOnlySet<string>> PresentableAsync(IReadOnlyCollection<string> deckIds, ICurrentActor actor)
    {
        if (actor.Kind != ActorKind.Person || deckIds.Count == 0)
        {
            return new HashSet<string>(StringComparer.Ordinal);
        }
        var asked = db.Decks.AsNoTracking().Where(deck => deckIds.Contains(deck.Id));
        var editable = Editable(db.Decks.AsNoTracking(), actor);
        var ids = await asked.Join(editable, deck => deck.Id, source => source.Id, (deck, _) => deck.Id)
            .Concat(asked.Join(editable, deck => deck.ParentId, source => source.Id, (deck, _) => deck.Id))
            .ToListAsync();
        return ids.ToHashSet(StringComparer.Ordinal);
    }

    // The sources that let this caller edit: their own, or one that isn't private and names them, or a team of theirs, with write.
    private IQueryable<Deck> Editable(IQueryable<Deck> among, ICurrentActor actor)
    {
        var presenterId = actor.PresenterId;
        var email = SignedInEmail(actor);
        var teams = membership.GroupIdsOf(email);
        return among.Where(source => source.OwnerId == presenterId
            || (source.Sharing != DeckSharing.Private
                && (db.DeckViewers.Any(v => v.DeckId == source.Id && v.Email == email && v.Access == DeckViewerAccess.Write)
                    || db.DeckGroupGrants.Any(g => g.DeckId == source.Id && g.RemovedAt == null && teams.Contains(g.GroupId)
                        && g.Access == DeckViewerAccess.Write))));
    }

    // Null for a caller no list can name, which matches no row.
    private static string? SignedInEmail(ICurrentActor actor)
        => actor.IsSignedIn && !string.IsNullOrWhiteSpace(actor.Email) ? ViewerEmails.Normalize(actor.Email) : null;
}

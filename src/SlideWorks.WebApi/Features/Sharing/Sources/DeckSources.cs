using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.TeamDirectory;
using SlideWorks.WebApi.Features.TeamDirectory.Data;

namespace SlideWorks.WebApi.Features.Sharing.Sources;

// Deleted parents drop out of every read here through the decks' query filter, so a parent in Trash gives nothing.
[RegisterPerRequest(For = typeof(IDeckSources))]
public class DeckSources(AppDbContext db, IGroupMembership membership) : IDeckSources
{
    // Two lookups joined, not one "this id or the parent of it": Postgres answers that OR by scanning every deck.
    public IQueryable<Deck> Of(string deckId)
        => db.Decks.AsNoTracking().Where(deck => deck.Id == deckId)
            .Concat(from deck in db.Decks.AsNoTracking()
                    where deck.Id == deckId
                    join parent in db.Decks.AsNoTracking() on deck.ParentId equals parent.Id
                    select parent);

    public Task<bool> IsOpenByLinkAsync(string deckId)
        => db.Decks.AnyAsync(deck => deck.Id == deckId
            && (deck.Sharing == DeckSharing.Link
                || db.Decks.Any(parent => parent.Id == deck.ParentId && parent.Sharing == DeckSharing.Link)));

    public Task<bool> AnyOpenToAsync(IQueryable<Deck> among, string? email)
    {
        var normalized = string.IsNullOrWhiteSpace(email) ? null : ViewerEmails.Normalize(email);
        var mine = db.Users.Where(u => u.Email == normalized).Select(u => u.Id);
        var teamIds = membership.GroupIdsOf(normalized);
        var grants = db.DeckGroupGrants.Where(g => g.RemovedAt == null && teamIds.Contains(g.GroupId));
        return among.AnyAsync(deck => deck.Sharing == DeckSharing.Link
            || (deck.Sharing == DeckSharing.Named
                && (db.DeckViewers.Any(v => v.DeckId == deck.Id && v.Email == normalized) || grants.Any(g => g.DeckId == deck.Id)))
            || db.Decks.Any(parent => parent.Id == deck.ParentId
                && (parent.Sharing == DeckSharing.Link
                    || (parent.OwnerId != deck.OwnerId && mine.Contains(parent.OwnerId))
                    || (parent.Sharing == DeckSharing.Named
                        && (db.DeckViewers.Any(v => v.DeckId == parent.Id && v.Email == normalized)
                            || grants.Any(g => g.DeckId == parent.Id))))));
    }

    public async Task<IReadOnlyDictionary<string, DeckReach>> ReachAsync(IReadOnlyCollection<string> deckIds)
    {
        var families = await FamiliesAsync(deckIds);
        var lists = await ListsAsync(families);
        return families.ToDictionary(
            family => family.Deck.Id,
            family => Join(family.Parent is null ? [family.Deck] : [family.Deck, family.Parent], family, lists) with { MadeFromParentId = family.Parent?.Id },
            StringComparer.Ordinal);
    }

    public Task<bool> IsNamedToAsync(string deckId, string email)
    {
        var normalized = ViewerEmails.Normalize(email);
        var mine = UserIds(normalized);
        return Giving(Of(deckId), normalized).AnyAsync(_ => !db.Decks.Any(d => d.Id == deckId && mine.Contains(d.OwnerId)));
    }

    public async Task<bool> IsInLibraryAsync(string deckId, Guid userId, string? email)
        => await db.Decks.AnyAsync(d => d.Id == deckId && d.OwnerId == userId)
            || (!string.IsNullOrWhiteSpace(email) && await IsNamedToAsync(deckId, email));

    public async Task<DeckReach?> ThroughParentAsync(string deckId)
    {
        var family = (await FamiliesAsync([deckId])).SingleOrDefault();
        if (family?.Parent is null)
        {
            return null;
        }
        var part = Join([family.Parent], family, await ListsAsync([family]));
        var givesNothing = part.Level == DeckSharing.Private
            || (part.Level == DeckSharing.Named && part.People.Count == 0 && part.Teams.Count == 0);
        return givesNothing ? null : part;
    }

    // One query, started from the decks whose lists hold the person and the decks they own, so it costs what is shared
    // with them and not what the table holds.
    public async Task<IReadOnlyDictionary<string, NamedGrant>> NamedToAsync(string email)
    {
        var normalized = ViewerEmails.Normalize(email);
        var mine = UserIds(normalized);
        var grants = TeamGrants(normalized);
        var candidates = db.DeckViewers.Where(v => v.Email == normalized).Select(v => v.DeckId)
            .Concat(grants.Select(g => g.DeckId))
            .Concat(db.Decks.Where(d => mine.Contains(d.OwnerId)).Select(d => d.Id));
        var sources = Giving(db.Decks.Where(d => candidates.Contains(d.Id)), normalized);
        // Each source gives itself and the decks inside it. Two joins: one join on either would read every deck.
        var pairs = sources.Select(source => new { SourceId = source.Id, source.OwnerId, DeckId = source.Id })
            .Concat(from source in sources
                    join inside in db.Decks on source.Id equals inside.ParentId
                    select new { SourceId = source.Id, source.OwnerId, DeckId = inside.Id });

        var rows = await (
                from pair in pairs
                join deck in db.Decks on pair.DeckId equals deck.Id
                where !mine.Contains(deck.OwnerId)
                join grant in grants on pair.SourceId equals grant.DeckId into matching
                from grant in matching.DefaultIfEmpty()
                select new
                {
                    DeckId = deck.Id,
                    InMyParent = mine.Contains(pair.OwnerId),
                    Person = db.DeckViewers.Where(v => v.DeckId == pair.SourceId && v.Email == normalized)
                        .Select(v => (DeckViewerAccess?)v.Access)
                        .FirstOrDefault(),
                    TeamId = grant == null ? null : grant.GroupId,
                    TeamName = db.DirectoryGroups.Where(t => t.Id == grant.GroupId).Select(t => t.Name).FirstOrDefault(),
                    TeamAccess = grant == null ? null : (DeckViewerAccess?)grant.Access,
                })
            .ToListAsync();

        var named = new Dictionary<string, NamedGrant>(StringComparer.Ordinal);
        foreach (var deck in rows.GroupBy(r => r.DeckId, StringComparer.Ordinal))
        {
            if (deck.Any(r => r.InMyParent))
            {
                named[deck.Key] = new NamedGrant(DeckViewerAccess.Write, null);
                continue;
            }
            // Every other row's source names them and isn't private: their own decks are sources only for the decks inside.
            var byEmail = deck.Max(r => r.Person);
            var byTeam = deck.Where(r => r.TeamId != null)
                .OrderByDescending(r => r.TeamAccess)
                .ThenBy(r => r.TeamName, StringComparer.OrdinalIgnoreCase)
                .ThenBy(r => r.TeamId, StringComparer.Ordinal)
                .FirstOrDefault();
            named[deck.Key] = byTeam != null && (byEmail == null || byEmail < byTeam.TeamAccess)
                ? new NamedGrant(byTeam.TeamAccess!.Value, byTeam.TeamName)
                : new NamedGrant(byEmail!.Value, null);
        }
        return named;
    }

    private IQueryable<Guid> UserIds(string email) => db.Users.Where(u => u.Email == email).Select(u => u.Id);

    private IQueryable<DeckGroupGrant> TeamGrants(string email)
    {
        var teamIds = membership.GroupIdsOf(email);
        return db.DeckGroupGrants.Where(g => g.RemovedAt == null && teamIds.Contains(g.GroupId));
    }

    // Which sources give a person a deck of someone else's: one that isn't private and names them or a team of theirs, and
    // one they own, which only ever gives the decks inside it. AnyOpenToAsync writes the same rule a second time, with the
    // link added, as one query over many decks, so a change here is a change there.
    private IQueryable<Deck> Giving(IQueryable<Deck> among, string email)
    {
        var mine = UserIds(email);
        var grants = TeamGrants(email);
        return among.Where(source => mine.Contains(source.OwnerId)
            || (source.Sharing != DeckSharing.Private
                && (db.DeckViewers.Any(v => v.DeckId == source.Id && v.Email == email) || grants.Any(g => g.DeckId == source.Id))));
    }

    // The sources' lists joined. The first source's lists are shown, as they are, when nobody but owners gets in.
    private static DeckReach Join(IReadOnlyList<Source> sources, Family family, Lists lists)
    {
        // A parent's owner who doesn't own the deck can always open it through the parent (D16), so they are one more person.
        var foreignOwner = family.Parent is { } parent && parent.OwnerId != family.Deck.OwnerId ? lists.Emails[parent.OwnerId] : null;
        var level = DeckSharing.Private;
        if (sources.Any(s => s.Sharing == DeckSharing.Link))
        {
            level = DeckSharing.Link;
        }
        else if (foreignOwner != null || sources.Any(s => s.Sharing == DeckSharing.Named))
        {
            level = DeckSharing.Named;
        }
        var listed = level == DeckSharing.Private ? [sources[0]] : sources.Where(s => s.Sharing != DeckSharing.Private).ToList();

        var people = Highest(listed.SelectMany(s => lists.People[s.Id]));
        if (family.Parent != null)
        {
            people.Remove(lists.Emails[family.Deck.OwnerId]);
            if (foreignOwner != null)
            {
                people[foreignOwner] = DeckViewerAccess.Write;
            }
        }
        return new DeckReach(level, people, Highest(listed.SelectMany(s => lists.Teams[s.Id])));
    }

    private static Dictionary<string, DeckViewerAccess> Highest(IEnumerable<Entry> entries)
        => entries.GroupBy(e => e.Name, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.Max(e => e.Access), StringComparer.Ordinal);

    private async Task<IReadOnlyList<Family>> FamiliesAsync(IReadOnlyCollection<string> deckIds)
    {
        var decks = await db.Decks.AsNoTracking()
            .Where(d => deckIds.Contains(d.Id))
            .Select(d => new { d.Id, d.OwnerId, d.Sharing, d.ParentId })
            .ToListAsync();
        var parentIds = decks.Select(d => d.ParentId).OfType<string>().Distinct().ToList();
        var parents = await db.Decks.AsNoTracking()
            .Where(d => parentIds.Contains(d.Id))
            .Select(d => new Source(d.Id, d.OwnerId, d.Sharing))
            .ToDictionaryAsync(p => p.Id, StringComparer.Ordinal);
        return decks
            .Select(d => new Family(new Source(d.Id, d.OwnerId, d.Sharing), d.ParentId is null ? null : parents.GetValueOrDefault(d.ParentId)))
            .ToList();
    }

    // Kept lists, not who gets in: teams stay listed while the directory is off, and a team it deleted is left out.
    private async Task<Lists> ListsAsync(IReadOnlyList<Family> families)
    {
        var sourceIds = families.SelectMany(f => new[] { f.Deck.Id, f.Parent?.Id }).OfType<string>().Distinct().ToList();
        var people = await db.DeckViewers.AsNoTracking().Where(v => sourceIds.Contains(v.DeckId)).ToListAsync();
        var teams = await (
                from grant in db.DeckGroupGrants.AsNoTracking()
                join team in db.DirectoryGroups on grant.GroupId equals team.Id
                where sourceIds.Contains(grant.DeckId) && grant.RemovedAt == null && team.DeletedAt == null
                select new { grant.DeckId, grant.GroupId, grant.Access })
            .ToListAsync();
        var ownerIds = families.Where(f => f.Parent != null).SelectMany(f => new[] { f.Deck.OwnerId, f.Parent!.OwnerId }).Distinct().ToList();
        var emails = await db.Users.AsNoTracking()
            .Where(u => ownerIds.Contains(u.Id))
            .ToDictionaryAsync(u => u.Id, u => ViewerEmails.Normalize(u.Email));
        return new Lists(
            people.ToLookup(v => v.DeckId, v => new Entry(v.Email, v.Access), StringComparer.Ordinal),
            teams.ToLookup(g => g.DeckId, g => new Entry(g.GroupId, g.Access), StringComparer.Ordinal),
            emails);
    }

    private sealed record Source(string Id, Guid OwnerId, DeckSharing Sharing);

    private sealed record Family(Source Deck, Source? Parent);

    private sealed record Entry(string Name, DeckViewerAccess Access);

    private sealed record Lists(ILookup<string, Entry> People, ILookup<string, Entry> Teams, IReadOnlyDictionary<Guid, string> Emails);
}

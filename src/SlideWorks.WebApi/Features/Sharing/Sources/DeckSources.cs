using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.TeamDirectory;

namespace SlideWorks.WebApi.Features.Sharing.Sources;

// Deleted parents drop out of every read here through the decks' query filter, so a parent in Trash gives nothing.
[RegisterPerRequest(For = typeof(IDeckSources))]
public class DeckSources(AppDbContext db, IGroupMembership membership) : IDeckSources
{
    public IQueryable<Deck> Of(string deckId)
        => db.Decks.AsNoTracking().Where(source => source.Id == deckId || db.Decks.Any(d => d.Id == deckId && d.ParentId == source.Id));

    public async Task<IReadOnlyDictionary<string, DeckReach>> ReachAsync(IReadOnlyCollection<string> deckIds)
    {
        var families = await FamiliesAsync(deckIds);
        var lists = await ListsAsync(families);
        return families.ToDictionary(
            family => family.Deck.Id,
            family => Join(family.Parent is null ? [family.Deck] : [family.Deck, family.Parent], family, lists),
            StringComparer.Ordinal);
    }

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

    // One query: each deck that names the person (or that they own), joined to itself and to the decks inside it.
    public async Task<IReadOnlyDictionary<string, NamedGrant>> NamedToAsync(string email)
    {
        var normalized = ViewerEmails.Normalize(email);
        var teamIds = membership.GroupIdsOf(normalized);
        var mine = db.Users.Where(u => u.Email == normalized).Select(u => u.Id);
        var grants = db.DeckGroupGrants.Where(g => g.RemovedAt == null && teamIds.Contains(g.GroupId));
        var rows = await (
                from source in db.Decks
                where mine.Contains(source.OwnerId)
                    || (source.Sharing != DeckSharing.Private
                        && (db.DeckViewers.Any(v => v.DeckId == source.Id && v.Email == normalized) || grants.Any(g => g.DeckId == source.Id)))
                from deck in db.Decks
                where (deck.Id == source.Id || deck.ParentId == source.Id) && !mine.Contains(deck.OwnerId)
                join grant in grants on source.Id equals grant.DeckId into matching
                from grant in matching.DefaultIfEmpty()
                select new
                {
                    DeckId = deck.Id,
                    InMyParent = deck.Id != source.Id && mine.Contains(source.OwnerId),
                    Shared = source.Sharing != DeckSharing.Private,
                    Person = db.DeckViewers.Where(v => v.DeckId == source.Id && v.Email == normalized)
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
            // A row is here only for a source that names them, or for their own parent, which was answered above.
            var shared = deck.Where(r => r.Shared).ToList();
            if (shared.Count == 0)
            {
                continue;
            }
            var byEmail = shared.Max(r => r.Person);
            var byTeam = shared.Where(r => r.TeamId != null)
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

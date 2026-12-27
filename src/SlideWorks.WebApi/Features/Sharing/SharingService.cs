using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Accounts.Avatars;
using SlideWorks.WebApi.Features.Activity;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Sharing.Email;
using SlideWorks.WebApi.Features.Sharing.Limits;
using SlideWorks.WebApi.Features.Sharing.Lists;
using SlideWorks.WebApi.Features.Sharing.Mcp;
using SlideWorks.WebApi.Features.Sharing.Sources;
using SlideWorks.WebApi.Features.Sharing.Views;
using SlideWorks.WebApi.Features.TeamDirectory;
using SlideWorks.WebApi.Features.TeamDirectory.Data;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Features.Sharing;

// Who can open a deck (K4 sharing.json, D6): GET and PUT /api/decks/{id}/sharing for the owner in the browser, and the
// set_sharing tool for the owner's agent, under the same rules. Anyone but the owner gets 404 "Deck not found". A change
// runs in one transaction that first stamps Deck.UpdatedAt from TimeProvider (which also takes SQLite's write lock),
// replaces the viewer list, records exactly one activity entry ("changed sharing: Private → Anyone with the link") and
// then publishes one DeckChanged. A request that changes nothing records nothing.
//
// Sharing a parent covers the live decks inside it (SW-1922 C7), whoever owns them: they are listed in the transaction,
// under the parent's lock, which every move in or out also takes, and each gets its own DeckChanged after the commit.
// Only the deck that was shared gets an activity entry and emails.
//
// The viewer list is kept whatever the level, so switching from named people to the link and back keeps the names; it
// grants access only while the level is Named (DeckAccess). Teams are listed beside the people, under IShareList's rules; a
// team is never emailed and never counts towards the sharing limits.
[RegisterPerRequest]
public class SharingService(
    AppDbContext db,
    ICurrentActor actor,
    IDeckAccess access,
    IDeckSources sources,
    IActivityLog activity,
    IDeckEvents events,
    IPublicUrls urls,
    TimeProvider clock,
    IDisplayDates dates,
    IAvatars avatars,
    IShareGuard guard,
    IShareRecipients recipients,
    IShareNotifier notifier,
    IShareList shareList,
    IDirectoryStatus directoryStatus,
    DirectorySettings directory)
{
    public const string TOOL = "set_sharing";

    public const string LEVEL_INVALID = "level: must be \"private\", \"link\" or \"named\"";

    public const string VIEWERS_INVALID = "viewers: must be a list of email addresses";

    public const string PEOPLE_INVALID = "people: must be a list of { email, access } with access \"read\" or \"write\"";

    public const string PERSON_REQUIRED = "person: required with access";

    public const string ACCESS_INVALID = "access: must be \"read\", \"write\" or \"remove\"";

    public const string TEAM_ENTRY_INVALID = "teams: each entry needs team and access";

    public const string TEAM_ACCESS_INVALID = "teams: access must be \"read\", \"write\" or \"remove\"";

    // A team that set_sharing names by something that matches none, or several, is answered with at most this many.
    private const int CANDIDATES_SHOWN = 5;

    private static readonly string[] ACCESS_NAMES = ["read", "write", "remove"];

    // The summary names at most this many added or removed emails and teams, each cut to NAME_SHOWN characters, and counts the
    // rest, so it stays under about 230 characters however long the list (the library repeats it as lastChange.summary).
    private const int CHANGES_SHOWN = 3;

    private const int NAME_SHOWN = 40;

    // The wire names (camelCase, as every enum goes on the wire), matched case-sensitively.
    private static readonly IReadOnlyDictionary<string, DeckSharing> LEVELS = new Dictionary<string, DeckSharing>(StringComparer.Ordinal)
    {
        ["private"] = DeckSharing.Private,
        ["link"] = DeckSharing.Link,
        ["named"] = DeckSharing.Named,
    };

    public async Task<SharingView> GetAsync(string deckId)
    {
        await RequireOwnerAsync(deckId);
        return await ViewAsync(deckId);
    }

    // The dialog's PUT: the body carries the level and the whole list, as people with access or as plain viewers (read), and
    // the whole list of teams; leaving teams out keeps them.
    public Task<SharingView> UpdateAsync(string deckId, SharingUpdate update)
    {
        return SetAsync(deckId, new SharingChange(update.Level, null, update.Viewers?.Select(v => (string?)v).ToList(), update.People, null, update.Teams, null, ListRequired: true), tool: null);
    }

    // set_sharing: the level by its wire name; leaving it out keeps the level, and leaving viewers out (or null) keeps the
    // list as it is. McpArgumentCheck has already refused a viewers that isn't a list of strings. A list longer than
    // ViewerEmails.MAX_ENTRIES is refused before any entry is read, and a null entry goes on to ViewerEmails, which names
    // it as not an email, the same as in the dialog's PUT.
    public Task<SharingView> SetFromAgentAsync(string deckId, string? level, IReadOnlyList<string?>? viewers, IReadOnlyList<SharingTeamRequest?>? teams)
        => SetAsync(deckId, new SharingChange(null, level, viewers, null, null, null, teams, ListRequired: false), TOOL);

    // set_sharing with person: one full email and "read", "write" or "remove" (D20). The rest of the list and, when level is
    // left out, the level stay as they are. It runs the same path as the PUT, so the guard, the share log and the notifier see it.
    public Task<SharingView> SetPersonFromAgentAsync(
        string deckId, string? level, string? person, string? access, IReadOnlyList<SharingTeamRequest?>? teams)
    {
        if (person == null)
        {
            throw new BadRequestException(PERSON_REQUIRED);
        }
        if (access == null || !ACCESS_NAMES.Contains(access))
        {
            throw new BadRequestException(ACCESS_INVALID);
        }
        return SetAsync(deckId, new SharingChange(null, level, null, null, new PersonChange(person, access), null, teams, ListRequired: false), TOOL);
    }

    // The whole change in C8's order, inside one write transaction (EF begins SQLite's BEGIN IMMEDIATE, so the lock is held
    // before anything is read): owner check, check the lists, guard with the added emails (throws before any write), write
    // viewers, teams and access, record the new recipients, activity entry, list the decks inside, commit; then the notifier and
    // one DeckChanged for the deck and each deck inside.
    private async Task<SharingView> SetAsync(string deckId, SharingChange change, string? tool)
    {
        IReadOnlyList<string> added = [];
        List<string> changed = [];
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            await db.LockAsync($"deck:{deckId}");
            await RequireOwnerAsync(deckId);
            if (change.ListRequired && change.People == null && change.Emails == null)
            {
                throw new BadRequestException(VIEWERS_INVALID);
            }
            var level = ParseLevel(change);
            var replacesPeople = change.People != null || change.Emails != null || change.Person != null;
            var replacesTeams = change.Teams != null || change.TeamRequests != null;
            await db.Decks.Where(d => d.Id == deckId).ExecuteUpdateAsync(set => set.SetProperty(d => d.UpdatedAt, clock.GetUtcNow()));
            var from = await db.Decks.Where(d => d.Id == deckId).Select(d => d.Sharing).SingleAsync();
            var rows = await db.DeckViewers.Where(v => v.DeckId == deckId).ToListAsync();
            var grants = await db.DeckGroupGrants.Where(g => g.DeckId == deckId).ToListAsync();
            var people = rows.Select(v => new SharePerson(v.Email, v.Access)).ToList();
            var teams = LiveTeams(grants);
            IReadOnlyList<SharePerson> nextPeople = people;
            IReadOnlyList<ShareTeam> nextTeams = teams;
            if (replacesPeople || replacesTeams)
            {
                IReadOnlyList<SharePerson> wanted = people;
                if (replacesPeople)
                {
                    wanted = change.Person == null ? Normalize(change) : ApplyPerson(rows, change.Person);
                }
                var wantedTeams = change.TeamRequests == null ? change.Teams : await ApplyTeamsAsync(teams, change.TeamRequests);
                var check = await shareList.CheckAsync(
                    wanted.Select(w => new SharingPersonUpdate(w.Email, w.Access)).ToList(), wantedTeams, actor.Email, people, teams);
                nextPeople = check.People;
                nextTeams = check.Teams;
                added = check.AddedEmails;
            }
            var to = level ?? from;
            var summary = Summary(from, to, PeopleChanges(people, nextPeople).Concat(await TeamChangesAsync(teams, nextTeams)).ToList());
            if (summary != null)
            {
                if (added.Count > 0)
                {
                    await guard.AdmitAsync(actor.PresenterId!.Value, added);
                }
                await db.Decks.Where(d => d.Id == deckId).ExecuteUpdateAsync(set => set.SetProperty(d => d.Sharing, to));
                WritePeople(deckId, rows, nextPeople);
                WriteTeams(deckId, grants, nextTeams);
                await db.SaveChangesAsync();
                await recipients.RecordAsync(actor.PresenterId!.Value, deckId, added);
                await activity.RecordAsync(deckId, ActivityEntry.By(actor, tool, summary));
                changed = [deckId, .. await db.Decks.Where(d => d.ParentId == deckId).Select(d => d.Id).ToListAsync()];
                await transaction.CommitAsync();
            }
        }

        // added is empty when nothing changed.
        if (added.Count > 0)
        {
            await notifier.QueueAsync(new ShareNotice(ShareKind.Deck, deckId, actor.PresenterId!.Value, added));
        }
        foreach (var id in changed)
        {
            await events.PublishAsync(new DeckChanged(id));
        }
        return await ViewAsync(deckId);
    }

    private void WritePeople(string deckId, IReadOnlyList<DeckViewer> rows, IReadOnlyList<SharePerson> next)
    {
        var wanted = next.ToDictionary(p => p.Email, p => p.Access, StringComparer.Ordinal);
        db.DeckViewers.RemoveRange(rows.Where(row => !wanted.ContainsKey(row.Email)));
        foreach (var row in rows)
        {
            row.Access = wanted.GetValueOrDefault(row.Email, row.Access);
        }
        var had = rows.Select(r => r.Email).ToHashSet(StringComparer.Ordinal);
        db.DeckViewers.AddRange(next.Where(p => !had.Contains(p.Email)).Select(p => new DeckViewer { DeckId = deckId, Email = p.Email, Access = p.Access }));
    }

    // A team taken off keeps its row with RemovedAt set; one that comes back starts again with what it is given now.
    private void WriteTeams(string deckId, IReadOnlyList<DeckGroupGrant> grants, IReadOnlyList<ShareTeam> next)
    {
        var now = clock.GetUtcNow();
        var wanted = next.ToDictionary(t => t.Id, StringComparer.Ordinal);
        foreach (var grant in grants)
        {
            if (!wanted.TryGetValue(grant.GroupId, out var team))
            {
                grant.RemovedAt ??= now;
                continue;
            }
            if (grant.RemovedAt != null)
            {
                grant.RemovedAt = null;
                grant.AddedAt = now;
            }
            grant.Access = team.Access;
            grant.MembersWhenShared = team.MembersWhenShared;
        }
        var had = grants.Select(g => g.GroupId).ToHashSet(StringComparer.Ordinal);
        db.DeckGroupGrants.AddRange(next.Where(t => !had.Contains(t.Id)).Select(t => new DeckGroupGrant
        {
            DeckId = deckId,
            GroupId = t.Id,
            Access = t.Access,
            MembersWhenShared = t.MembersWhenShared,
            AddedAt = now,
        }));
    }

    private static List<ShareTeam> LiveTeams(IEnumerable<DeckGroupGrant> grants)
        => grants.Where(g => g.RemovedAt == null).Select(g => new ShareTeam(g.GroupId, g.Access, g.MembersWhenShared)).ToList();

    // set_sharing's teams, applied in order to the listed ones as person is to the people. A team is named by its id or its
    // name, among the live teams and the listed ones (so one the directory deleted can still be taken off).
    private async Task<IReadOnlyList<SharingTeamUpdate>> ApplyTeamsAsync(IReadOnlyList<ShareTeam> listed, IReadOnlyList<SharingTeamRequest?> requests)
    {
        if (requests.Count > ViewerEmails.MAX_ENTRIES)
        {
            throw new BadRequestException(ShareList.TOO_MANY);
        }
        var listedIds = listed.Select(t => t.Id).ToList();
        var on = directory.On;
        var known = await db.DirectoryGroups.AsNoTracking()
            .Where(g => listedIds.Contains(g.Id) || (on && g.DeletedAt == null))
            .Select(g => new KnownTeam(g.Id, g.Name))
            .ToListAsync();
        known = known.OrderBy(t => t.Name, StringComparer.OrdinalIgnoreCase).ThenBy(t => t.Id, StringComparer.Ordinal).ToList();
        var list = listed.Select(t => new SharingTeamUpdate(t.Id, t.Access)).ToList();
        foreach (var request in requests)
        {
            if (request == null)
            {
                throw new BadRequestException(TEAM_ENTRY_INVALID);
            }
            if (!ACCESS_NAMES.Contains(request.Access))
            {
                throw new BadRequestException(TEAM_ACCESS_INVALID);
            }
            var id = Resolve(request.Team, known).Id;
            list.RemoveAll(t => t.Id == id);
            if (request.Access != "remove")
            {
                list.Add(new SharingTeamUpdate(id, request.Access == "write" ? DeckViewerAccess.Write : DeckViewerAccess.Read));
            }
        }
        return list;
    }

    private KnownTeam Resolve(string team, IReadOnlyList<KnownTeam> known)
    {
        var text = team.Trim();
        var byId = known.FirstOrDefault(t => t.Id == text);
        if (byId != null)
        {
            return byId;
        }
        var named = known.Where(t => string.Equals(t.Name, text, StringComparison.OrdinalIgnoreCase)).ToList();
        if (named.Count == 1)
        {
            return named[0];
        }
        if (named.Count > 1)
        {
            throw new BadRequestException($"teams: more than one team is called \"{Shorten(text)}\"; give an id: {Candidates(named)}");
        }
        if (!directory.On)
        {
            throw new BadRequestException(ShareList.NO_DIRECTORY);
        }
        // Those whose name holds what was asked for come first.
        var near = known.OrderByDescending(t => text.Length > 0 && t.Name.Contains(text, StringComparison.OrdinalIgnoreCase)).ToList();
        var offered = near.Count == 0 ? "" : $"; try {Candidates(near)}";
        throw new BadRequestException($"teams: no team is called \"{Shorten(text)}\"{offered}");
    }

    // "Design (grp_…), Platform (grp_…)", the matches first and then by name.
    private static string Candidates(IEnumerable<KnownTeam> teams)
        => string.Join(", ", teams.Take(CANDIDATES_SHOWN).Select(t => $"{Shorten(t.Name)} ({t.Id})"));

    private static DeckSharing? ParseLevel(SharingChange change)
    {
        if (change.LevelName == null)
        {
            return change.Level;
        }
        return LEVELS.TryGetValue(change.LevelName, out var known) ? known : throw new BadRequestException(LEVEL_INVALID);
    }

    // The new list as stored (each email normalised and checked, duplicates and the owner's own email dropped, the first
    // access given for an email kept); empty when the change leaves the list as it is.
    private IReadOnlyList<SharePerson> Normalize(SharingChange change)
    {
        if (change.People != null)
        {
            var emails = ViewerEmails.NormalizeAll(change.People.Select(p => (string?)p.Email).ToList(), actor.Email, "people");
            var accessGiven = new Dictionary<string, DeckViewerAccess>(StringComparer.Ordinal);
            foreach (var person in change.People)
            {
                accessGiven.TryAdd(ViewerEmails.Normalize(person.Email), person.Access);
            }
            return emails.Select(email => new SharePerson(email, accessGiven[email])).ToList();
        }
        return change.Emails == null ? [] : ViewerEmails.NormalizeAll(change.Emails, actor.Email).Select(email => new SharePerson(email, DeckViewerAccess.Read)).ToList();
    }

    // The stored list with one person added, changed or taken off. The email is checked as in the PUT (full address, the owner's
    // own dropped), and the list may not pass the same cap.
    private IReadOnlyList<SharePerson> ApplyPerson(IReadOnlyList<DeckViewer> rows, PersonChange person)
    {
        var list = rows.Select(r => new SharePerson(r.Email, r.Access)).ToList();
        var email = ViewerEmails.NormalizeAll([person.Email], actor.Email, "person").SingleOrDefault();
        if (email == null)
        {
            return list;
        }
        list.RemoveAll(entry => entry.Email == email);
        if (person.Access != "remove")
        {
            if (list.Count >= ViewerEmails.MAX_VIEWERS)
            {
                throw new BadRequestException(ViewerEmails.PERSON_TOO_MANY);
            }
            list.Add(new SharePerson(email, person.Access == "write" ? DeckViewerAccess.Write : DeckViewerAccess.Read));
        }
        return list;
    }

    private sealed record PersonChange(string Email, string Access);

    private sealed record SharingChange(
        DeckSharing? Level,
        string? LevelName,
        IReadOnlyList<string?>? Emails,
        IReadOnlyList<SharingPersonUpdate>? People,
        PersonChange? Person,
        IReadOnlyList<SharingTeamUpdate>? Teams,
        IReadOnlyList<SharingTeamRequest?>? TeamRequests,
        bool ListRequired);

    private sealed record KnownTeam(string Id, string Name);

    // One person or team as the change log compares them: Key finds it again, Name is what the log says.
    private sealed record Listed(string Key, string Name, DeckViewerAccess Access);

    // What the change log says, or null when nothing changed. Added people and teams read "+name" (with " write" for write
    // access), a changed level of access "name read → write", removed ones "-name". A team goes by its name at the time.
    private static string? Summary(DeckSharing from, DeckSharing to, IReadOnlyList<string> changes)
    {
        var listed = ListChanges(changes);
        if (from != to)
        {
            return $"{SharingActivity.PREFIX}{Label(from)} → {Label(to)}{listed}";
        }
        return listed.Length == 0 ? null : $"{SharingActivity.PREFIX}{Label(to)}{listed}";
    }

    private static IEnumerable<string> PeopleChanges(IReadOnlyList<SharePerson> before, IReadOnlyList<SharePerson> after)
        => Changes(before.Select(p => new Listed(p.Email, p.Email, p.Access)).ToList(), after.Select(p => new Listed(p.Email, p.Email, p.Access)).ToList());

    private async Task<IEnumerable<string>> TeamChangesAsync(IReadOnlyList<ShareTeam> before, IReadOnlyList<ShareTeam> after)
    {
        var ids = before.Concat(after).Select(t => t.Id).Distinct().ToList();
        var names = await db.DirectoryGroups.AsNoTracking().Where(g => ids.Contains(g.Id)).ToDictionaryAsync(g => g.Id, g => g.Name);
        return Changes(
            before.Select(t => new Listed(t.Id, names[t.Id], t.Access)).ToList(),
            after.Select(t => new Listed(t.Id, names[t.Id], t.Access)).ToList());
    }

    private static IEnumerable<string> Changes(IReadOnlyList<Listed> before, IReadOnlyList<Listed> after)
    {
        var was = before.ToDictionary(v => v.Key, v => v.Access, StringComparer.Ordinal);
        var added = after.Where(a => !was.ContainsKey(a.Key)).Select(a => Shorten("+" + a.Name) + (a.Access == DeckViewerAccess.Write ? " write" : ""));
        var moved = after.Where(a => was.TryGetValue(a.Key, out var old) && old != a.Access).Select(a => $"{Shorten(a.Name)} {AccessName(was[a.Key])} → {AccessName(a.Access)}");
        var removed = before.Where(v => after.All(a => a.Key != v.Key)).Select(v => Shorten("-" + v.Name));
        return added.Concat(moved).Concat(removed);
    }

    private static string AccessName(DeckViewerAccess access) => access.ToString().ToLowerInvariant();

    // " (+alex@team.example, -Design and 12 more)", or "" when neither list changed.
    private static string ListChanges(IReadOnlyList<string> changes)
    {
        if (changes.Count == 0)
        {
            return "";
        }
        var shown = string.Join(", ", changes.Take(CHANGES_SHOWN));
        var more = changes.Count > CHANGES_SHOWN ? $" and {changes.Count - CHANGES_SHOWN} more" : "";
        return $" ({shown}{more})";
    }

    // Never cuts a character in two: a team's name may hold one of two chars, such as an emoji.
    private static string Shorten(string name)
    {
        if (name.Length <= NAME_SHOWN)
        {
            return name;
        }
        var cut = char.IsHighSurrogate(name[NAME_SHOWN - 2]) ? NAME_SHOWN - 2 : NAME_SHOWN - 1;
        return name[..cut] + "…";
    }

    // The dialog's words for each level.
    private static string Label(DeckSharing level) => level switch
    {
        DeckSharing.Private => "Private",
        DeckSharing.Link => "Anyone with the link",
        DeckSharing.Named => "Named people",
        _ => throw new ArgumentOutOfRangeException(nameof(level), level, null),
    };

    private async Task<SharingView> ViewAsync(string deckId)
    {
        var deck = await db.RequireDeckAsync(deckId, tracking: false);
        var rows = await db.DeckViewers.AsNoTracking().Where(v => v.DeckId == deckId).ToListAsync();
        var grants = await db.DeckGroupGrants.AsNoTracking().Where(g => g.DeckId == deckId).ToListAsync();
        var list = await shareList.RowsAsync(rows.Select(v => new SharePerson(v.Email, v.Access)).ToList(), LiveTeams(grants));
        var owner = await db.Users.AsNoTracking().SingleAsync(u => u.Id == deck.OwnerId);
        var last = await db.ActivityEntries.AsNoTracking()
            .Where(e => e.DeckId == deckId && e.Summary.StartsWith(SharingActivity.PREFIX))
            .OrderByDescending(e => e.At)
            .ThenByDescending(e => e.Id)
            .FirstOrDefaultAsync();
        var lastChange = last == null ? null : SharingLastChange.From(last, dates.Ago(last.At));
        var viewers = list.People.Select(p => p.Email).ToList();
        var ownerView = new SharingOwnerView(owner.Email, owner.Name, avatars.For(owner));
        return new SharingView(
            deck.Sharing,
            viewers,
            urls.Deck(deck.Id, deck.Slug),
            lastChange,
            ownerView,
            list.People,
            list.Teams,
            await directoryStatus.ViewAsync(),
            await db.Decks.CountAsync(d => d.ParentId == deckId),
            await InsideAsync(deck, owner.Email));
    }

    // What the deck's parent opens it to, or null when it gives nobody anything. The parent is named only while the owner
    // has it: it is theirs, or shared with them by name (D17).
    private async Task<SharingInsideView?> InsideAsync(Deck deck, string ownerEmail)
    {
        var parent = await db.Decks.AsNoTracking()
            .Where(d => d.Id == deck.ParentId)
            .Select(d => new { d.Id, d.OwnerId, d.Title })
            .SingleOrDefaultAsync();
        if (parent is null || await sources.ThroughParentAsync(deck.Id) is not { } through)
        {
            return null;
        }
        var told = parent.OwnerId == deck.OwnerId || await sources.IsNamedToAsync(parent.Id, ownerEmail);
        return new SharingInsideView(told ? parent.Title : null, through.ToSummary());
    }

    private async Task RequireOwnerAsync(string deckId)
    {
        if (!await access.IsOwnerAsync(deckId, actor))
        {
            throw new NotFoundException(DeckReader.NOT_FOUND);
        }
    }
}

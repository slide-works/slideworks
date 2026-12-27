using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Accounts.Avatars;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Sharing.Email;
using SlideWorks.WebApi.Features.Sharing.Views;
using SlideWorks.WebApi.Features.TeamDirectory;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Sharing.Lists;

[RegisterPerRequest(For = typeof(IShareList))]
public sealed class ShareList(AppDbContext db, IGroupMembership membership, DirectorySettings directory, IAvatars avatars) : IShareList
{
    public const string TOO_MANY = "people: up to 50 people and teams can be on the list";

    public const string NO_DIRECTORY = "teams: no team directory is set up";

    public async Task<ShareListCheck> CheckAsync(
        IReadOnlyList<SharingPersonUpdate> people,
        IReadOnlyList<SharingTeamUpdate>? teams,
        string? ownerEmail,
        IReadOnlyList<SharePerson> currentPeople,
        IReadOnlyList<ShareTeam> currentTeams)
    {
        var wantedPeople = People(people, ownerEmail);
        var wantedTeams = teams == null
            ? currentTeams.Select(t => new SharingTeamUpdate(t.Id, t.Access)).ToList()
            : Teams(teams);
        if (wantedPeople.Count + wantedTeams.Count > ViewerEmails.MAX_VIEWERS)
        {
            throw new BadRequestException(TOO_MANY);
        }
        var listed = currentTeams.ToDictionary(t => t.Id, StringComparer.Ordinal);
        var newCounts = await NewTeamCountsAsync(wantedTeams.Where(t => !listed.ContainsKey(t.Id)).Select(t => t.Id).ToList());
        var nextTeams = wantedTeams
            .Select(t => new ShareTeam(t.Id, t.Access, listed.TryGetValue(t.Id, out var kept) ? kept.MembersWhenShared : newCounts[t.Id]))
            .ToList();
        var added = wantedPeople.Select(p => p.Email).Except(currentPeople.Select(p => p.Email), StringComparer.Ordinal).ToList();
        return new ShareListCheck(wantedPeople, nextTeams, added);
    }

    public async Task<ShareListRows> RowsAsync(IReadOnlyList<SharePerson> people, IReadOnlyList<ShareTeam> teams)
        => new(await PersonViewsAsync(people), await TeamViewsAsync(teams));

    public async Task<IReadOnlyDictionary<string, string>> ThroughAsync(ShareKind kind, IReadOnlyList<string> itemIds, string? email)
    {
        if (string.IsNullOrWhiteSpace(email) || itemIds.Count == 0)
        {
            return new Dictionary<string, string>(StringComparer.Ordinal);
        }
        var teamGrants = await TeamGrants(kind, itemIds, membership.GroupIdsOf(email)).ToListAsync();
        var groupIds = teamGrants.Select(g => g.GroupId).Distinct().ToList();
        var names = await db.DirectoryGroups.AsNoTracking().Where(g => groupIds.Contains(g.Id)).ToDictionaryAsync(g => g.Id, g => g.Name);
        var byEmail = (await EmailGrants(kind, itemIds, ViewerEmails.Normalize(email)).ToListAsync())
            .ToDictionary(g => g.ItemId, g => g.Access, StringComparer.Ordinal);
        var through = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var item in teamGrants.GroupBy(g => g.ItemId, StringComparer.Ordinal))
        {
            var best = item
                .OrderByDescending(g => g.Access)
                .ThenBy(g => names[g.GroupId], StringComparer.OrdinalIgnoreCase)
                .ThenBy(g => g.GroupId, StringComparer.Ordinal)
                .First();
            if (!byEmail.TryGetValue(item.Key, out var own) || own < best.Access)
            {
                through[item.Key] = names[best.GroupId];
            }
        }
        return through;
    }

    // The people as stored, under ViewerEmails' rule and words.
    private static List<SharePerson> People(IReadOnlyList<SharingPersonUpdate> people, string? ownerEmail)
    {
        if (people == null || people.Any(p => p == null))
        {
            throw new BadRequestException(SharingService.PEOPLE_INVALID);
        }
        var emails = ViewerEmails.NormalizeAll(people.Select(p => (string?)p.Email).ToList(), ownerEmail, "people");
        var given = new Dictionary<string, DeckViewerAccess>(StringComparer.Ordinal);
        foreach (var person in people)
        {
            given.TryAdd(ViewerEmails.Normalize(person.Email), person.Access);
        }
        return emails.Select(email => new SharePerson(email, given[email])).ToList();
    }

    // Each team once. A list too long to be worth reading is refused before any of it is, as ViewerEmails does.
    private static List<SharingTeamUpdate> Teams(IReadOnlyList<SharingTeamUpdate> teams)
    {
        if (teams.Count > ViewerEmails.MAX_ENTRIES)
        {
            throw new BadRequestException(TOO_MANY);
        }
        // An entry without an id names no team, so it is refused as one that isn't there.
        return teams.Select(t => new SharingTeamUpdate(t?.Id ?? "", t?.Access ?? DeckViewerAccess.Read))
            .DistinctBy(t => t.Id, StringComparer.Ordinal)
            .ToList();
    }

    // How many are on each team being added now. Every one must be a live team of a directory that is set up.
    private async Task<IReadOnlyDictionary<string, int>> NewTeamCountsAsync(IReadOnlyList<string> ids)
    {
        if (ids.Count == 0)
        {
            return new Dictionary<string, int>(StringComparer.Ordinal);
        }
        if (!directory.On)
        {
            throw new BadRequestException(NO_DIRECTORY);
        }
        var live = await db.DirectoryGroups.AsNoTracking().Where(g => ids.Contains(g.Id) && g.DeletedAt == null).Select(g => g.Id).ToListAsync();
        if (live.Count != ids.Count)
        {
            throw new BadRequestException($"teams: that team is no longer in {directory.Name}");
        }
        var counts = await MemberCountsAsync(ids);
        return ids.ToDictionary(id => id, id => counts.GetValueOrDefault(id), StringComparer.Ordinal);
    }

    private async Task<Dictionary<string, int>> MemberCountsAsync(IReadOnlyList<string> ids)
        => await membership.Members
            .Where(m => ids.Contains(m.GroupId))
            .GroupBy(m => m.GroupId)
            .Select(g => new { Id = g.Key, Count = g.Count() })
            .ToDictionaryAsync(g => g.Id, g => g.Count);

    private async Task<IReadOnlyList<SharingPersonView>> PersonViewsAsync(IReadOnlyList<SharePerson> people)
    {
        var emails = people.Select(p => p.Email).ToList();
        var accounts = (await db.Users.AsNoTracking().Where(u => emails.Contains(u.Email)).ToListAsync())
            .GroupBy(u => ViewerEmails.Normalize(u.Email))
            .ToDictionary(g => g.Key, g => g.First(), StringComparer.Ordinal);
        return people.OrderBy(p => p.Email, StringComparer.Ordinal)
            .Select(p => accounts.TryGetValue(p.Email, out var account)
                ? new SharingPersonView(p.Email, account.Name, avatars.For(account), AccessName(p.Access))
                : new SharingPersonView(p.Email, null, null, AccessName(p.Access)))
            .ToList();
    }

    private async Task<IReadOnlyList<SharingTeamView>> TeamViewsAsync(IReadOnlyList<ShareTeam> teams)
    {
        var ids = teams.Select(t => t.Id).ToList();
        var groups = await db.DirectoryGroups.AsNoTracking().Where(g => ids.Contains(g.Id)).ToDictionaryAsync(g => g.Id);
        var counts = await MemberCountsAsync(ids);
        return teams
            .Select(t => new SharingTeamView(
                t.Id, groups[t.Id].Name, AccessName(t.Access), counts.GetValueOrDefault(t.Id), t.MembersWhenShared, groups[t.Id].DeletedAt != null))
            .OrderBy(t => t.Name, StringComparer.OrdinalIgnoreCase)
            .ThenBy(t => t.Id, StringComparer.Ordinal)
            .ToList();
    }

    // The live team grants on these items to any of these groups. A private deck's lists are kept but give nobody
    // anything, so its grants don't count.
    private IQueryable<TeamGrant> TeamGrants(ShareKind kind, IReadOnlyList<string> itemIds, IQueryable<string> groupIds) => kind switch
    {
        ShareKind.Deck => db.DeckGroupGrants
            .Where(g => itemIds.Contains(g.DeckId) && g.RemovedAt == null && groupIds.Contains(g.GroupId)
                && db.Decks.Any(d => d.Id == g.DeckId && d.Sharing != DeckSharing.Private))
            .Select(g => new TeamGrant { ItemId = g.DeckId, GroupId = g.GroupId, Access = g.Access }),
        ShareKind.Playbook => db.PlaybookGroupGrants
            .Where(g => itemIds.Contains(g.PlaybookId) && g.RemovedAt == null && groupIds.Contains(g.GroupId))
            .Select(g => new TeamGrant { ItemId = g.PlaybookId, GroupId = g.GroupId, Access = g.Access }),
        ShareKind.Page => db.PageGroupGrants
            .Where(g => itemIds.Contains(g.PageId) && g.RemovedAt == null && groupIds.Contains(g.GroupId))
            .Select(g => new TeamGrant { ItemId = g.PageId, GroupId = g.GroupId, Access = g.Access }),
        _ => throw new ArgumentOutOfRangeException(nameof(kind), kind, null),
    };

    // The live grants on these items to this email itself.
    private IQueryable<EmailGrant> EmailGrants(ShareKind kind, IReadOnlyList<string> itemIds, string email) => kind switch
    {
        ShareKind.Deck => db.DeckViewers
            .Where(g => itemIds.Contains(g.DeckId) && g.Email == email)
            .Select(g => new EmailGrant { ItemId = g.DeckId, Access = g.Access }),
        ShareKind.Playbook => db.PlaybookPersonGrants
            .Where(g => itemIds.Contains(g.PlaybookId) && g.RemovedAt == null && g.Email == email)
            .Select(g => new EmailGrant { ItemId = g.PlaybookId, Access = g.Access }),
        ShareKind.Page => db.PagePersonGrants
            .Where(g => itemIds.Contains(g.PageId) && g.RemovedAt == null && g.Email == email)
            .Select(g => new EmailGrant { ItemId = g.PageId, Access = g.Access }),
        _ => throw new ArgumentOutOfRangeException(nameof(kind), kind, null),
    };

    private static string AccessName(DeckViewerAccess access) => access.ToString().ToLowerInvariant();

    // Built with object initialisers, so EF can compose over their properties.
    private sealed record TeamGrant
    {
        public required string ItemId { get; init; }

        public required string GroupId { get; init; }

        public required DeckViewerAccess Access { get; init; }
    }

    private sealed record EmailGrant
    {
        public required string ItemId { get; init; }

        public required DeckViewerAccess Access { get; init; }
    }
}

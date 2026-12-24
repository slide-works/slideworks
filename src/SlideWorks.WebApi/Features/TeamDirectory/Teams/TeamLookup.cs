using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.TeamDirectory.Views;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.TeamDirectory.Teams;

// The reads behind the Share dialog's team field (C7). Members come from IGroupMembership, so a team has nobody on it
// while the directory is off.
[RegisterPerRequest]
public class TeamLookup(AppDbContext db, IGroupMembership membership, IDirectoryStatus status, DirectorySettings settings)
{
    public const int SEARCH_MAX = 20;

    public const int PEOPLE_MAX = 500;

    public const int OVERLAP_MAX = 50;

    public async Task<TeamSearchView> SearchAsync(string? query)
    {
        var directory = await status.ViewAsync();
        var needle = query?.Trim() ?? "";
        if (directory is null || needle.Length == 0)
        {
            return new TeamSearchView(directory, []);
        }
        // Names are matched here and not with LIKE or lower(): SQLite folds the case of ASCII letters only, and a team
        // may be named with any.
        var live = await db.DirectoryGroups.AsNoTracking()
            .Where(g => g.DeletedAt == null)
            .Select(g => new { g.Id, g.Name })
            .ToListAsync();
        var found = live
            .Where(g => g.Name.Contains(needle, StringComparison.OrdinalIgnoreCase))
            .OrderByDescending(g => g.Name.StartsWith(needle, StringComparison.OrdinalIgnoreCase))
            .ThenBy(g => g.Name, StringComparer.OrdinalIgnoreCase)
            .ThenBy(g => g.Id, StringComparer.Ordinal)
            .Take(SEARCH_MAX)
            .ToList();
        var ids = found.Select(g => g.Id).ToList();
        var counts = await membership.Members
            .Where(m => ids.Contains(m.GroupId))
            .GroupBy(m => m.GroupId)
            .Select(g => new { Id = g.Key, Count = g.Count() })
            .ToDictionaryAsync(g => g.Id, g => g.Count);
        return new TeamSearchView(directory, [.. found.Select(g => new TeamRowView(g.Id, g.Name, counts.GetValueOrDefault(g.Id)))]);
    }

    public async Task<TeamPeopleView> PeopleAsync(string id)
    {
        var name = await db.DirectoryGroups.AsNoTracking()
            .Where(g => g.Id == id && g.DeletedAt == null)
            .Select(g => g.Name)
            .SingleOrDefaultAsync()
            ?? throw new NotFoundException($"That team is no longer in {settings.Name}.");
        var rows = await (
                from member in membership.Members
                where member.GroupId == id
                join user in db.Users on member.Email equals user.Email into accounts
                from account in accounts.DefaultIfEmpty()
                select new { member.Email, Name = account == null ? null : account.Name })
            .ToListAsync();
        // By name, then email; people without an account have no name and come after those with one.
        var people = rows
            .DistinctBy(r => r.Email, StringComparer.Ordinal)
            .Select(r => new TeamPersonView(r.Email, string.IsNullOrWhiteSpace(r.Name) ? null : r.Name))
            .OrderBy(p => p.Name is null)
            .ThenBy(p => p.Name, StringComparer.OrdinalIgnoreCase)
            .ThenBy(p => p.Email, StringComparer.Ordinal)
            .ToList();
        return new TeamPeopleView(id, name, people.Count, [.. people.Take(PEOPLE_MAX)]);
    }

    // Which of these emails are on which of these teams. A team that is gone, or an id that names none, has nobody on it.
    public async Task<TeamOverlapView> OverlapAsync(TeamOverlapRequest request)
    {
        if (request.Teams.Count > OVERLAP_MAX)
        {
            throw new BadRequestException($"teams: at most {OVERLAP_MAX}");
        }
        if (request.Emails.Count > OVERLAP_MAX)
        {
            throw new BadRequestException($"emails: at most {OVERLAP_MAX}");
        }
        var teams = request.Teams.OfType<string>().Distinct(StringComparer.Ordinal).ToList();
        var emails = request.Emails.OfType<string>().Select(ViewerEmails.Normalize).Distinct(StringComparer.Ordinal).ToList();
        var found = await membership.Members
            .Where(m => teams.Contains(m.GroupId) && emails.Contains(m.Email))
            .ToListAsync();
        return new TeamOverlapView([.. found
            .OrderBy(m => teams.IndexOf(m.GroupId))
            .ThenBy(m => m.Email, StringComparer.Ordinal)
            .Select(m => new TeamOverlapPair(m.GroupId, m.Email))]);
    }
}

using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.TeamDirectory.Data;
using SlideWorks.WebApi.Features.TeamDirectory.Listener;
using SlideWorks.WebApi.Infrastructure.Database;

namespace SlideWorks.WebApi.Features.TeamDirectory.Groups;

// The groups behind /Groups. Writes take one lock and happen in one transaction, so each sees what the one before it
// left, and a refusal writes nothing. Nothing is deleted: a group gets DeletedAt and a member RemovedAt.
[RegisterPerRequest(Concrete = true)]
public sealed class GroupStore(AppDbContext db, TimeProvider clock)
{
    // The attributes a list can be filtered by.
    public const string DISPLAY_NAME = "displayName";

    public const string EXTERNAL_ID = "externalId";

    private const string LOCK = "team-directory";

    public async Task<ScimList<GroupResource>> ListAsync(ScimFilter? filter, ScimPaging paging, bool withMembers, string collection)
    {
        var groups = db.DirectoryGroups.AsNoTracking().Where(g => g.DeletedAt == null);
        if (filter is not null)
        {
            // Postgres takes no NUL in a parameter, and nothing stored holds one.
            if (filter.Value.Contains('\0'))
            {
                throw GroupInput.Invalid("The filter's value can't hold a NUL.");
            }
            groups = filter.Attribute == EXTERNAL_ID
                ? groups.Where(g => g.ExternalId == filter.Value)
                : groups.Where(g => g.Name == filter.Value);
        }
        var total = await groups.CountAsync();
        var page = await groups.OrderBy(g => g.Id).Skip(paging.Skip).Take(paging.Count).ToListAsync();
        var members = withMembers ? await MembersAsync([.. page.Select(g => g.Id)]) : null;
        return ScimList<GroupResource>.From(paging, total, [.. page.Select(g => GroupResource.From(g, members?[g.Id], collection))]);
    }

    public async Task<GroupResource> GetAsync(string id, bool withMembers, string collection)
    {
        var group = await db.DirectoryGroups.AsNoTracking().SingleOrDefaultAsync(g => g.Id == id && g.DeletedAt == null)
            ?? throw NotFound();
        var members = withMembers ? await MembersAsync([id]) : null;
        return GroupResource.From(group, members?[id], collection);
    }

    // A new group, or the deleted one with this external id brought back with exactly what was sent.
    public async Task<GroupResource> CreateAsync(string externalId, string name, IReadOnlyCollection<string> members, string collection)
    {
        RequireRoom(members.Count);
        await using var transaction = await db.Database.BeginTransactionAsync();
        await db.LockAsync(LOCK);
        var now = clock.GetUtcNow();
        var group = await db.DirectoryGroups.SingleOrDefaultAsync(g => g.ExternalId == externalId);
        if (group is { DeletedAt: null })
        {
            throw new ScimException(StatusCodes.Status409Conflict, "A group with that externalId already exists.", "uniqueness");
        }
        if (group is null)
        {
            group = new DirectoryGroup { Id = DirectoryGroup.ID_PREFIX + DeckIds.New(), ExternalId = externalId, Name = name, CreatedAt = now };
            db.DirectoryGroups.Add(group);
        }
        group.Name = name;
        group.UpdatedAt = now;
        group.DeletedAt = null;
        WriteMembers(group.Id, await RowsAsync(group.Id), members, now);
        await db.SaveChangesAsync();
        var created = await GetAsync(group.Id, withMembers: true, collection);
        await transaction.CommitAsync();
        return created;
    }

    // PUT and PATCH: change edits a draft of the group, and only what differs is written. A change that changes nothing
    // leaves lastModified alone.
    public async Task<GroupResource> ChangeAsync(string id, string? externalId, Action<GroupDraft> change, string collection)
    {
        await using var transaction = await db.Database.BeginTransactionAsync();
        await db.LockAsync(LOCK);
        var group = await LiveAsync(id);
        if (externalId is not null && externalId != group.ExternalId)
        {
            throw new ScimException(StatusCodes.Status400BadRequest, "A group's externalId can't be changed.", "mutability");
        }
        var rows = await RowsAsync(id);
        var draft = new GroupDraft(group.Name, [.. rows.Where(m => m.RemovedAt == null).Select(m => m.Email)]);
        change(draft);
        RequireRoom(draft.Members.Count);
        var now = clock.GetUtcNow();
        var membersChanged = WriteMembers(id, rows, draft.Members, now);
        if (membersChanged || draft.Name != group.Name)
        {
            group.Name = draft.Name;
            group.UpdatedAt = now;
            await db.SaveChangesAsync();
        }
        var changed = await GetAsync(id, withMembers: true, collection);
        await transaction.CommitAsync();
        return changed;
    }

    // The member rows stay: a deleted group gives nobody access, and reviving it replaces them.
    public async Task DeleteAsync(string id)
    {
        await using var transaction = await db.Database.BeginTransactionAsync();
        await db.LockAsync(LOCK);
        var group = await LiveAsync(id);
        var now = clock.GetUtcNow();
        group.DeletedAt = now;
        group.UpdatedAt = now;
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
    }

    private async Task<DirectoryGroup> LiveAsync(string id)
        => await db.DirectoryGroups.SingleOrDefaultAsync(g => g.Id == id && g.DeletedAt == null) ?? throw NotFound();

    // Every row the group ever had, removed ones too.
    private Task<List<DirectoryGroupMember>> RowsAsync(string groupId)
        => db.DirectoryGroupMembers.Where(m => m.GroupId == groupId).ToListAsync();

    private async Task<ILookup<string, string>> MembersAsync(IReadOnlyList<string> groupIds)
    {
        var rows = await db.DirectoryGroupMembers.AsNoTracking()
            .Where(m => groupIds.Contains(m.GroupId) && m.RemovedAt == null)
            .Select(m => new { m.GroupId, m.Email })
            .ToListAsync();
        return rows.ToLookup(m => m.GroupId, m => m.Email, StringComparer.Ordinal);
    }

    // Makes the live rows exactly the wanted emails, and says whether that changed anything.
    private bool WriteMembers(string groupId, IReadOnlyList<DirectoryGroupMember> rows, IReadOnlyCollection<string> members, DateTimeOffset now)
    {
        var wanted = members.ToHashSet(StringComparer.Ordinal);
        var changed = false;
        foreach (var row in rows)
        {
            var stays = wanted.Contains(row.Email);
            if (stays == (row.RemovedAt == null))
            {
                continue;
            }
            row.RemovedAt = stays ? null : now;
            row.AddedAt = stays ? now : row.AddedAt;
            changed = true;
        }
        var had = rows.Select(m => m.Email).ToHashSet(StringComparer.Ordinal);
        foreach (var email in wanted.Where(email => !had.Contains(email)))
        {
            db.DirectoryGroupMembers.Add(new DirectoryGroupMember { GroupId = groupId, Email = email, AddedAt = now });
            changed = true;
        }
        return changed;
    }

    private static void RequireRoom(int members)
    {
        if (members > GroupInput.MEMBERS_MAX)
        {
            throw GroupInput.Invalid($"A group can have at most {GroupInput.MEMBERS_MAX} members.");
        }
    }

    private static ScimException NotFound() => new(StatusCodes.Status404NotFound, "There is no group with that id.");
}

using System.Linq.Expressions;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Infrastructure.Database;

namespace SlideWorks.WebApi.Infrastructure.Identity;

// Each change is a single UPDATE whose WHERE holds every rule, including "another admin exists" for the changes that
// take admin away. SQLite runs one writer at a time, so a check can't go stale between reading and writing. On Postgres
// two such updates on different rows could both see the other admin and both succeed, so every change runs in a
// transaction that first takes the "admins" lock (C6). When no row changes, the user is read back (still under the lock) only to say why.
[RegisterPerRequest(For = typeof(IUserAccounts))]
public class EfUserAccounts(AppDbContext db, TimeProvider clock) : IUserAccounts
{
    // Shared with EfUserDirectory's first-admin bootstrap, so both rules about "who is an admin" take turns.
    public const string ADMINS_LOCK = "admins";

    public async Task<IReadOnlyList<User>> ListAsync() => await Ordered(db.Users.AsNoTracking()).ToListAsync();

    public async Task<UserPage> PageAsync(string? search, int? page, int pageSize)
    {
        var users = db.Users.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(search))
        {
            // Contains translates to a literal match, so %, _ and \ are not wildcards.
            var needle = search.Trim().ToLowerInvariant();
            users = users.Where(u => AppDbContext.FoldCase(u.Name).Contains(needle) || AppDbContext.FoldCase(u.Email).Contains(needle));
        }
        var total = await users.CountAsync();
        var shown = Math.Clamp(page ?? 1, 1, Math.Max(1, (total + pageSize - 1) / pageSize));
        return new UserPage(await Ordered(users).Skip((shown - 1) * pageSize).Take(pageSize).ToListAsync(), total, shown);
    }

    public async Task<IReadOnlyDictionary<Guid, string>> NamesAsync(IReadOnlyCollection<Guid> ids)
        => await db.Users.AsNoTracking().Where(u => ids.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.Name);

    public Task<int> AdminCountAsync() => db.Users.CountAsync(u => u.IsAdmin);

    public Task<User?> FindAsync(Guid id) => db.Users.AsNoTracking().SingleOrDefaultAsync(u => u.Id == id);

    public Task<int> PendingCountAsync() => db.Users.CountAsync(u => u.Access == UserAccess.Pending);

    public Task<bool> AnyAdminAsync() => db.Users.AnyAsync(u => u.IsAdmin);

    public Task<AccountChange> ApproveAsync(Guid id, Guid? by)
        => ChangeAsync(id, by, u => u.Access == UserAccess.Pending || u.Access == UserAccess.Rejected, UserAccess.Approved, isAdmin: null);

    public Task<AccountChange> RejectAsync(Guid id, Guid? by)
        => ChangeAsync(id, by, u => u.Access == UserAccess.Pending, UserAccess.Rejected, isAdmin: null);

    public Task<AccountChange> RevokeAsync(Guid id, Guid? by)
        => ChangeAsync(
            id,
            by,
            u => u.Access == UserAccess.Approved && (!u.IsAdmin || db.Users.Any(other => other.IsAdmin && other.Id != id)),
            UserAccess.Rejected,
            isAdmin: false,
            lastAdmin: u => u.Access == UserAccess.Approved && u.IsAdmin);

    public Task<AccountChange> MakeAdminAsync(Guid id, Guid? by)
        => ChangeAsync(id, by, u => u.Access == UserAccess.Approved && !u.IsAdmin, access: null, isAdmin: true);

    public Task<AccountChange> RemoveAdminAsync(Guid id, Guid? by)
        => ChangeAsync(
            id,
            by,
            u => u.IsAdmin && db.Users.Any(other => other.IsAdmin && other.Id != id),
            access: null,
            isAdmin: false,
            lastAdmin: u => u.IsAdmin);

    public Task<AccountChange> TurnOffByDirectoryAsync(Guid id)
        => ChangeAsync(
            id,
            by: null,
            u => u.Access != UserAccess.Rejected && (!u.IsAdmin || db.Users.Any(other => other.IsAdmin && other.Id != id)),
            UserAccess.Rejected,
            isAdmin: false,
            lastAdmin: u => u.Access != UserAccess.Rejected && u.IsAdmin,
            inactiveByDirectory: true);

    public Task<AccountChange> TurnOnByDirectoryAsync(Guid id)
        => ChangeAsync(
            id,
            by: null,
            u => u.Access == UserAccess.Pending || (u.Access == UserAccess.Rejected && u.InactiveByDirectory),
            UserAccess.Approved,
            isAdmin: null);

    private static IQueryable<User> Ordered(IQueryable<User> users)
        => users
            .OrderBy(u => u.Access == UserAccess.Pending ? 0 : u.Access == UserAccess.Approved ? 1 : 2)
            .ThenBy(u => u.Access == UserAccess.Pending ? "" : u.Name)
            .ThenBy(u => u.CreatedAt)
            .ThenBy(u => u.Id);

    private async Task<AccountChange> ChangeAsync(
        Guid id,
        Guid? by,
        Expression<Func<User, bool>> allowedFrom,
        UserAccess? access,
        bool? isAdmin,
        Func<User, bool>? lastAdmin = null,
        bool inactiveByDirectory = false)
    {
        var now = clock.GetUtcNow();
        await using var transaction = await db.Database.BeginTransactionAsync();
        // Invariant: there is always at least one approved admin. The check inside the UPDATE only holds while no other
        // admin change runs beside it, so all of them take turns here.
        await db.LockAsync(ADMINS_LOCK);
        var changed = await db.Users
            .Where(u => u.Id == id)
            .Where(allowedFrom)
            .ExecuteUpdateAsync(set =>
            {
                if (access is { } newAccess)
                {
                    set.SetProperty(u => u.Access, newAccess);
                }
                if (isAdmin is { } newIsAdmin)
                {
                    set.SetProperty(u => u.IsAdmin, newIsAdmin);
                }
                // Only the directory's own turning off leaves this set, so an admin's choice is never undone by a sync.
                set.SetProperty(u => u.InactiveByDirectory, inactiveByDirectory);
                set.SetProperty(u => u.AccessChangedAt, now).SetProperty(u => u.AccessChangedBy, by);
            });
        if (changed == 1)
        {
            await transaction.CommitAsync();
            return AccountChange.Changed;
        }
        // Read while the admins lock is still held, so the reason describes the state the refused update saw.
        var user = await FindAsync(id);
        await transaction.CommitAsync();
        if (user == null)
        {
            return AccountChange.NotFound;
        }
        return lastAdmin != null && lastAdmin(user) ? AccountChange.LastAdmin : AccountChange.NotAllowed;
    }
}
